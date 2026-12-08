/**
 * Shared helpers for Playtopia Group Pass ("Rombongan") quota, bookings metadata,
 * slot 1..N tracking, and per-person overtime settlement.
 */

export function parseJsonObject(raw) {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parseOrderNotes(raw) {
  const obj = parseJsonObject(raw);
  if (!obj) {
    return {
      rawObj: {},
      ticketVisitors: {},
      group: null
    };
  }
  return {
    rawObj: obj,
    ticketVisitors: obj.ticket_visitors && typeof obj.ticket_visitors === 'object' ? obj.ticket_visitors : {},
    group: obj.group && typeof obj.group === 'object' ? obj.group : null
  };
}

export function mergeOrderNotesGroup(rawNotes, nextGroup, extraTicketVisitors = null) {
  const { rawObj, ticketVisitors } = parseOrderNotes(rawNotes);
  const mergedVisitors = extraTicketVisitors ? { ...ticketVisitors, ...extraTicketVisitors } : ticketVisitors;
  const out = { ...rawObj };
  if (Object.keys(mergedVisitors).length > 0) {
    out.ticket_visitors = mergedVisitors;
  }
  if (nextGroup) {
    out.group = nextGroup;
  }
  return JSON.stringify(out);
}

export function parseBookingNotes(raw) {
  const obj = parseJsonObject(raw);
  if (obj && ('total_amount' in obj || 'note_text' in obj)) {
    const numTotal = Number(obj.total_amount);
    return {
      totalAmount: Number.isFinite(numTotal) && numTotal >= 0 ? numTotal : null,
      noteText: String(obj.note_text || '').trim()
    };
  }
  return {
    totalAmount: null,
    noteText: String(raw || '').trim()
  };
}

export function serializeBookingNotes(totalAmount, noteText = '') {
  const cleanNote = String(noteText || '').trim();
  const numericTotal = Number(totalAmount);
  const hasTotal = Number.isFinite(numericTotal) && numericTotal >= 0;
  if (!hasTotal && !cleanNote) return null;
  return JSON.stringify({
    total_amount: hasTotal ? Math.round(numericTotal) : null,
    note_text: cleanNote
  });
}

export function createInitialGroupState({
  parentName,
  totalQuota,
  passMode = 'MASTER_QR',
  bookingId = null,
  bookingCode = null,
  depositApplied = 0,
  masterTicketCode = null
}) {
  const quota = Math.max(1, Math.min(500, Math.round(Number(totalQuota) || 1)));
  return {
    parent_name: String(parentName || 'Rombongan').trim(),
    total_quota: quota,
    pass_mode: passMode === 'INDIVIDUAL_TICKETS' ? 'INDIVIDUAL_TICKETS' : 'MASTER_QR',
    master_ticket_code: masterTicketCode || null,
    booking_id: bookingId || null,
    booking_code: bookingCode || null,
    deposit_applied: Math.max(0, Math.round(Number(depositApplied) || 0)),
    entered_count: 0,
    inside_count: 0,
    exited_count: 0,
    toilet_out_count: 0,
    overtime_paid_credits: 0,
    overtime_paid_total_pax: 0,
    slots: []
  };
}

export function buildGroupSummary(group) {
  if (!group) return null;
  const totalQuota = Math.max(1, Number(group.total_quota) || 1);
  const enteredCount = Math.max(0, Number(group.entered_count) || 0);
  const insideCount = Math.max(0, Number(group.inside_count) || 0);
  const exitedCount = Math.max(0, Number(group.exited_count) || 0);
  const toiletOutCount = Math.max(0, Number(group.toilet_out_count) || 0);
  const paidCredits = Math.max(0, Number(group.overtime_paid_credits) || 0);

  return {
    is_group: true,
    parent_name: group.parent_name || 'Rombongan',
    pass_mode: group.pass_mode || 'MASTER_QR',
    master_ticket_code: group.master_ticket_code || null,
    booking_id: group.booking_id || null,
    booking_code: group.booking_code || null,
    deposit_applied: Number(group.deposit_applied) || 0,
    total_quota: totalQuota,
    entered_count: enteredCount,
    inside_count: insideCount,
    exited_count: exitedCount,
    toilet_out_count: toiletOutCount,
    remaining_quota: Math.max(0, totalQuota - enteredCount),
    overtime_paid_credits: paidCredits,
    overtime_paid_total_pax: Math.max(0, Number(group.overtime_paid_total_pax) || 0),
    unpaid_inside_count: Math.max(0, insideCount - paidCredits),
    slots: Array.isArray(group.slots) ? group.slots : []
  };
}

/**
 * Computes state transition for scanning IN with a MASTER_QR group ticket.
 */
export function processMasterGroupEntry(group, {
  ticketStatus,
  hasStarted,
  isExpired,
  maxReentry = 2,
  nowIso,
  entryMode = 'AUTO'
}) {
  const next = JSON.parse(JSON.stringify(group));
  next.slots = Array.isArray(next.slots) ? next.slots : [];
  const totalQuota = Math.max(1, Number(next.total_quota) || 1);
  const toiletCount = Math.max(0, Number(next.toilet_out_count) || 0);
  const enteredCount = Math.max(0, Number(next.entered_count) || 0);

  if (hasStarted && isExpired) {
    return {
      allowed: false,
      denyReason: 'TIME_EXPIRED',
      message: `Waktu bermain rombongan ${next.parent_name} sudah habis! Tidak dapat masuk lagi.`
    };
  }

  const wantsToiletReturn =
    toiletCount > 0 && (entryMode === 'TOILET_RETURN' || entryMode === 'AUTO');

  if (wantsToiletReturn) {
    const slot = next.slots.find((s) => s.status === 'toilet');
    if (slot) {
      const used = Number(slot.reentries_used) || 0;
      if (used >= maxReentry) {
        return {
          allowed: false,
          denyReason: 'MAX_REENTRY_EXCEEDED',
          message: `Batas keluar-masuk toilet untuk ${slot.label} (${maxReentry}x) sudah habis.`
        };
      }
      slot.reentries_used = used + 1;
      slot.status = 'inside';
      slot.last_in_at = nowIso;
      next.toilet_out_count = Math.max(0, toiletCount - 1);
      next.inside_count = Math.max(0, Number(next.inside_count) || 0) + 1;

      const remainingQuota = Math.max(0, totalQuota - enteredCount);
      return {
        allowed: true,
        entryKind: 'TOILET_RETURN',
        shouldActivateTicket: ticketStatus === 'unused' || !hasStarted,
        slot,
        nextGroup: next,
        message: `${slot.label} masuk kembali dari toilet (Re-entry ${slot.reentries_used}/${maxReentry}). Di dalam: ${next.inside_count}/${totalQuota}, Sisa kuota baru: ${remainingQuota}.`
      };
    }
  }

  if (enteredCount >= totalQuota) {
    return {
      allowed: false,
      denyReason: 'QUOTA_EXCEEDED',
      message: `Kuota rombongan ${next.parent_name} (${totalQuota}/${totalQuota}) sudah habis terpakai semua!`
    };
  }

  const slotNumber = enteredCount + 1;
  const newSlot = {
    slot: slotNumber,
    label: `${next.parent_name} #${slotNumber}`,
    status: 'inside',
    first_in_at: nowIso,
    last_in_at: nowIso,
    last_out_at: null,
    reentries_used: 0
  };
  next.slots.push(newSlot);
  next.entered_count = slotNumber;
  next.inside_count = Math.max(0, Number(next.inside_count) || 0) + 1;

  const remainingQuota = Math.max(0, totalQuota - slotNumber);
  return {
    allowed: true,
    entryKind: 'NEW_SLOT',
    shouldActivateTicket: ticketStatus === 'unused' || !hasStarted,
    slot: newSlot,
    nextGroup: next,
    message: `${next.parent_name} — Peserta #${slotNumber}/${totalQuota} masuk! Gate terbuka 10 detik. (Di dalam: ${next.inside_count}, Sisa kuota: ${remainingQuota})`
  };
}

/**
 * Computes state transition for scanning OUT with a MASTER_QR group ticket.
 */
export function processMasterGroupExit(group, {
  ticketStatus,
  maxReentry = 2,
  nowIso,
  exitType = 'FINISH',
  isOvertime = false,
  overtimeMinutes = 0,
  unitOvertimeFee = 0
}) {
  const next = JSON.parse(JSON.stringify(group));
  next.slots = Array.isArray(next.slots) ? next.slots : [];
  const totalQuota = Math.max(1, Number(next.total_quota) || 1);
  const enteredCount = Math.max(0, Number(next.entered_count) || 0);
  const insideCount = Math.max(0, Number(next.inside_count) || 0);
  const toiletCount = Math.max(0, Number(next.toilet_out_count) || 0);

  if (ticketStatus === 'unused' || enteredCount === 0) {
    return {
      allowed: false,
      denyReason: 'TICKET_NOT_USED',
      message: `Rombongan ${next.parent_name} belum memiliki peserta yang scan masuk!`
    };
  }

  if (insideCount <= 0) {
    return {
      allowed: false,
      denyReason: 'NO_PARTICIPANT_INSIDE',
      message: `Semua peserta ${next.parent_name} yang masuk saat ini sudah berada di luar area (Di dalam: 0, Masuk: ${enteredCount}/${totalQuota}).`
    };
  }

  const paidCredits = Math.max(0, Number(next.overtime_paid_credits) || 0);
  if (isOvertime && paidCredits <= 0) {
    const unpaidInside = insideCount;
    return {
      allowed: false,
      denyReason: 'OVERTIME',
      message: `Overtime ${overtimeMinutes} menit untuk ${next.parent_name}! Denda 1 orang: Rp ${unitOvertimeFee.toLocaleString('id-ID')} (${unpaidInside} org di dalam = total Rp ${(unitOvertimeFee * unpaidInside).toLocaleString('id-ID')}). Lunasi di kasir / monitoring terlebih dahulu.`,
      overtimeDetails: {
        overtime_minutes: overtimeMinutes,
        unit_fee: unitOvertimeFee,
        inside_count: unpaidInside,
        total_group_fee: unitOvertimeFee * unpaidInside
      }
    };
  }

  const usedOvertimeCredit = isOvertime && paidCredits > 0;
  const isToiletExit = String(exitType || '').toUpperCase() === 'TOILET' && !usedOvertimeCredit;

  if (isToiletExit) {
    const slot = next.slots.find((s) => s.status === 'inside' && (Number(s.reentries_used) || 0) < maxReentry);
    if (!slot) {
      return {
        allowed: false,
        denyReason: 'MAX_REENTRY_EXCEEDED',
        message: `Semua peserta ${next.parent_name} di dalam sudah mencapai batas izin toilet (${maxReentry}x). Gunakan mode Keluar Selesai (Pulang).`
      };
    }
    slot.status = 'toilet';
    slot.last_out_at = nowIso;
    next.inside_count = Math.max(0, insideCount - 1);
    next.toilet_out_count = toiletCount + 1;

    return {
      allowed: true,
      exitMode: 'TOILET',
      slot,
      nextGroup: next,
      allCompleted: false,
      message: `${slot.label} izin keluar ke toilet (Di dalam: ${next.inside_count}, Di toilet: ${next.toilet_out_count}). Gate terbuka 10 detik.`
    };
  }

  const slot = next.slots.find((s) => s.status === 'inside');
  if (slot) {
    slot.status = 'completed';
    slot.last_out_at = nowIso;
    if (usedOvertimeCredit) slot.overtime_paid = true;
  }
  if (usedOvertimeCredit) {
    next.overtime_paid_credits = Math.max(0, paidCredits - 1);
  }
  next.inside_count = Math.max(0, insideCount - 1);
  next.exited_count = Math.max(0, Number(next.exited_count) || 0) + 1;

  const allCompleted =
    next.inside_count === 0 &&
    Math.max(0, Number(next.toilet_out_count) || 0) === 0 &&
    enteredCount >= totalQuota;

  return {
    allowed: true,
    exitMode: 'COMPLETED',
    slot,
    nextGroup: next,
    allCompleted,
    message: allCompleted
      ? `Seluruh rombongan ${next.parent_name} (${totalQuota}/${totalQuota}) telah selesai bermain dan keluar!`
      : `${slot ? slot.label : next.parent_name} keluar selesai! (Di dalam: ${next.inside_count}, Keluar: ${next.exited_count}/${enteredCount}, Sisa kuota masuk: ${Math.max(0, totalQuota - enteredCount)})`
  };
}
