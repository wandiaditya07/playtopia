import express from 'express';
import crypto from 'node:crypto';
import { pool } from '../db_mysql.js';
import { requireAuth, requireGateOrUser } from '../middleware/auth.js';
import {
  parseOrderNotes,
  mergeOrderNotesGroup,
  buildGroupSummary,
  processMasterGroupEntry,
  processMasterGroupExit
} from '../services/groupPass.js';

const router = express.Router();

const OVERTIME_BLOCK_MINUTES = 60; // Poin 13: di-charge per 1 jam (60 menit)
const GATE_RELAY_DURATION_MS = 10000; // Poin 10 & 11: autogate turnstile terbuka 10 detik (10.000 ms)

// Poin 13 + Revisi: Biaya overtime mengikuti harga 1 tiket (base_price produk tiket) per kelipatan 1 jam
const overtimeFeeFor = (minutes, ticketPrice) => {
  const unitTicketPrice = Number(ticketPrice) > 0 ? Number(ticketPrice) : 50000;
  const blocks = Math.max(1, Math.ceil(Math.max(1, Number(minutes) || 1) / OVERTIME_BLOCK_MINUTES));
  return blocks * unitTicketPrice;
};

function resolveVisitorName(row, fallback = 'Pengunjung') {
  const { ticketVisitors, group } = parseOrderNotes(row?.order_notes);
  if (row?.ticket_code && ticketVisitors[row.ticket_code]) {
    return String(ticketVisitors[row.ticket_code]);
  }
  if (group?.parent_name) return String(group.parent_name);
  return row?.visitor_name || fallback;
}

function enrichActiveTicketRow(row, nowMs, { exactSeconds = false } = {}) {
  const { group } = parseOrderNotes(row.order_notes);
  const groupSummary = buildGroupSummary(group);
  const visitor_name = resolveVisitorName(row, row.visitor_name);
  const { order_notes, ...t } = row;
  t.visitor_name = visitor_name;
  t.group_info = groupSummary;

  const isOpenPlay = Boolean(t.is_open_play) || !t.duration_minutes;
  const isMasterGroup = groupSummary?.pass_mode === 'MASTER_QR';
  const baseOvertimePaid = Number(t.overtime_minutes) > 0 && Number(t.overtime_fee) === 0 ? 1 : 0;

  if (!t.start_time || !t.expiry_time) {
    return {
      ...t,
      is_open_play: isOpenPlay,
      ...(exactSeconds ? { remaining_seconds: (t.duration_minutes || 0) * 60 } : {}),
      remaining_minutes: t.duration_minutes || 0,
      is_overtime: false,
      overtime_due: false,
      overtime_paid: baseOvertimePaid,
      overtime_fee: 0,
      overtime_total_group_fee: 0,
      calculated_overtime_minutes: 0
    };
  }

  const diffMs = new Date(t.expiry_time).getTime() - nowMs;
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.round(diffMs / 60000);
  const isOvertime = (exactSeconds ? diffSeconds < 0 : diffMinutes < 0) && !!t.duration_minutes && !isOpenPlay;
  const overtimeMinutes = isOvertime
    ? (exactSeconds ? Math.ceil(Math.abs(diffSeconds) / 60) : Math.max(1, Math.abs(diffMinutes)))
    : 0;

  let overtimePaid = baseOvertimePaid;
  let unpaidInside = 1;
  if (isMasterGroup) {
    const insideCount = groupSummary.inside_count;
    const paidCredits = groupSummary.overtime_paid_credits;
    unpaidInside = Math.max(0, insideCount - paidCredits);
    overtimePaid = isOvertime && insideCount > 0 && unpaidInside === 0 ? 1 : 0;
  }

  const unitFee = (isOvertime && !overtimePaid) ? overtimeFeeFor(overtimeMinutes, t.ticket_price) : 0;
  const totalGroupFee = isMasterGroup ? unitFee * unpaidInside : unitFee;

  return {
    ...t,
    is_open_play: isOpenPlay,
    ...(exactSeconds ? { remaining_seconds: isOvertime ? diffSeconds : Math.max(diffSeconds, 0) } : {}),
    remaining_minutes: isOvertime ? 0 : Math.max(diffMinutes, 0),
    calculated_overtime_minutes: overtimeMinutes,
    is_overtime: isOvertime,
    overtime_due: isOvertime && !overtimePaid,
    overtime_paid: overtimePaid,
    overtime_fee: unitFee,
    overtime_total_group_fee: totalGroupFee
  };
}

