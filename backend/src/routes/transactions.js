import express from 'express';
import crypto from 'node:crypto';
import { pool } from '../db_mysql.js';
import { enrichAndFilterSoftDeletes } from '../services/softDelete.js';
import {
  createInitialGroupState,
  parseBookingNotes,
  buildGroupSummary
} from '../services/groupPass.js';

const router = express.Router();

const MEMBER_PLAYGROUND_DISCOUNT_PCT = 20;
const MEMBER_CAFE_DISCOUNT_PCT = 10;
const PAYMENT_METHODS = ['CASH', 'QRIS', 'DEBIT', 'MEMBER_BALANCE'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// GET /api/v1/transactions
router.get('/', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    const [rows] = await pool.query(`
      SELECT o.*, o.order_no AS invoice_number, o.order_no AS order_number, o.total AS total_amount,
        (COALESCE(o.member_discount, 0) + COALESCE(o.voucher_discount, 0)) AS discount_amount,
        v.code AS voucher_code,
        p.method AS payment_method, p.approval_code, p.midtrans_order_id, p.card_last4, p.paid_at,
        u.name AS cashier_name, m.name AS member_name,
        (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS total_items,
        (SELECT GROUP_CONCAT(product_name SEPARATOR ', ') FROM order_items oi WHERE oi.order_id = o.id) AS items_summary
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      LEFT JOIN users u ON o.cashier_id = u.id
      LEFT JOIN members m ON o.member_id = m.id
      LEFT JOIN vouchers v ON o.voucher_id = v.id
      ORDER BY o.id DESC
      LIMIT ?
    `, [limit]);
    res.json({ success: true, data: rows });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/v1/transactions/bookings (Lookup active group bookings for Cashier Check-in)
router.get('/bookings', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const [rawRows] = await pool.query(`
      SELECT b.*, b.booking_no AS booking_code, b.contact_name AS customer_name, b.contact_phone AS customer_phone,
             b.event_date AS booking_date, b.pax_count AS guest_count,
             p.name AS package_name, p.base_price AS package_price, p.sku AS package_sku,
             p.play_minutes AS duration_minutes, p.is_open_play
      FROM bookings b
      LEFT JOIN products p ON b.package_product_id = p.id
      WHERE b.status IN ('confirmed', 'pending') AND b.order_id IS NULL
      ORDER BY b.event_date ASC, b.id DESC
      LIMIT 100
    `);
    const activeRows = await enrichAndFilterSoftDeletes('bookings', rawRows, { includeDeleted: false });
    const mapped = activeRows
      .map((b) => {
        const parsed = parseBookingNotes(b.notes);
        const depositAmount = Number(b.deposit_amount) || 0;
        const packageFallback = b.package_price ? Number(b.package_price) * Math.max(1, Number(b.pax_count) || 1) : depositAmount;
        const totalAmount = parsed.totalAmount !== null ? parsed.totalAmount : packageFallback;
        return {
          ...b,
          total_amount: totalAmount,
          deposit_amount: depositAmount,
          remaining_amount: Math.max(0, totalAmount - depositAmount),
          note_text: parsed.noteText
        };
      })
      .filter((b) => {
        if (!q) return true;
        return (
          String(b.booking_code || '').toLowerCase().includes(q) ||
          String(b.customer_name || '').toLowerCase().includes(q) ||
          String(b.customer_phone || '').toLowerCase().includes(q)
        );
      });
    res.json({ success: true, data: mapped });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET /api/v1/transactions/:invoice
router.get('/:invoice', async (req, res) => {
  try {
    const [orders] = await pool.query('SELECT * FROM orders WHERE order_no = ?', [req.params.invoice]);
    if (orders.length === 0) {
      return res.status(404).json({ success: false, message: 'Transaksi tidak ditemukan' });
    }
    const order = orders[0];
    const [items] = await pool.query('SELECT * FROM order_items WHERE order_id = ?', [order.id]);
    const [tickets] = await pool.query('SELECT * FROM tickets WHERE order_id = ?', [order.id]);
    res.json({ success: true, data: { ...order, invoice_number: order.order_no, items, tickets } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST /api/v1/transactions  (checkout kasir)
router.post('/', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const {
      customer_name,
      items,
      payment_method = 'CASH',
      payment_reference = null,
      card_last4 = null,
      member_id = null,
      voucher_id = null,
      voucher_code = null,
      cash_given,
      booking_id = null,
      group = null
    } = req.body || {};

    // Input validation
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      throw new HttpError(400, 'Keranjang belanja kosong atau terlalu banyak item.');
    }
    if (!PAYMENT_METHODS.includes(payment_method)) {
      throw new HttpError(400, 'Metode pembayaran tidak valid.');
    }
    for (const item of items) {
      if (!Number.isInteger(item.product_id) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 500) {
        throw new HttpError(400, 'Data item tidak valid (product_id/qty).');
      }
    }

    await conn.beginTransaction();

    // Shift check
    const outlet_id = req.user.outlet_id || 1;
    const [shifts] = await conn.query(
      "SELECT id FROM shifts WHERE status = 'open' AND (user_id = ? OR outlet_id = ?) ORDER BY (user_id = ?) DESC, id DESC LIMIT 1",
      [req.user.id, outlet_id, req.user.id]
    );
    if (shifts.length === 0) {
      throw new HttpError(409, 'Belum ada shift yang dibuka. Buka shift terlebih dahulu di menu Closing Shift.');
    }
    const shift_id = shifts[0].id;

    // Optional booking check-in lookup (with DB lock)
    let booking = null;
    let bookingDepositRaw = 0;
    let bookingAgreedTotal = null;
    if (booking_id) {
      const bId = Number(booking_id);
      if (!Number.isInteger(bId)) throw new HttpError(400, 'Booking ID tidak valid.');
      const [bRows] = await conn.query('SELECT * FROM bookings WHERE id = ? FOR UPDATE', [bId]);
      if (bRows.length === 0) throw new HttpError(404, 'Booking rombongan tidak ditemukan.');
      booking = bRows[0];
      if (booking.order_id || String(booking.status || '').toLowerCase() === 'completed') {
        throw new HttpError(409, `Booking ${booking.booking_no} sudah pernah di-check-in.`);
      }
      if (String(booking.status || '').toLowerCase() === 'cancelled') {
        throw new HttpError(409, `Booking ${booking.booking_no} sudah dibatalkan.`);
      }
      const parsedBooking = parseBookingNotes(booking.notes);
      bookingDepositRaw = Math.max(0, Number(booking.deposit_amount) || 0);
      bookingAgreedTotal = parsedBooking.totalAmount;
    }

    const groupParentName = String(group?.parent_name || booking?.contact_name || '').trim();
    const isGroupOrder = Boolean(booking || (group && groupParentName));
    const groupPassMode = group?.pass_mode === 'INDIVIDUAL_TICKETS' ? 'INDIVIDUAL_TICKETS' : 'MASTER_QR';
    const requestedGroupQuota = Number(group?.total_quota || booking?.pax_count || 0);

    // Product lookup
    const ids = [...new Set(items.map(i => i.product_id))];
    const [productRows] = await conn.query(
      `SELECT id, sku, name, product_type, base_price, play_minutes, covers_children, max_reentry, tolerance_minutes
       FROM products WHERE id IN (?) AND is_active = 1 AND sku <> 'OT-FEE'`, [ids]);
    const productMap = new Map(productRows.map(p => [p.id, p]));
    if (productMap.size !== ids.length) {
      throw new HttpError(400, 'Ada produk yang tidak ditemukan atau sudah tidak aktif.');
    }

    let rawSubtotal = 0;
    let playgroundSubtotal = 0;
    let cafeSubtotal = 0;
    let assignedBookingPackageLine = false;
    const lines = items.map(item => {
      const p = productMap.get(item.product_id);
      const isTicketLike = p.product_type === 'ticket' || p.product_type === 'package';
      let unitPrice = Number(p.base_price) || 0;
      if (booking && isTicketLike && !assignedBookingPackageLine && bookingAgreedTotal !== null && bookingAgreedTotal >= 0) {
        unitPrice = Number((bookingAgreedTotal / item.qty).toFixed(2));
        assignedBookingPackageLine = true;
      }
      const lineSub = Math.round(unitPrice * item.qty);
      rawSubtotal += lineSub;
      if (p.product_type === 'fnb') {
        cafeSubtotal += lineSub;
      } else {
        playgroundSubtotal += lineSub;
      }
      return { item, product: p, unitPrice, lineSub };
    });

    const subtotal = rawSubtotal;

    // Member & discount (Poin 4: Diskon 20% Tiket Masuk Playground & 10% Menu Cafe, Expired 3 Bulan)
    let member = null;
    if (member_id) {
      const [m] = await conn.query(`
        SELECT *, COALESCE(expires_on, DATE(DATE_ADD(created_at, INTERVAL 3 MONTH))) AS effective_expires_on
        FROM members
        WHERE id = ? AND status = 'active'
      `, [member_id]);
      if (m.length === 0) throw new HttpError(404, 'Member tidak ditemukan atau tidak aktif.');
      member = m[0];
      const expStr = new Date(member.effective_expires_on).toISOString().slice(0, 10);
      const todayStr = new Date().toISOString().slice(0, 10);
      if (expStr < todayStr) {
        throw new HttpError(400, `Masa berlaku kartu member ${member.name} sudah habis (Expired: ${expStr}).`);
      }
    }
    const memberPlaygroundDiscount = member ? Math.round((playgroundSubtotal * MEMBER_PLAYGROUND_DISCOUNT_PCT) / 100) : 0;
    const memberCafeDiscount = member ? Math.round((cafeSubtotal * MEMBER_CAFE_DISCOUNT_PCT) / 100) : 0;
    const memberDiscount = memberPlaygroundDiscount + memberCafeDiscount;

    // Voucher & discount (Poin 3: Menggunakan voucher potongan diskon, terpisah dari member)
    let voucher = null;
    let voucherDiscount = 0;
    if (voucher_id || voucher_code) {
      const cleanCode = String(voucher_code || '').trim().toUpperCase();
      const [vRows] = await conn.query(
        voucher_id
          ? 'SELECT * FROM vouchers WHERE id = ? FOR UPDATE'
          : 'SELECT * FROM vouchers WHERE UPPER(code) = ? ORDER BY id DESC LIMIT 1 FOR UPDATE',
        [voucher_id ? Number(voucher_id) : cleanCode]
      );
      if (vRows.length === 0) {
        throw new HttpError(404, 'Voucher potongan diskon tidak ditemukan.');
      }
      voucher = vRows[0];
      if (!voucher.is_active) {
        throw new HttpError(400, `Voucher "${voucher.code}" sudah tidak aktif.`);
      }
      if (voucher.valid_until && new Date(voucher.valid_until).getTime() < Date.now()) {
        throw new HttpError(400, `Masa berlaku voucher "${voucher.code}" sudah berakhir.`);
      }
      if (voucher.usage_limit && Number(voucher.usage_limit) > 0 && Number(voucher.used_count) >= Number(voucher.usage_limit)) {
        throw new HttpError(400, `Kuota pemakaian voucher "${voucher.code}" sudah habis.`);
      }
      const minPurchase = Number(voucher.min_purchase) || 0;
      if (subtotal < minPurchase) {
        throw new HttpError(400, `Minimal belanja untuk voucher "${voucher.code}" adalah Rp ${minPurchase.toLocaleString('id-ID')}.`);
      }

      const dType = String(voucher.discount_type || '').toLowerCase();
      const dVal = Number(voucher.discount_value) || 0;
      if (dType === 'percent' || dType === 'percentage') {
        voucherDiscount = Math.round((subtotal * dVal) / 100);
        if (voucher.max_discount && Number(voucher.max_discount) > 0) {
          voucherDiscount = Math.min(voucherDiscount, Math.round(Number(voucher.max_discount)));
        }
      } else {
        voucherDiscount = Math.round(dVal);
      }

      const maxAllowedVoucher = Math.max(0, subtotal - memberDiscount);
      voucherDiscount = Math.min(voucherDiscount, maxAllowedVoucher);
    }

    const discount = memberDiscount + voucherDiscount;
    const totalAfterDiscount = Math.max(0, rawSubtotal - discount);
    const depositApplied = booking ? Math.min(totalAfterDiscount, bookingDepositRaw) : 0;
    const orderSubtotal = Math.max(0, rawSubtotal - depositApplied);
    const total = Math.max(0, orderSubtotal - discount);
    if (rawSubtotal <= 0 && !booking) throw new HttpError(400, 'Total transaksi harus lebih dari 0.');

    // Payment processing
    let method = 'cash';
    let source = 'manual';
    let cashReceived = null;
    let changeAmount = null;
    let cardLast4 = null;
    let approvalCode = null;
    let midtransOrderId = null;

    const order_no = `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const cleanRef = String(payment_reference || '').trim().slice(0, 64) || null;
    const cleanLast4 = String(card_last4 || '').replace(/\D/g, '').slice(-4) || null;

    if (payment_method === 'CASH') {
      cashReceived = cash_given === undefined || cash_given === null ? (total === 0 ? 0 : NaN) : Number(cash_given);
      if (!Number.isFinite(cashReceived) || cashReceived < total) {
        throw new HttpError(400, 'Uang diterima kurang dari total tagihan.');
      }
      changeAmount = cashReceived - total;
    } else if (payment_method === 'QRIS') {
      method = 'qris';
      source = 'qris_outlet';
      approvalCode = cleanRef;
      midtransOrderId = cleanRef || `QRIS-${order_no}`;
    } else if (payment_method === 'DEBIT') {
      method = 'card_edc';
      source = 'edc';
      cardLast4 = cleanLast4;
      approvalCode = cleanRef || `EDC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    } else {
      if (!member) throw new HttpError(400, 'Pilih member terlebih dahulu untuk bayar dengan saldo.');
      method = 'member_balance';
      source = 'wallet';
      // Atomic wallet deduction
      const [upd] = await conn.query(
        'UPDATE members SET balance = balance - ?, updated_at = NOW() WHERE id = ? AND balance >= ?',
        [total, member.id, total]);
      if (upd.affectedRows === 0) {
        throw new HttpError(400, 'Saldo member tidak mencukupi.');
      }
    }

    // Save order
    const resolvedCustomerName = isGroupOrder
      ? groupParentName
      : (member ? member.name : (String(customer_name || '').trim() || 'Pengunjung Umum'));
    const [orderRes] = await conn.query(`
      INSERT INTO orders (order_no, outlet_id, shift_id, cashier_id, member_id, voucher_id, source, status, customer_name,
                          subtotal, member_discount, voucher_discount, tax_amount, total, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pos', 'paid', ?, ?, ?, ?, 0, ?, NOW(), NOW())
    `, [order_no, outlet_id, shift_id, req.user.id, member ? member.id : null, voucher ? voucher.id : null,
        resolvedCustomerName,
        orderSubtotal, memberDiscount, voucherDiscount, total]);
    const order_id = orderRes.insertId;

    if (voucher) {
      await conn.query(
        'UPDATE vouchers SET used_count = used_count + 1, updated_at = NOW() WHERE id = ?',
        [voucher.id]
      );
    }

    if (total > 0) {
      await conn.query(`
        INSERT INTO payments (order_id, method, source, status, amount, cash_received, change_amount,
                              card_last4, approval_code, midtrans_order_id, paid_at, created_by, confirmed_by, created_at, updated_at)
        VALUES (?, ?, ?, 'paid', ?, ?, ?, ?, ?, ?, NOW(), ?, ?, NOW(), NOW())
      `, [order_id, method, source, total, cashReceived, changeAmount, cardLast4, approvalCode, midtransOrderId, req.user.id, req.user.id]);
    }

    // Order items & tickets
    const datePart = new Date().toISOString().slice(5, 10).replace('-', '');
    const generatedTickets = [];
    const ticketVisitorsMap = {};
    let groupState = null;
    let issuedGroupPass = false;

    const totalTicketUnitsInCart = lines
      .filter(({ product }) => product.product_type === 'ticket' || product.product_type === 'package')
      .reduce((acc, { item, product }) => acc + (item.qty * Math.max(product.covers_children || 1, 1)), 0);
    const resolvedGroupQuota = Math.max(1, requestedGroupQuota || totalTicketUnitsInCart || 1);

    for (const { item, product, unitPrice } of lines) {
      const linePct = member ? (product.product_type === 'fnb' ? MEMBER_CAFE_DISCOUNT_PCT : MEMBER_PLAYGROUND_DISCOUNT_PCT) : 0;
      const lineDiscount = member ? Math.round((unitPrice * item.qty * linePct) / 100) : 0;
      const [itemRes] = await conn.query(`
        INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, line_discount, created_at)
        VALUES (?, ?, ?, ?, ?, ?, NOW())
      `, [order_id, product.id, product.name, unitPrice, item.qty, lineDiscount]);

      if (product.product_type === 'ticket' || product.product_type === 'package') {
        if (isGroupOrder && !issuedGroupPass) {
          issuedGroupPass = true;
          if (groupPassMode === 'MASTER_QR') {
            const ticket_code = `GRP-${datePart}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
            ticketVisitorsMap[ticket_code] = groupParentName;
            groupState = createInitialGroupState({
              parentName: groupParentName,
              totalQuota: resolvedGroupQuota,
              passMode: 'MASTER_QR',
              bookingId: booking?.id || null,
              bookingCode: booking?.booking_no || null,
              depositApplied,
              masterTicketCode: ticket_code
            });

            await conn.query(`
              INSERT INTO tickets (ticket_code, order_id, order_item_id, outlet_id, product_id, member_id, status, valid_date,
                                   play_minutes, tolerance_minutes, max_reentry, reentries_used, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, 'unused', CURDATE(), ?, ?, ?, 0, NOW(), NOW())
            `, [ticket_code, order_id, itemRes.insertId, outlet_id, product.id, member ? member.id : null,
                product.play_minutes || null, product.tolerance_minutes ?? 10, product.max_reentry ?? 2]);

            generatedTickets.push({
              ticket_code,
              qr_token: ticket_code,
              visitor_name: `${groupParentName} (Kuota 1-${resolvedGroupQuota})`,
              package_name: product.name,
              duration_minutes: product.play_minutes,
              grace_period_minutes: product.tolerance_minutes ?? 10,
              max_reentry: product.max_reentry ?? 2,
              is_group_master: true,
              total_quota: resolvedGroupQuota
            });
          } else {
            groupState = createInitialGroupState({
              parentName: groupParentName,
              totalQuota: resolvedGroupQuota,
              passMode: 'INDIVIDUAL_TICKETS',
              bookingId: booking?.id || null,
              bookingCode: booking?.booking_no || null,
              depositApplied,
              masterTicketCode: null
            });
            const names = Array.isArray(item.visitor_names) ? item.visitor_names : [];
            for (let i = 0; i < resolvedGroupQuota; i++) {
              const ticket_code = `TCK-${datePart}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
              const rawName = String(names[i] || '').trim();
              const finalVisitorName = rawName || `${groupParentName} #${i + 1}`;
              ticketVisitorsMap[ticket_code] = finalVisitorName;

              await conn.query(`
                INSERT INTO tickets (ticket_code, order_id, order_item_id, outlet_id, product_id, member_id, status, valid_date,
                                     play_minutes, tolerance_minutes, max_reentry, reentries_used, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 'unused', CURDATE(), ?, ?, ?, 0, NOW(), NOW())
              `, [ticket_code, order_id, itemRes.insertId, outlet_id, product.id, member ? member.id : null,
                  product.play_minutes || null, product.tolerance_minutes ?? 10, product.max_reentry ?? 2]);

              generatedTickets.push({
                ticket_code,
                qr_token: ticket_code,
                visitor_name: finalVisitorName,
                package_name: product.name,
                duration_minutes: product.play_minutes,
                grace_period_minutes: product.tolerance_minutes ?? 10,
                max_reentry: product.max_reentry ?? 2
              });
            }
          }
          continue;
        }

        const perUnit = Math.max(product.covers_children || 1, 1);
        const totalTickets = item.qty * perUnit;
        const names = Array.isArray(item.visitor_names) ? item.visitor_names : [];

        for (let i = 0; i < totalTickets; i++) {
          const ticket_code = `TCK-${datePart}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
          const rawName = String(names[i] || '').trim();
          const fallbackBase = String(names[0] || customer_name || (member ? member.name : '') || '').trim();
          const finalVisitorName = rawName
            || (fallbackBase ? (totalTickets > 1 ? `${fallbackBase} #${i + 1}` : fallbackBase) : `Pengunjung #${i + 1}`);

          ticketVisitorsMap[ticket_code] = finalVisitorName;

          await conn.query(`
            INSERT INTO tickets (ticket_code, order_id, order_item_id, outlet_id, product_id, member_id, status, valid_date,
                                 play_minutes, tolerance_minutes, max_reentry, reentries_used, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'unused', CURDATE(), ?, ?, ?, 0, NOW(), NOW())
          `, [ticket_code, order_id, itemRes.insertId, outlet_id, product.id, member ? member.id : null,
              product.play_minutes || null, product.tolerance_minutes ?? 10, product.max_reentry ?? 2]);

          generatedTickets.push({
            ticket_code,
            qr_token: ticket_code,
            visitor_name: finalVisitorName,
            package_name: product.name,
            duration_minutes: product.play_minutes,
            grace_period_minutes: product.tolerance_minutes ?? 10,
            max_reentry: product.max_reentry ?? 2
          });
        }
      }
    }

    if (booking) {
      await conn.query(
        "UPDATE bookings SET order_id = ?, status = 'completed', updated_at = NOW() WHERE id = ?",
        [order_id, booking.id]
      );
    }

    if (Object.keys(ticketVisitorsMap).length > 0 || groupState) {
      const notesPayload = {};
      if (Object.keys(ticketVisitorsMap).length > 0) notesPayload.ticket_visitors = ticketVisitorsMap;
      if (groupState) notesPayload.group = groupState;
      await conn.query(
        'UPDATE orders SET notes = ? WHERE id = ?',
        [JSON.stringify(notesPayload), order_id]
      );
    }

    await conn.commit();

    res.status(201).json({
      success: true,
      message: 'Transaksi berhasil disimpan',
      data: {
        transaction_id: order_id,
        invoice_number: order_no,
        subtotal,
        discount,
        member_discount: memberDiscount,
        member_playground_discount: memberPlaygroundDiscount,
        member_cafe_discount: memberCafeDiscount,
        voucher_discount: voucherDiscount,
        voucher_code: voucher ? voucher.code : null,
        deposit_applied: depositApplied,
        booking_code: booking ? booking.booking_no : null,
        total_amount: total,
        cash_received: cashReceived,
        change_amount: changeAmount,
        payment_method,
        payment_status: 'PAID',
        group_info: buildGroupSummary(groupState),
        items: lines.map(({ item, product, unitPrice }) => ({
          name: product.name, qty: item.qty, price: unitPrice, category: product.product_type
        })),
        tickets: generatedTickets
      }
    });
  } catch (error) {
    await conn.rollback().catch(() => {});
    const status = error instanceof HttpError ? error.status : 500;
    res.status(status).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

export default router;