async function resolveGateContext(conn, reqGateId, requestedGateCodeOrId, direction) {
  let row = null;
  if (reqGateId) {
    const [rows] = await conn.query('SELECT id, outlet_id, code, direction FROM gates WHERE id = ? LIMIT 1', [reqGateId]);
    row = rows[0] || null;
  } else if (requestedGateCodeOrId) {
    const raw = String(requestedGateCodeOrId).trim();
    const numId = /^\d+$/.test(raw) ? Number(raw) : -1;
    const [rows] = await conn.query(
      'SELECT id, outlet_id, code, direction FROM gates WHERE id = ? OR code = ? LIMIT 1',
      [numId, raw]
    );
    row = rows[0] || null;
  }

  if (!row) {
    const dir = String(direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const [rows] = await conn.query(
      'SELECT id, outlet_id, code, direction FROM gates WHERE UPPER(direction) = ? AND is_active = 1 ORDER BY id ASC LIMIT 1',
      [dir]
    );
    row = rows[0] || null;
  }

  if (row?.id) {
    await conn.query('UPDATE gates SET last_seen_at = NOW(), updated_at = NOW() WHERE id = ?', [row.id]).catch(() => {});
  }

  return {
    gateId: row?.id || (String(direction || 'IN').toUpperCase() === 'OUT' ? 2 : 1),
    outletId: row?.outlet_id || 1,
    gateCode: row?.code || String(requestedGateCodeOrId || 'GATE-IN-01')
  };
}

async function writeAccessLog(conn, { gateId, outletId, ticketId = null, memberId = null, code, direction, result, denyReason = null, passed = 0 }) {
  await conn.query(
    `INSERT INTO access_logs (gate_id, outlet_id, ticket_id, member_id, scanned_code, direction, result, deny_reason, passed, scanned_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [gateId, outletId, ticketId, memberId, code, String(direction || 'in').toLowerCase(), result, denyReason, passed ? 1 : 0]
  );
}

// POST /api/v1/gate/heartbeat (Ping koneksi hardware gate via x-gate-key atau simulator)
router.post('/heartbeat', requireGateOrUser, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const ctx = await resolveGateContext(conn, req.gate?.id, req.body?.gate_id || req.body?.gate_code, req.body?.direction || 'IN');
    res.json({
      success: true,
      gate_id: ctx.gateId,
      gate_code: ctx.gateCode,
      server_time: new Date().toISOString()
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

// POST /api/v1/gate/verify-access (JWT user ATAU header x-gate-key dari hardware)
router.post('/verify-access', requireGateOrUser, async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      gate_id = 'GATE-IN-01',
      direction = 'IN',
      exit_type = 'FINISH', // 'FINISH' (pulang/selesai -> hilang dari list aktif) | 'TOILET' (izin ke WC maks 2x)
      entry_mode = 'AUTO', // 'AUTO' | 'TOILET_RETURN' | 'NEW_SLOT' (untuk rombongan MASTER_QR)
      credential_type = 'QR',
      credential_value
    } = req.body;

    if (!credential_value) {
      return res.status(400).json({
        status: 'REJECTED',
        action: 'KEEP_LOCKED',
        buzzer: 'BEEP_ERROR',
        message: 'Payload scan kosong'
      });
    }

    const gateCtx = await resolveGateContext(conn, req.gate?.id, gate_id, direction);
    const cleanCred = credential_value.trim();

    // Cari tiket berdasarkan ticket_code atau card_uid (RFID Mifare / Swipe)
    const [tickets] = await conn.query(`
      SELECT t.*, p.name as package_name, p.is_open_play, p.base_price as ticket_price,
             COALESCE(NULLIF(o.customer_name, ''), m.name, 'Pengunjung') as visitor_name,
             o.notes as order_notes,
             m.id as member_id
      FROM tickets t
      JOIN products p ON t.product_id = p.id
      LEFT JOIN orders o ON t.order_id = o.id
      LEFT JOIN members m ON t.member_id = m.id
      LEFT JOIN member_cards mc ON mc.member_id = m.id
      WHERE t.ticket_code = ? OR mc.card_uid = ?
      ORDER BY t.id DESC LIMIT 1
    `, [cleanCred, cleanCred]);

    const ticket = tickets.length > 0 ? tickets[0] : null;
    if (ticket) {
      ticket.visitor_name = resolveVisitorName(ticket, ticket.visitor_name);
    }

    if (!ticket) {
      await writeAccessLog(conn, {
        gateId: gateCtx.gateId,
        outletId: gateCtx.outletId,
        code: cleanCred,
        direction,
        result: 'deny',
        denyReason: 'TICKET_NOT_FOUND',
        passed: 0
      });

      return res.json({
        status: 'REJECTED',
        action: 'KEEP_LOCKED',
        buzzer: 'BEEP_ERROR',
        message: 'Tiket atau Gelang RFID tidak terdaftar dalam sistem!'
      });
    }

    if (ticket.status === 'completed' || ticket.status === 'expired' || ticket.status === 'void') {
      await writeAccessLog(conn, {
        gateId: gateCtx.gateId,
        outletId: gateCtx.outletId,
        ticketId: ticket.id,
        code: cleanCred,
        direction,
        result: 'deny',
        denyReason: 'TICKET_INACTIVE',
        passed: 0
      });

      return res.json({
        status: 'REJECTED',
        action: 'KEEP_LOCKED',
        buzzer: 'BEEP_ERROR',
        message: `Tiket sudah tidak aktif (Status: ${ticket.status})!`
      });
    }

    const now = new Date();
    const initialNotesParsed = parseOrderNotes(ticket.order_notes);

    // MASTER_QR Rombongan (1 QR induk untuk kuota 1..N orang dengan row lock atomik)
    if (initialNotesParsed.group?.pass_mode === 'MASTER_QR' && ticket.order_id) {
      await conn.beginTransaction();
      const [lockedTickets] = await conn.query('SELECT * FROM tickets WHERE id = ? FOR UPDATE', [ticket.id]);
      const lockedTicket = { ...ticket, ...(lockedTickets[0] || {}) };
      const [orderRows] = await conn.query('SELECT id, notes FROM orders WHERE id = ? FOR UPDATE', [lockedTicket.order_id]);
      const latestNotes = orderRows[0]?.notes ?? lockedTicket.order_notes;
      const groupState = parseOrderNotes(latestNotes).group;

      if (direction.toLowerCase() === 'in') {
        const isExpired = Boolean(lockedTicket.ends_at && now.getTime() > new Date(lockedTicket.ends_at).getTime());
        const resIn = processMasterGroupEntry(groupState, {
          ticketStatus: lockedTicket.status,
          hasStarted: Boolean(lockedTicket.first_in_at),
          isExpired,
          maxReentry: lockedTicket.max_reentry ?? 2,
          nowIso: now.toISOString(),
          entryMode: String(entry_mode || 'AUTO').toUpperCase()
        });

        if (!resIn.allowed) {
          await writeAccessLog(conn, {
            gateId: gateCtx.gateId,
            outletId: gateCtx.outletId,
            ticketId: lockedTicket.id,
            memberId: lockedTicket.member_id,
            code: cleanCred,
            direction: 'in',
            result: 'deny',
            denyReason: resIn.denyReason,
            passed: 0
          });
          await conn.commit();
          return res.json({
            status: 'REJECTED',
            action: 'KEEP_LOCKED',
            buzzer: 'BEEP_ERROR',
            message: resIn.message,
            visitor_info: {
              ticket_id: lockedTicket.id,
              ticket_code: lockedTicket.ticket_code,
              visitor_name: lockedTicket.visitor_name,
              group_info: buildGroupSummary(groupState)
            }
          });
        }

        if (resIn.shouldActivateTicket) {
          let endsAtSql = 'DATE_ADD(NOW(), INTERVAL (play_minutes + tolerance_minutes) MINUTE)';
          if (lockedTicket.is_open_play || !lockedTicket.play_minutes) {
            endsAtSql = "CONCAT(CURDATE(), ' 23:59:59')";
          }
          await conn.query(
            `UPDATE tickets SET status = 'active', first_in_at = NOW(), ends_at = ${endsAtSql}, updated_at = NOW() WHERE id = ?`,
            [lockedTicket.id]
          );
        }

        const nextNotesJson = mergeOrderNotesGroup(latestNotes, resIn.nextGroup);
        await conn.query('UPDATE orders SET notes = ?, updated_at = NOW() WHERE id = ?', [nextNotesJson, lockedTicket.order_id]);

        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: lockedTicket.id,
          memberId: lockedTicket.member_id,
          code: cleanCred,
          direction: 'in',
          result: 'allow',
          passed: 1
        });
        await conn.commit();

        return res.json({
          status: 'SUCCESS',
          action: 'OPEN_GATE',
          relay_duration_ms: GATE_RELAY_DURATION_MS,
          buzzer: 'BEEP_SUCCESS',
          message: resIn.message,
          visitor_info: {
            ticket_id: lockedTicket.id,
            ticket_code: lockedTicket.ticket_code,
            visitor_name: lockedTicket.visitor_name,
            package_name: lockedTicket.package_name,
            slot_number: resIn.slot?.slot,
            group_info: buildGroupSummary(resIn.nextGroup)
          }
        });
      }

      if (direction.toLowerCase() === 'out') {
        const diffMs = lockedTicket.ends_at ? (now.getTime() - new Date(lockedTicket.ends_at).getTime()) : 0;
        const isOvertime = Boolean(lockedTicket.play_minutes && !lockedTicket.is_open_play && lockedTicket.ends_at && diffMs > 0);
        const overtimeMinutes = isOvertime ? Math.ceil(diffMs / 60000) : 0;
        const unitOvertimeFee = isOvertime ? overtimeFeeFor(overtimeMinutes, lockedTicket.ticket_price) : 0;

        const resOut = processMasterGroupExit(groupState, {
          ticketStatus: lockedTicket.status,
          maxReentry: lockedTicket.max_reentry ?? 2,
          nowIso: now.toISOString(),
          exitType: exit_type,
          isOvertime,
          overtimeMinutes,
          unitOvertimeFee
        });

        if (!resOut.allowed) {
          if (resOut.denyReason === 'OVERTIME' && resOut.overtimeDetails) {
            await conn.query(
              'UPDATE tickets SET overtime_minutes = ?, overtime_fee = ?, updated_at = NOW() WHERE id = ?',
              [overtimeMinutes, resOut.overtimeDetails.total_group_fee, lockedTicket.id]
            );
          }
          await writeAccessLog(conn, {
            gateId: gateCtx.gateId,
            outletId: gateCtx.outletId,
            ticketId: lockedTicket.id,
            memberId: lockedTicket.member_id,
            code: cleanCred,
            direction: 'out',
            result: 'deny',
            denyReason: resOut.denyReason,
            passed: 0
          });
          await conn.commit();

          return res.json({
            status: 'REJECTED',
            action: 'KEEP_LOCKED',
            buzzer: resOut.denyReason === 'OVERTIME' ? 'BEEP_ALARM' : 'BEEP_ERROR',
            message: resOut.message,
            ...(resOut.overtimeDetails ? {
              overtime_info: {
                ticket_id: lockedTicket.id,
                ticket_code: lockedTicket.ticket_code,
                visitor_name: lockedTicket.visitor_name,
                overtime_minutes: overtimeMinutes,
                overtime_fee: resOut.overtimeDetails.unit_fee,
                unit_fee: resOut.overtimeDetails.unit_fee,
                inside_count: resOut.overtimeDetails.inside_count,
                total_group_fee: resOut.overtimeDetails.total_group_fee,
                ticket_price: lockedTicket.ticket_price,
                is_group_master: true
              }
            } : {}),
            visitor_info: {
              ticket_id: lockedTicket.id,
              ticket_code: lockedTicket.ticket_code,
              visitor_name: lockedTicket.visitor_name,
              group_info: buildGroupSummary(groupState)
            }
          });
        }

        const nextNotesJson = mergeOrderNotesGroup(latestNotes, resOut.nextGroup);
        await conn.query('UPDATE orders SET notes = ?, updated_at = NOW() WHERE id = ?', [nextNotesJson, lockedTicket.order_id]);

        const nextTicketStatus = resOut.allCompleted ? 'completed' : 'active';
        await conn.query(
          'UPDATE tickets SET last_out_at = NOW(), status = ?, updated_at = NOW() WHERE id = ?',
          [nextTicketStatus, lockedTicket.id]
        );

        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: lockedTicket.id,
          memberId: lockedTicket.member_id,
          code: cleanCred,
          direction: 'out',
          result: 'allow',
          passed: 1
        });
        await conn.commit();

        return res.json({
          status: 'SUCCESS',
          action: 'OPEN_GATE',
          relay_duration_ms: GATE_RELAY_DURATION_MS,
          buzzer: 'BEEP_SUCCESS',
          message: resOut.message,
          visitor_info: {
            ticket_id: lockedTicket.id,
            ticket_code: lockedTicket.ticket_code,
            visitor_name: lockedTicket.visitor_name,
            exit_mode: resOut.exitMode,
            slot_number: resOut.slot?.slot,
            group_info: buildGroupSummary(resOut.nextGroup)
          }
        });
      }

      await conn.rollback();
      return res.status(400).json({ status: 'REJECTED', action: 'KEEP_LOCKED', message: 'Arah gate tidak valid' });
    }

    // Direction: IN
    if (direction.toLowerCase() === 'in') {
      // First-time entry
      if (ticket.status === 'unused' || !ticket.first_in_at) {
        let endsAtSql = 'DATE_ADD(NOW(), INTERVAL (play_minutes + tolerance_minutes) MINUTE)';
        if (ticket.is_open_play || !ticket.play_minutes) {
          endsAtSql = "CONCAT(CURDATE(), ' 23:59:59')";
        }

        await conn.query(`
          UPDATE tickets 
          SET status = 'active', first_in_at = NOW(), ends_at = ${endsAtSql}, updated_at = NOW()
          WHERE id = ?
        `, [ticket.id]);

        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: ticket.id,
          memberId: ticket.member_id,
          code: cleanCred,
          direction: 'in',
          result: 'allow',
          passed: 1
        });

        return res.json({
          status: 'SUCCESS',
          action: 'OPEN_GATE',
          relay_duration_ms: GATE_RELAY_DURATION_MS,
          buzzer: 'BEEP_SUCCESS',
          message: `Selamat Datang, ${ticket.visitor_name}! Gate terbuka selama 10 detik.`,
          visitor_info: {
            ticket_id: ticket.id,
            ticket_code: ticket.ticket_code,
            visitor_name: ticket.visitor_name,
            package_name: ticket.package_name,
            reentry_remaining: ticket.max_reentry
          }
        });
      }

      // Re-entry
      if (ticket.ends_at && now.getTime() > new Date(ticket.ends_at).getTime()) {
        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: ticket.id,
          code: cleanCred,
          direction: 'in',
          result: 'deny',
          denyReason: 'TIME_EXPIRED',
          passed: 0
        });

        return res.json({
          status: 'REJECTED',
          action: 'KEEP_LOCKED',
          buzzer: 'BEEP_ERROR',
          message: 'Waktu bermain sudah habis! Tidak dapat masuk kembali.'
        });
      }

      // Quota check
      if (ticket.reentries_used >= ticket.max_reentry) {
        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: ticket.id,
          code: cleanCred,
          direction: 'in',
          result: 'deny',
          denyReason: 'MAX_REENTRY_EXCEEDED',
          passed: 0
        });

        return res.json({
          status: 'REJECTED',
          action: 'KEEP_LOCKED',
          buzzer: 'BEEP_ERROR',
          message: `Batas keluar-masuk ke toilet (Re-entry) maksimal ${ticket.max_reentry}x sudah habis!`
        });
      }

      // Update count
      const nextCount = ticket.reentries_used + 1;
      await conn.query('UPDATE tickets SET reentries_used = ?, updated_at = NOW() WHERE id = ?', [nextCount, ticket.id]);

      await writeAccessLog(conn, {
        gateId: gateCtx.gateId,
        outletId: gateCtx.outletId,
        ticketId: ticket.id,
        code: cleanCred,
        direction: 'in',
        result: 'allow',
        passed: 1
      });

      return res.json({
        status: 'SUCCESS',
        action: 'OPEN_GATE',
        relay_duration_ms: GATE_RELAY_DURATION_MS,
        buzzer: 'BEEP_SUCCESS',
        message: `Masuk kembali dari toilet (Re-entry ke-${nextCount}) berhasil! Gate terbuka 10 detik. Sisa kuota toilet: ${ticket.max_reentry - nextCount}x`,
        visitor_info: {
          ticket_id: ticket.id,
          ticket_code: ticket.ticket_code,
          visitor_name: ticket.visitor_name,
          reentry_count: nextCount,
          reentry_remaining: ticket.max_reentry - nextCount
        }
      });
    }

    // Direction: OUT
    if (direction.toLowerCase() === 'out') {
      if (ticket.status === 'unused') {
        return res.json({
          status: 'REJECTED',
          action: 'KEEP_LOCKED',
          buzzer: 'BEEP_ERROR',
          message: 'Tiket belum pernah digunakan untuk scan masuk!'
        });
      }

      const isOvertimeAlreadyPaid = Number(ticket.overtime_minutes) > 0 && Number(ticket.overtime_fee) === 0;

      // Overtime check (kecuali jika denda overtime sudah dibayar lunas di kasir)
      if (ticket.play_minutes && ticket.ends_at && !isOvertimeAlreadyPaid) {
        const diffMs = now.getTime() - new Date(ticket.ends_at).getTime();
        // Tolerance check (ends_at sudah termasuk play_minutes + tolerance_minutes 10 menit)
        if (diffMs > 0) {
          const overtimeMinutes = Math.ceil(diffMs / 60000);
          const overtimeFee = overtimeFeeFor(overtimeMinutes, ticket.ticket_price);

          await conn.query(`
            UPDATE tickets 
            SET overtime_minutes = ?, overtime_fee = ?, updated_at = NOW() 
            WHERE id = ?
          `, [overtimeMinutes, overtimeFee, ticket.id]);

          await writeAccessLog(conn, {
            gateId: gateCtx.gateId,
            outletId: gateCtx.outletId,
            ticketId: ticket.id,
            code: cleanCred,
            direction: 'out',
            result: 'deny',
            denyReason: 'OVERTIME',
            passed: 0
          });

          return res.json({
            status: 'REJECTED',
            action: 'KEEP_LOCKED',
            buzzer: 'BEEP_ALARM',
            message: `Overtime ${overtimeMinutes} menit (melewati toleransi 10 menit)! Charge 1 tiket: Rp ${overtimeFee.toLocaleString('id-ID')}. Silakan lunasi di kasir terlebih dahulu.`,
            overtime_info: {
              ticket_id: ticket.id,
              ticket_code: ticket.ticket_code,
              visitor_name: ticket.visitor_name,
              overtime_minutes: overtimeMinutes,
              overtime_fee: overtimeFee,
              ticket_price: ticket.ticket_price
            }
          });
        }
      }

      const isToiletExit = String(exit_type || '').toUpperCase() === 'TOILET' && !isOvertimeAlreadyPaid;

      if (isToiletExit) {
        if (ticket.reentries_used >= ticket.max_reentry) {
          await writeAccessLog(conn, {
            gateId: gateCtx.gateId,
            outletId: gateCtx.outletId,
            ticketId: ticket.id,
            code: cleanCred,
            direction: 'out',
            result: 'deny',
            denyReason: 'MAX_REENTRY_EXCEEDED',
            passed: 0
          });

          return res.json({
            status: 'REJECTED',
            action: 'KEEP_LOCKED',
            buzzer: 'BEEP_ERROR',
            message: `Kuota izin keluar-masuk ke toilet (maksimal ${ticket.max_reentry}x) sudah habis! Silakan gunakan mode Keluar Selesai (Pulang).`
          });
        }

        await conn.query(`
          UPDATE tickets
          SET last_out_at = NOW(), updated_at = NOW()
          WHERE id = ?
        `, [ticket.id]);

        await writeAccessLog(conn, {
          gateId: gateCtx.gateId,
          outletId: gateCtx.outletId,
          ticketId: ticket.id,
          code: cleanCred,
          direction: 'out',
          result: 'allow',
          passed: 1
        });

        return res.json({
          status: 'SUCCESS',
          action: 'OPEN_GATE',
          relay_duration_ms: GATE_RELAY_DURATION_MS,
          buzzer: 'BEEP_SUCCESS',
          message: `Izin keluar sementara ke toilet untuk ${ticket.visitor_name} (Sisa kuota masuk kembali: ${ticket.max_reentry - ticket.reentries_used}x). Gate terbuka 10 detik.`,
          visitor_info: {
            ticket_id: ticket.id,
            ticket_code: ticket.ticket_code,
            visitor_name: ticket.visitor_name,
            exit_mode: 'TOILET'
          }
        });
      }

      // Keluar Selesai (Pulang / Setelah Bayar Overtime) -> Langsung COMPLETED & Hilang dari Temporary List Aktif!
      await conn.query(`
        UPDATE tickets 
        SET last_out_at = NOW(), 
            status = 'completed',
            updated_at = NOW() 
        WHERE id = ?
      `, [ticket.id]);

      await writeAccessLog(conn, {
        gateId: gateCtx.gateId,
        outletId: gateCtx.outletId,
        ticketId: ticket.id,
        code: cleanCred,
        direction: 'out',
        result: 'allow',
        passed: 1
      });

      return res.json({
        status: 'SUCCESS',
        action: 'OPEN_GATE',
        relay_duration_ms: GATE_RELAY_DURATION_MS,
        buzzer: 'BEEP_SUCCESS',
        message: `Terima kasih atas kunjungannya, ${ticket.visitor_name}! Gate keluar terbuka 10 detik & sesi bermain selesai (masuk ke riwayat/logs).`,
        visitor_info: {
          ticket_id: ticket.id,
          ticket_code: ticket.ticket_code,
          visitor_name: ticket.visitor_name,
          exit_mode: 'COMPLETED'
        }
      });
    }

    return res.status(400).json({ status: 'REJECTED', action: 'KEEP_LOCKED', message: 'Arah gate tidak valid' });
  } catch (error) {
    await conn.rollback().catch(() => {});
    res.status(500).json({ status: 'ERROR', message: error.message });
  } finally {
    conn.release();
  }
});


// GET /api/v1/gate/timer-monitor (Public read-only endpoint for 1 Monitor Timer TV display)
router.get('/timer-monitor', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT
        t.id, t.order_id, t.ticket_code,
        COALESCE(NULLIF(o.customer_name, ''), m.name, 'Pengunjung') AS visitor_name,
        o.notes AS order_notes,
        p.name AS package_name,
        p.is_open_play,
        p.base_price AS ticket_price,
        t.play_minutes AS duration_minutes,
        t.first_in_at AS start_time,
        t.ends_at AS expiry_time,
        t.tolerance_minutes AS grace_period_minutes,
        t.max_reentry,
        t.reentries_used AS reentry_count,
        t.overtime_minutes,
        t.overtime_fee,
        t.status,
        t.created_at
      FROM tickets t
      JOIN products p ON t.product_id = p.id
      LEFT JOIN orders o ON t.order_id = o.id
      LEFT JOIN members m ON t.member_id = m.id
      WHERE t.status = 'active' AND t.valid_date = CURDATE()
      ORDER BY
        t.ends_at ASC,
        t.id DESC
    `);

    const now = Date.now();
    const enriched = rows.map(row => enrichActiveTicketRow(row, now, { exactSeconds: true }));

    res.json({
      success: true,
      server_time: new Date().toISOString(),
      data: enriched
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Authenticated endpoints
router.use(requireAuth);

// GET /api/v1/gate/active-tickets
router.get('/active-tickets', async (req, res) => {
  try {
    const includeUnused = String(req.query.include_unused || '') === '1';
    const statusFilter = includeUnused ? "t.status IN ('unused', 'active')" : "t.status = 'active'";
    const [rows] = await pool.query(`
      SELECT
        t.id, t.order_id, t.ticket_code, t.ticket_code AS qr_token,
        (SELECT mc.card_uid FROM member_cards mc WHERE mc.member_id = t.member_id AND mc.status = 'active' LIMIT 1) AS rfid_uid,
        COALESCE(NULLIF(o.customer_name, ''), m.name, 'Pengunjung') AS visitor_name,
        o.notes AS order_notes,
        p.name AS package_name,
        p.is_open_play,
        p.base_price AS ticket_price,
        t.play_minutes AS duration_minutes,
        t.first_in_at AS start_time,
        t.ends_at AS expiry_time,
        t.tolerance_minutes AS grace_period_minutes,
        t.max_reentry,
        t.reentries_used AS reentry_count,
        t.overtime_minutes,
        t.overtime_fee,
        t.status
      FROM tickets t
      JOIN products p ON t.product_id = p.id
      LEFT JOIN orders o ON t.order_id = o.id
      LEFT JOIN members m ON t.member_id = m.id
      WHERE ${statusFilter} AND t.valid_date = CURDATE()
      ORDER BY t.id DESC
    `);

    const now = Date.now();
    const enriched = rows.map(row => enrichActiveTicketRow(row, now, { exactSeconds: false }));

    res.json({ success: true, data: enriched });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/v1/gate/logs
router.get('/logs', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT al.id, al.scanned_at, al.direction, al.result, al.deny_reason, al.passed,
             al.scanned_code AS credential_value, t.ticket_code,
             COALESCE(NULLIF(o.customer_name, ''), m.name, al.scanned_code) AS visitor_name,
             o.notes AS order_notes,
             IF(al.passed = 1, 1, 0) AS is_allowed
      FROM access_logs al
      LEFT JOIN tickets t ON al.ticket_id = t.id
      LEFT JOIN orders o ON t.order_id = o.id
      LEFT JOIN members m ON al.member_id = m.id
      ORDER BY al.id DESC
      LIMIT 100
    `);
    const cleaned = rows.map(r => {
      const visitor_name = resolveVisitorName(r, r.visitor_name);
      const { order_notes, ...rest } = r;
      return { ...rest, visitor_name };
    });
    res.json({ success: true, data: cleaned });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Pay overtime (supports per-person and bulk-remaining pax for MASTER_QR group passes)
router.post('/pay-overtime', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const ticketId = Number(req.body?.ticket_id);
    const cashGiven = Number(req.body?.cash_given ?? req.body?.cash_received);
    const payMethodRaw = String(req.body?.payment_method || 'cash').toLowerCase();
    const payMethod = ['cash', 'qris', 'card_edc'].includes(payMethodRaw) ? payMethodRaw : 'cash';
    if (!Number.isInteger(ticketId)) {
      return res.status(400).json({ success: false, message: 'Ticket ID wajib diisi' });
    }

    await conn.beginTransaction();

    const [tickets] = await conn.query(`
      SELECT t.*, p.base_price AS ticket_price, p.name AS package_name, o.notes AS order_notes
      FROM tickets t
      JOIN products p ON t.product_id = p.id
      LEFT JOIN orders o ON t.order_id = o.id
      WHERE t.id = ?
      FOR UPDATE
    `, [ticketId]);
    const ticket = tickets[0];
    if (!ticket) {
      await conn.rollback();
      return res.status(404).json({ success: false, message: 'Tiket tidak ditemukan' });
    }
    if (ticket.status !== 'active' || !ticket.ends_at || !ticket.play_minutes) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'Tiket ini tidak memiliki denda overtime.' });
    }

    const diffMs = Date.now() - new Date(ticket.ends_at).getTime();
    if (diffMs <= 0) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'Tiket belum overtime, tidak ada denda yang harus dibayar.' });
    }
    const overtimeMinutes = Math.ceil(diffMs / 60000);
    const unitFee = overtimeFeeFor(overtimeMinutes, ticket.ticket_price);

    const parsedNotes = parseOrderNotes(ticket.order_notes);
    const groupState = parsedNotes.group?.pass_mode === 'MASTER_QR' ? parsedNotes.group : null;
    let paxToPay = 1;
    let nextGroupState = null;
    let remainingAfterPay = 0;

    if (groupState && ticket.order_id) {
      const [orderRows] = await conn.query('SELECT notes FROM orders WHERE id = ? FOR UPDATE', [ticket.order_id]);
      const freshNotes = orderRows[0]?.notes ?? ticket.order_notes;
      const freshGroup = parseOrderNotes(freshNotes).group;
      const insideCount = Math.max(0, Number(freshGroup.inside_count) || 0);
      const paidCredits = Math.max(0, Number(freshGroup.overtime_paid_credits) || 0);
      const unpaidInside = Math.max(0, insideCount - paidCredits);

      if (unpaidInside <= 0) {
        await conn.rollback();
        return res.status(409).json({ success: false, message: 'Semua peserta rombongan yang di dalam sudah lunas overtime.' });
      }
      paxToPay = req.body?.pay_all ? unpaidInside : Math.max(1, Math.min(unpaidInside, Number(req.body?.pay_pax) || 1));
      nextGroupState = JSON.parse(JSON.stringify(freshGroup));
      nextGroupState.overtime_paid_credits = paidCredits + paxToPay;
      nextGroupState.overtime_paid_total_pax = Math.max(0, Number(freshGroup.overtime_paid_total_pax) || 0) + paxToPay;
      remainingAfterPay = Math.max(0, insideCount - nextGroupState.overtime_paid_credits);
    }

    const fee = unitFee * paxToPay;

    if (!Number.isFinite(cashGiven) || cashGiven < fee) {
      await conn.rollback();
      return res.status(400).json({ success: false, message: `Uang diterima kurang dari denda (Rp ${fee.toLocaleString('id-ID')}).` });
    }

    const [shifts] = await conn.query(
      "SELECT id FROM shifts WHERE status = 'open' AND (user_id = ? OR outlet_id = ?) ORDER BY (user_id = ?) DESC, id DESC LIMIT 1",
      [req.user.id, req.user.outlet_id || 1, req.user.id]
    );
    if (shifts.length === 0) {
      await conn.rollback();
      return res.status(409).json({ success: false, message: 'Belum ada shift yang dibuka.' });
    }
    const [otProduct] = await conn.query("SELECT id FROM products WHERE sku = 'OT-FEE' LIMIT 1");
    if (otProduct.length === 0) {
      await conn.rollback();
      return res.status(500).json({ success: false, message: 'Produk denda overtime (OT-FEE) belum tersedia.' });
    }

    const orderNo = `OT-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const [orderRes] = await conn.query(`
      INSERT INTO orders (order_no, outlet_id, shift_id, cashier_id, member_id, source, status, customer_name,
                          subtotal, member_discount, voucher_discount, tax_amount, total, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pos', 'paid', 'Denda Overtime', ?, 0, 0, 0, ?, ?, NOW(), NOW())
    `, [orderNo, req.user.outlet_id || 1, shifts[0].id, req.user.id, ticket.member_id, fee, fee,
        `Overtime ${overtimeMinutes} menit (${paxToPay} org) - tiket ${ticket.ticket_code}`]);

    await conn.query(`
      INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_discount, created_at)
      VALUES (?, ?, ?, ?, ?, 0, NOW())
    `, [orderRes.insertId, otProduct[0].id, `Denda Overtime ${overtimeMinutes} menit (${paxToPay} org)`, unitFee, paxToPay]);

    const otSource = payMethod === 'qris' ? 'midtrans' : 'manual';
    const otMidtransId = payMethod === 'qris' ? `QRIS-${orderNo}` : null;
    const otApproval = payMethod === 'card_edc' ? `EDC-${crypto.randomBytes(3).toString('hex').toUpperCase()}` : null;
    await conn.query(`
      INSERT INTO payments (order_id, method, source, status, amount, cash_received, change_amount, approval_code, midtrans_order_id, paid_at, created_by, confirmed_by, created_at, updated_at)
      VALUES (?, ?, ?, 'paid', ?, ?, ?, ?, ?, NOW(), ?, ?, NOW(), NOW())
    `, [orderRes.insertId, payMethod, otSource, fee, payMethod === 'cash' ? cashGiven : null, payMethod === 'cash' ? (cashGiven - fee) : null, otApproval, otMidtransId, req.user.id, req.user.id]);

    if (nextGroupState && ticket.order_id) {
      const freshOrderRows = await conn.query('SELECT notes FROM orders WHERE id = ?', [ticket.order_id]);
      const baseNotes = freshOrderRows[0]?.[0]?.notes ?? ticket.order_notes;
      const mergedNotes = mergeOrderNotesGroup(baseNotes, nextGroupState);
      await conn.query('UPDATE orders SET notes = ?, updated_at = NOW() WHERE id = ?', [mergedNotes, ticket.order_id]);
      await conn.query(
        'UPDATE tickets SET overtime_minutes = ?, overtime_fee = ?, updated_at = NOW() WHERE id = ?',
        [overtimeMinutes, remainingAfterPay * unitFee, ticketId]
      );
    } else {
      await conn.query(
        'UPDATE tickets SET overtime_minutes = ?, overtime_fee = 0.00, updated_at = NOW() WHERE id = ?',
        [overtimeMinutes, ticketId]
      );
    }

    await conn.commit();

    res.json({
      success: true,
      message: groupState
        ? `Denda Overtime untuk ${paxToPay} orang rombongan (${ticket.ticket_code}) sebesar Rp ${fee.toLocaleString('id-ID')} lunas! (${remainingAfterPay === 0 ? 'Semua peserta di dalam siap Out Gate.' : `${remainingAfterPay} peserta lainnya belum dilunasi.`})`
        : `Tagihan Overtime Rp ${fee.toLocaleString('id-ID')} (harga 1 tiket) lunas. Silakan scan keluar (OUT) di Gate untuk membuka pintu & menyelesaikan sesi.`,
      data: {
        ticket_id: ticketId,
        invoice_number: orderNo,
        fee,
        pax_paid: paxToPay,
        remaining_unpaid_pax: remainingAfterPay,
        change_amount: cashGiven - fee
      }
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

export default router;
