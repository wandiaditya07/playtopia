import {
  ensurePlaytopiaDb,
  getRoleMenuStructure,
  hashPassword,
  localDate,
  localTs,
  logAudit,
  qAll,
  qLastId,
  qOne,
  qRun
} from './playtopiaDemoDb'

function makeJwt(user) {
  const b64u = obj => btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600
  return {
    token: `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ id: user.id, email: user.email, role: user.role, exp })}.demo`,
    expires_at: new Date(exp * 1000).toISOString()
  }
}

function getAuthUser(token) {
  if (!token) return null
  try {
    const parts = token.split('.')
    if (parts.length < 2) return null
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')))
    const row = qOne(`
      SELECT u.*, r.name AS role_name, r.description AS role_description
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE u.id = ? AND u.is_active = 1 LIMIT 1
    `, [payload.id])
    if (!row) return null
    return {
      id: row.id,
      role_id: row.role_id,
      name: row.name,
      email: row.email,
      role: row.role_name,
      role_name: row.role_name,
      role_description: row.role_description,
      outlet_id: row.outlet_id
    }
  } catch {
    return null
  }
}

function enrichTicket(row, exactSeconds = false) {
  const nowMs = Date.now()
  const isOpenPlay = Boolean(row.is_open_play) || !row.duration_minutes
  const base = {
    ...row,
    is_open_play: isOpenPlay,
    product_name: row.product_name || 'Tiket Playground',
    visitor_name: row.visitor_name || 'Pengunjung',
    order_number: row.order_no || row.order_number || '-',
    status: row.status || 'unused'
  }
  if (!row.start_time || !row.expiry_time) {
    return {
      ...base,
      ...(exactSeconds ? { remaining_seconds: (row.duration_minutes || 0) * 60 } : {}),
      remaining_minutes: row.duration_minutes || 0,
      is_overtime: false,
      overtime_due: false,
      overtime_paid: 0,
      overtime_fee: 0,
      overtime_total_group_fee: 0,
      calculated_overtime_minutes: 0
    }
  }
  const expMs = new Date(String(row.expiry_time).replace(' ', 'T')).getTime()
  const diffMs = expMs - nowMs
  const diffSec = Math.floor(diffMs / 1000)
  const diffMin = Math.round(diffMs / 60000)
  const isOvertime = !isOpenPlay && (exactSeconds ? diffSec < 0 : diffMin < 0)
  const otMin = isOvertime ? (exactSeconds ? Math.ceil(Math.abs(diffSec) / 60) : Math.max(1, Math.abs(diffMin))) : 0
  const otPaid = Number(row.overtime_minutes) > 0 && Number(row.overtime_fee) === 0 ? 1 : 0
  const blocks = Math.max(1, Math.ceil(Math.max(1, otMin) / 60))
  const fee = isOvertime && !otPaid ? blocks * Math.max(50000, Number(row.ticket_price || 50000)) : 0
  return {
    ...base,
    ...(exactSeconds ? { remaining_seconds: isOvertime ? diffSec : Math.max(0, diffSec) } : {}),
    remaining_minutes: isOvertime ? 0 : Math.max(0, diffMin),
    is_overtime: isOvertime,
    overtime_due: isOvertime && !otPaid,
    overtime_paid: otPaid,
    overtime_fee: fee,
    overtime_total_group_fee: fee,
    calculated_overtime_minutes: otMin
  }
}

function getShiftStats(shiftId) {
  const orders = qAll("SELECT * FROM orders WHERE shift_id = ? AND status = 'paid'", [shiftId])
  let total_revenue = 0, cash_total = 0, qris_total = 0, debit_total = 0, member_balance_total = 0
  let playground_sales = 0, cafe_sales = 0
  for (const o of orders) {
    total_revenue += Number(o.total || 0)
    const pay = qOne("SELECT method, amount FROM payments WHERE order_id = ? AND status = 'paid' LIMIT 1", [o.id])
    if (pay) {
      if (pay.method === 'cash') cash_total += Number(pay.amount || 0)
      else if (pay.method === 'qris') qris_total += Number(pay.amount || 0)
      else if (pay.method === 'card_edc' || pay.method === 'debit') debit_total += Number(pay.amount || 0)
      else if (pay.method === 'member_balance') member_balance_total += Number(pay.amount || 0)
    }
    const items = qAll(`
      SELECT oi.line_total, bu.code AS cat
      FROM order_items oi
      JOIN products p ON p.id = oi.product_id
      JOIN business_units bu ON bu.id = p.business_unit_id
      WHERE oi.order_id = ?
    `, [o.id])
    for (const it of items) {
      if (it.cat === 'PLAYGROUND') playground_sales += Number(it.line_total || 0)
      else if (it.cat === 'CAFE') cafe_sales += Number(it.line_total || 0)
    }
  }
  return {
    total_transactions: orders.length,
    total_revenue,
    cash_total,
    qris_total,
    debit_total,
    member_balance_total,
    playground_sales,
    cafe_sales
  }
}

function getSettingsObj() {
  const map = {}
  qAll('SELECT key, value FROM settings').forEach(r => { map[r.key] = r.value })
  return map
}

function fail(status, message, code = null) {
  return { ok: false, status, json: { success: false, code, message } }
}

function ok(data = null, extra = {}) {
  return { ok: true, status: 200, json: { success: true, data, ...extra } }
}

export async function playtopiaDemoRequest(rawPath, { method = 'GET', body, token, auth = true } = {}) {
  await ensurePlaytopiaDb()
  const verb = String(method || 'GET').toUpperCase()
  const [pathname, search = ''] = String(rawPath || '').split('?')
  const params = new URLSearchParams(search)
  const payload = body && typeof body === 'object' ? body : {}
  const today = localDate()
  const ts = localTs()

  // ---------------- PUBLIC ROUTES ----------------
  if (verb === 'POST' && pathname === '/auth/login') {
    const email = String(payload.email || '').trim().toLowerCase()
    const pw = String(payload.password || '')
    if (!email || !pw) return fail(400, 'Email dan password wajib diisi.', 'VALIDATION')
    const row = qOne(`
      SELECT u.*, r.name AS role_name, r.description AS role_description
      FROM users u JOIN roles r ON r.id = u.role_id
      WHERE LOWER(u.email) = ? LIMIT 1
    `, [email])
    if (!row || (await hashPassword(pw)) !== row.password_hash) {
      return fail(401, 'Email atau password salah.', 'INVALID_CREDENTIALS')
    }
    if (!row.is_active) return fail(403, 'Akun Anda dinonaktifkan. Hubungi admin.', 'USER_INACTIVE')
    qRun('UPDATE users SET last_login_at = ? WHERE id = ?', [ts, row.id])
    const user = { id: row.id, role_id: row.role_id, name: row.name, email: row.email, role: row.role_name, role_description: row.role_description, outlet_id: row.outlet_id }
    const jwt = makeJwt(user)
    const { menu_groups, permissions } = getRoleMenuStructure(user.role_id)
    logAudit(user.name, 'LOGIN', 'auth', `Login berhasil (${user.email})`)
    return ok({ token: jwt.token, expires_at: jwt.expires_at, user, menu_groups, permissions })
  }

  if (verb === 'POST' && pathname === '/waivers/public') {
    const code = `WVR-${String(Date.now()).slice(-4)}`
    qRun('INSERT INTO waivers (waiver_code, parent_name, parent_phone, parent_email, children_json, agreed_at) VALUES (?, ?, ?, ?, ?, ?)', [
      code, payload.parent_name || 'Orang Tua', payload.parent_phone || '', payload.parent_email || '', JSON.stringify(payload.children || []), ts
    ])
    return ok({ waiver_code: code, parent_name: payload.parent_name, agreed_at: ts })
  }

  if (verb === 'GET' && pathname === '/waivers/public/lookup') {
    const phone = String(params.get('phone') || '').trim()
    const row = qOne('SELECT * FROM waivers WHERE parent_phone = ? ORDER BY id DESC LIMIT 1', [phone])
    if (!row) return fail(404, 'Data waiver tidak ditemukan.')
    return ok({ ...row, children: JSON.parse(row.children_json || '[]') })
  }

  // ---------------- AUTH GUARD ----------------
  const me = getAuthUser(token)
  if (auth && !me) return fail(401, 'Sesi berakhir. Silakan login kembali.', 'TOKEN_EXPIRED')

  if (verb === 'GET' && pathname === '/auth/me') {
    const { menu_groups, permissions } = getRoleMenuStructure(me.role_id)
    return ok({ user: me, menu_groups, permissions })
  }

  // ---------------- DASHBOARD ----------------
  if (verb === 'GET' && pathname === '/admin/dashboard') {
    const todayOrders = qAll("SELECT * FROM orders WHERE status = 'paid' AND created_at LIKE ?", [`${today}%`])
    const revenue_today = todayOrders.reduce((s, o) => s + Number(o.total || 0), 0)
    const activeTix = qAll("SELECT t.*, p.name AS product_name FROM tickets t LEFT JOIN products p ON p.id = t.product_id WHERE t.status = 'inside'").map(t => enrichTicket(t))
    const overtime_visitors = activeTix.filter(t => t.is_overtime).length
    const members = qAll("SELECT balance FROM members WHERE status = 'active'")
    const revenue_by_unit = qAll(`
      SELECT bu.code, bu.name, COALESCE(SUM(oi.line_total), 0) AS revenue, COALESCE(SUM(oi.qty), 0) AS qty_sold
      FROM business_units bu
      LEFT JOIN products p ON p.business_unit_id = bu.id
      LEFT JOIN order_items oi ON oi.product_id = p.id
      WHERE bu.is_active = 1
      GROUP BY bu.id
      ORDER BY bu.id ASC
    `)
    const recent_orders = qAll(`
      SELECT o.id, o.order_no AS order_number, o.total, o.created_at, u.name AS cashier_name, m.name AS member_name, p.method AS payment_method
      FROM orders o
      LEFT JOIN users u ON u.id = o.cashier_id
      LEFT JOIN members m ON m.id = o.member_id
      LEFT JOIN payments p ON p.order_id = o.id
      ORDER BY o.id DESC LIMIT 8
    `)
    return ok({
      kpis: {
        revenue_today,
        orders_today: todayOrders.length,
        active_visitors: activeTix.length,
        overtime_visitors,
        total_members: members.length,
        total_member_balance: members.reduce((s, m) => s + Number(m.balance || 0), 0)
      },
      revenue_by_unit,
      recent_orders
    })
  }

  // ---------------- RUNTIME / SETTINGS ----------------
  if (verb === 'GET' && pathname === '/admin/runtime-config') {
    const s = getSettingsObj()
    return ok({ enable_time_simulator: s.enable_time_simulator !== '0', outlet_name: s.outlet_name || 'Playtopia' })
  }
  if (verb === 'GET' && pathname === '/admin/settings') {
    return ok(qAll('SELECT * FROM settings ORDER BY key'))
  }
  if ((verb === 'PUT' || verb === 'POST') && pathname === '/admin/settings') {
    if (Array.isArray(payload.settings)) {
      payload.settings.forEach(item => qRun('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [item.key, String(item.value)]))
    } else if (payload.key) {
      qRun('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [payload.key, String(payload.value)])
    } else {
      Object.entries(payload).forEach(([k, v]) => qRun('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, String(v)]))
    }
    return ok({ updated: true })
  }

  // ---------------- PRODUCTS & CATALOG ----------------
  if (verb === 'GET' && pathname === '/products') {
    const cat = params.get('category')
    let sql = `
      SELECT p.id, p.business_unit_id, p.sku AS code, p.name, bu.code AS category, bu.name AS unit_name,
        p.product_type, p.base_price AS price, p.play_minutes AS duration_minutes, p.covers_children,
        p.is_open_play, p.max_reentry, p.tolerance_minutes, p.is_active
      FROM products p JOIN business_units bu ON p.business_unit_id = bu.id
      WHERE p.is_active = 1 AND bu.is_active = 1
    `
    const bind = []
    if (cat && cat !== 'ALL') { sql += ' AND bu.code = ?'; bind.push(cat) }
    sql += ' ORDER BY bu.id ASC, p.base_price ASC'
    const rows = qAll(sql, bind).map(p => ({
      ...p,
      description: p.is_open_play ? 'Bermain seharian sepuasnya tanpa batas waktu' : p.duration_minutes ? `Durasi ${p.duration_minutes} Menit + Toleransi ${p.tolerance_minutes || 10} Menit, Maks ${p.max_reentry || 2}x Keluar` : `Item ${p.unit_name}`
    }))
    const units = qAll('SELECT * FROM business_units WHERE is_active = 1 ORDER BY id')
    return { ok: true, status: 200, json: { success: true, data: rows, units } }
  }
  if (verb === 'GET' && pathname === '/admin/catalog') {
    const products = qAll('SELECT p.*, bu.name AS unit_name, bu.code AS unit_code FROM products p JOIN business_units bu ON bu.id = p.business_unit_id ORDER BY p.id')
    const business_units = qAll('SELECT * FROM business_units ORDER BY id')
    return ok({ products, business_units })
  }
  if (verb === 'POST' && pathname === '/admin/products') {
    qRun('INSERT INTO products (business_unit_id, sku, name, product_type, base_price, play_minutes, covers_children, is_open_play, max_reentry, tolerance_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      Number(payload.business_unit_id || 1), payload.sku || payload.code || `SKU-${Date.now().toString().slice(-4)}`, payload.name, payload.product_type || 'ticket',
      Number(payload.base_price ?? payload.price ?? 0), payload.play_minutes || payload.duration_minutes || null, Number(payload.covers_children || 1),
      payload.is_open_play ? 1 : 0, Number(payload.max_reentry || 2), Number(payload.tolerance_minutes || 10)
    ])
    return ok({ id: qLastId() })
  }
  const prodMatch = pathname.match(/^\/admin\/products\/(\d+)$/)
  if (verb === 'PUT' && prodMatch) {
    qRun('UPDATE products SET name = COALESCE(?, name), base_price = COALESCE(?, base_price), play_minutes = ?, is_open_play = ?, is_active = COALESCE(?, is_active) WHERE id = ?', [
      payload.name, payload.base_price ?? payload.price, payload.play_minutes ?? payload.duration_minutes ?? null, payload.is_open_play ? 1 : 0, payload.is_active === undefined ? null : (payload.is_active ? 1 : 0), Number(prodMatch[1])
    ])
    return ok({ updated: true })
  }
  if (verb === 'DELETE' && prodMatch) {
    qRun('UPDATE products SET is_active = 0 WHERE id = ?', [Number(prodMatch[1])])
    return ok({ deleted: true })
  }
  if (verb === 'POST' && pathname === '/admin/business-units') {
    qRun('INSERT INTO business_units (code, name) VALUES (?, ?)', [String(payload.code || '').toUpperCase(), payload.name])
    return ok({ id: qLastId() })
  }

  // ---------------- SHIFTS ----------------
  if (verb === 'GET' && pathname === '/shifts/current') {
    const shift = qOne(`
      SELECT s.*, u.name AS cashier_name FROM shifts s JOIN users u ON s.user_id = u.id
      WHERE s.status = 'open' ORDER BY (s.user_id = ?) DESC, s.id DESC LIMIT 1
    `, [me.id])
    if (!shift) return ok(null, { message: 'Tidak ada shift yang sedang buka' })
    const stats = getShiftStats(shift.id)
    return ok({ shift, stats: { ...stats, expected_cash_drawer: Number(shift.opening_cash || 0) + stats.cash_total } })
  }
  if (verb === 'POST' && pathname === '/shifts/open') {
    const opening = Number(payload.opening_cash || 0)
    qRun("INSERT INTO shifts (outlet_id, user_id, opening_cash, status, opened_at) VALUES (1, ?, ?, 'open', ?)", [me.id, opening, ts])
    const shift = qOne('SELECT s.*, u.name AS cashier_name FROM shifts s JOIN users u ON s.user_id = u.id WHERE s.id = ?', [qLastId()])
    logAudit(me.name, 'SHIFT_OPEN', 'shifts', `Buka shift modal Rp ${opening.toLocaleString('id-ID')}`)
    return ok({ shift, stats: { ...getShiftStats(shift.id), expected_cash_drawer: opening } })
  }
  if (verb === 'POST' && pathname === '/shifts/close') {
    const shift = qOne("SELECT * FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1")
    if (!shift) return fail(400, 'Tidak ada shift aktif.')
    const stats = getShiftStats(shift.id)
    const expected = Number(shift.opening_cash || 0) + stats.cash_total
    const actual = Number(payload.closing_cash ?? expected)
    qRun("UPDATE shifts SET status = 'closed', closing_cash = ?, expected_cash = ?, cash_difference = ?, notes = ?, closed_at = ? WHERE id = ?", [
      actual, expected, actual - expected, payload.notes || '', ts, shift.id
    ])
    logAudit(me.name, 'SHIFT_CLOSE', 'shifts', `Tutup shift #${shift.id} (selisih Rp ${(actual - expected).toLocaleString('id-ID')})`)
    return ok({ shift_id: shift.id, expected_cash: expected, closing_cash: actual, cash_difference: actual - expected, stats })
  }
  if (verb === 'GET' && pathname === '/shifts/history') {
    const rows = qAll(`
      SELECT s.*, u.name AS cashier_name, o.name AS outlet_name
      FROM shifts s JOIN users u ON s.user_id = u.id LEFT JOIN outlets o ON o.id = s.outlet_id
      ORDER BY s.id DESC LIMIT 50
    `).map(s => ({ ...s, ...getShiftStats(s.id) }))
    return ok(rows)
  }
  if (verb === 'POST' && pathname.match(/^\/shifts\/\d+\/send-email$/)) {
    return ok({ sent: true, message: 'Ringkasan closing siap dikirim.' })
  }

  // ---------------- MEMBERS & VOUCHERS ----------------
  if (verb === 'GET' && pathname === '/members/vouchers/active') {
    return ok(qAll('SELECT * FROM vouchers WHERE is_active = 1 ORDER BY id DESC'))
  }
  const vLookup = pathname.match(/^\/members\/vouchers\/lookup\/(.+)$/)
  if (verb === 'GET' && vLookup) {
    const code = decodeURIComponent(vLookup[1]).trim().toUpperCase()
    const v = qOne('SELECT * FROM vouchers WHERE UPPER(code) = ? LIMIT 1', [code])
    if (!v) return fail(404, `Kode voucher "${code}" tidak ditemukan.`)
    if (!v.is_active) return fail(400, `Voucher "${v.code}" tidak aktif.`)
    return ok(v)
  }
  const mLookup = pathname.match(/^\/members\/lookup\/(.+)$/)
  if (verb === 'GET' && mLookup) {
    const q = `%${decodeURIComponent(mLookup[1]).trim()}%`
    const m = qOne(`
      SELECT m.*, mc.card_uid, 20 AS playground_discount_pct, 10 AS cafe_discount_pct, 20 AS discount_pct, 'MEMBER SWIPE' AS tier
      FROM members m LEFT JOIN member_cards mc ON mc.member_id = m.id AND mc.status = 'active'
      WHERE m.status = 'active' AND (m.phone LIKE ? OR mc.card_uid LIKE ? OR UPPER(m.name) LIKE UPPER(?) OR UPPER(m.member_code) LIKE UPPER(?))
      LIMIT 1
    `, [q, q, q, q])
    if (!m) return fail(404, 'Member tidak ditemukan.')
    const children = qAll('SELECT * FROM member_children WHERE member_id = ?', [m.id])
    return ok({ ...m, children })
  }
  if (verb === 'GET' && pathname === '/admin/members-promo') {
    const members = qAll(`
      SELECT m.*, mc.card_uid, mp.name AS plan_name
      FROM members m
      LEFT JOIN member_cards mc ON mc.member_id = m.id AND mc.status = 'active'
      LEFT JOIN membership_plans mp ON mp.id = m.plan_id
      ORDER BY m.id DESC
    `).map(m => ({ ...m, children: qAll('SELECT * FROM member_children WHERE member_id = ?', [m.id]) }))
    const cards = qAll('SELECT mc.*, m.name AS member_name, m.phone AS member_phone, m.balance FROM member_cards mc JOIN members m ON m.id = mc.member_id ORDER BY mc.id DESC')
    const plans = qAll('SELECT * FROM membership_plans ORDER BY id')
    const vouchers = qAll('SELECT * FROM vouchers ORDER BY id DESC')
    return ok({ members, cards, plans, vouchers })
  }
  if (verb === 'POST' && pathname === '/admin/members') {
    const code = `MBR-${String(Date.now()).slice(-4)}`
    const exp = localDate(new Date(Date.now() + 90 * 86400000))
    qRun('INSERT INTO members (member_code, name, phone, email, balance, plan_id, expires_on, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [
      code, payload.name, payload.phone, payload.email || '', Number(payload.balance || 0), Number(payload.plan_id || 1), exp, ts
    ])
    const mid = qLastId()
    if (payload.card_uid) qRun('INSERT INTO member_cards (member_id, card_uid, issued_at) VALUES (?, ?, ?)', [mid, payload.card_uid, ts])
    return ok({ id: mid, member_code: code })
  }
  const topupMatch = pathname.match(/^\/admin\/members\/(\d+)\/topup$/)
  if (verb === 'POST' && topupMatch) {
    const mid = Number(topupMatch[1])
    const amt = Number(payload.amount || 0)
    if (amt <= 0) return fail(400, 'Nominal top-up harus lebih dari 0.')
    qRun('UPDATE members SET balance = balance + ? WHERE id = ?', [amt, mid])
    logAudit(me.name, 'TOPUP', 'members', `Top-up wallet member #${mid} Rp ${amt.toLocaleString('id-ID')}`)
    return ok(qOne('SELECT * FROM members WHERE id = ?', [mid]))
  }
  const childMatch = pathname.match(/^\/admin\/members\/(\d+)\/children$/)
  if (verb === 'POST' && childMatch) {
    qRun('INSERT INTO member_children (member_id, name, birth_date, gender) VALUES (?, ?, ?, ?)', [Number(childMatch[1]), payload.name, payload.birth_date || null, payload.gender || 'L'])
    return ok({ id: qLastId() })
  }
  if (verb === 'GET' && pathname === '/admin/member-cards') {
    return ok(qAll('SELECT mc.*, m.name AS member_name, m.balance FROM member_cards mc JOIN members m ON m.id = mc.member_id ORDER BY mc.id DESC'))
  }
  if (verb === 'POST' && pathname === '/admin/member-cards') {
    qRun('INSERT INTO member_cards (member_id, card_uid, issued_at) VALUES (?, ?, ?)', [Number(payload.member_id), payload.card_uid, ts])
    return ok({ id: qLastId() })
  }
  if (verb === 'GET' && pathname === '/admin/membership-plans') return ok(qAll('SELECT * FROM membership_plans ORDER BY id'))
  if (verb === 'POST' && pathname === '/admin/membership-plans') {
    qRun('INSERT INTO membership_plans (code, name, duration_days, price, playground_discount_pct, cafe_discount_pct) VALUES (?, ?, ?, ?, ?, ?)', [
      payload.code || `PLN-${Date.now().toString().slice(-3)}`, payload.name, Number(payload.duration_days || 90), Number(payload.price || 0), Number(payload.playground_discount_pct || 20), Number(payload.cafe_discount_pct || 10)
    ])
    return ok({ id: qLastId() })
  }
  if (verb === 'POST' && pathname === '/admin/vouchers') {
    qRun('INSERT INTO vouchers (code, name, discount_type, discount_value, min_purchase, max_discount, usage_limit) VALUES (?, ?, ?, ?, ?, ?, ?)', [
      String(payload.code || '').toUpperCase(), payload.name, payload.discount_type || 'percent', Number(payload.discount_value || 0), Number(payload.min_purchase || 0), payload.max_discount || null, Number(payload.usage_limit || 100)
    ])
    return ok({ id: qLastId() })
  }

  // ---------------- TRANSACTIONS ----------------
  if (verb === 'GET' && pathname === '/transactions') {
    const rows = qAll(`
      SELECT o.*, o.order_no AS invoice_number, o.order_no AS order_number, o.total AS total_amount,
        (COALESCE(o.member_discount, 0) + COALESCE(o.voucher_discount, 0)) AS discount_amount,
        v.code AS voucher_code, p.method AS payment_method, p.paid_at,
        u.name AS cashier_name, m.name AS member_name,
        (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS total_items,
        (SELECT GROUP_CONCAT(product_name, ', ') FROM order_items oi WHERE oi.order_id = o.id) AS items_summary
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      LEFT JOIN users u ON o.cashier_id = u.id
      LEFT JOIN members m ON o.member_id = m.id
      LEFT JOIN vouchers v ON o.voucher_id = v.id
      ORDER BY o.id DESC LIMIT 100
    `)
    return ok(rows)
  }
  if (verb === 'GET' && pathname === '/transactions/bookings') {
    const q = String(params.get('q') || '').trim().toLowerCase()
    const rows = qAll(`
      SELECT b.*, b.booking_no AS booking_code, b.contact_name AS customer_name, b.contact_phone AS customer_phone,
        b.event_date AS booking_date, b.pax_count AS guest_count, p.name AS package_name, p.base_price AS package_price
      FROM bookings b LEFT JOIN products p ON b.package_product_id = p.id
      WHERE b.status IN ('confirmed', 'pending') AND b.order_id IS NULL
      ORDER BY b.event_date ASC
    `).filter(b => !q || String(b.booking_code).toLowerCase().includes(q) || String(b.customer_name).toLowerCase().includes(q))
    return ok(rows)
  }
  if (verb === 'POST' && pathname === '/transactions') {
    const shift = qOne("SELECT * FROM shifts WHERE status = 'open' ORDER BY id DESC LIMIT 1")
    const items = Array.isArray(payload.items) ? payload.items : []
    if (!items.length) return fail(400, 'Keranjang belanja kosong.')

    let subtotal = 0
    const resolvedItems = []
    for (const it of items) {
      const p = qOne('SELECT p.*, bu.code AS cat FROM products p JOIN business_units bu ON bu.id = p.business_unit_id WHERE p.id = ?', [Number(it.product_id || it.id)])
      if (!p) continue
      const qty = Math.max(1, Number(it.qty || it.quantity || 1))
      const lineTotal = Number(p.base_price) * qty
      subtotal += lineTotal
      resolvedItems.push({ p, qty, lineTotal, visitor_name: it.visitor_name || payload.visitor_name || 'Pengunjung' })
    }
    const member = payload.member_id ? qOne('SELECT * FROM members WHERE id = ?', [Number(payload.member_id)]) : null
    const memberDiscount = member ? Math.round(resolvedItems.reduce((s, x) => s + (x.p.cat === 'PLAYGROUND' ? x.lineTotal * 0.2 : x.p.cat === 'CAFE' ? x.lineTotal * 0.1 : 0), 0)) : 0
    let voucherDiscount = 0
    let voucherId = null
    if (payload.voucher_code || payload.voucher_id) {
      const v = payload.voucher_id
        ? qOne('SELECT * FROM vouchers WHERE id = ?', [Number(payload.voucher_id)])
        : qOne('SELECT * FROM vouchers WHERE UPPER(code) = UPPER(?)', [String(payload.voucher_code)])
      if (v && v.is_active) {
        voucherId = v.id
        const afterMem = Math.max(0, subtotal - memberDiscount)
        voucherDiscount = v.discount_type === 'percent' ? Math.round(afterMem * (Number(v.discount_value) / 100)) : Number(v.discount_value)
        if (v.max_discount) voucherDiscount = Math.min(voucherDiscount, Number(v.max_discount))
        qRun('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [v.id])
      }
    }
    const total = Math.max(0, subtotal - memberDiscount - voucherDiscount)
    const payMethod = String(payload.payment_method || 'CASH').toLowerCase().replace('debit', 'card_edc')
    if (payMethod === 'member_balance') {
      if (!member) return fail(400, 'Pilih member untuk pembayaran saldo RFID.')
      if (Number(member.balance) < total) return fail(400, 'Saldo wallet member tidak mencukupi.')
      qRun('UPDATE members SET balance = balance - ? WHERE id = ?', [total, member.id])
    }

    const orderSeq = Number(qOne('SELECT COUNT(*) AS c FROM orders')?.c || 0) + 1
    const orderNo = `INV-PT-${String(orderSeq).padStart(4, '0')}`
    qRun('INSERT INTO orders (order_no, outlet_id, shift_id, cashier_id, member_id, voucher_id, subtotal, member_discount, voucher_discount, total, status, notes, created_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
      orderNo, shift?.id || null, me.id, member?.id || null, voucherId, subtotal, memberDiscount, voucherDiscount, total, 'paid', payload.notes || '', ts
    ])
    const orderId = qLastId()
    qRun('INSERT INTO payments (order_id, method, amount, status, paid_at) VALUES (?, ?, ?, ?, ?)', [orderId, payMethod, total, 'paid', ts])

    const generatedTickets = []
    for (const ri of resolvedItems) {
      qRun('INSERT INTO order_items (order_id, product_id, product_name, unit_price, qty, line_total) VALUES (?, ?, ?, ?, ?, ?)', [
        orderId, ri.p.id, ri.p.name, ri.p.base_price, ri.qty, ri.lineTotal
      ])
      if (ri.p.cat === 'PLAYGROUND' && ri.p.product_type === 'ticket') {
        for (let k = 0; k < ri.qty; k++) {
          const tCode = `TKT-PT-${String(Date.now()).slice(-4)}${k}${Math.floor(Math.random() * 9)}`
          qRun('INSERT INTO tickets (order_id, product_id, ticket_code, visitor_name, ticket_price, duration_minutes, is_open_play, max_reentry, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
            orderId, ri.p.id, tCode, ri.visitor_name, ri.p.base_price, ri.p.play_minutes, ri.p.is_open_play, ri.p.max_reentry, 'unused', ts
          ])
          generatedTickets.push({ ticket_code: tCode, product_name: ri.p.name, visitor_name: ri.visitor_name, duration_minutes: ri.p.play_minutes, is_open_play: Boolean(ri.p.is_open_play) })
        }
      }
    }
    logAudit(me.name, 'CHECKOUT', 'orders', `Transaksi ${orderNo} sebesar Rp ${total.toLocaleString('id-ID')}`)
    return ok({
      order_id: orderId,
      order_number: orderNo,
      invoice_number: orderNo,
      subtotal,
      member_discount: memberDiscount,
      voucher_discount: voucherDiscount,
      total,
      payment_method: payMethod.toUpperCase(),
      tickets: generatedTickets,
      created_at: ts
    })
  }
  const txDetailMatch = pathname.match(/^\/transactions\/([^/]+)$/)
  if (verb === 'GET' && txDetailMatch) {
    const no = decodeURIComponent(txDetailMatch[1])
    const order = qOne(`
      SELECT o.*, o.order_no AS order_number, p.method AS payment_method, u.name AS cashier_name, m.name AS member_name
      FROM orders o LEFT JOIN payments p ON p.order_id = o.id LEFT JOIN users u ON u.id = o.cashier_id LEFT JOIN members m ON m.id = o.member_id
      WHERE o.order_no = ? OR o.id = ? LIMIT 1
    `, [no, Number(no) || -1])
    if (!order) return fail(404, 'Transaksi tidak ditemukan.')
    const items = qAll('SELECT * FROM order_items WHERE order_id = ?', [order.id])
    const tickets = qAll('SELECT * FROM tickets WHERE order_id = ?', [order.id])
    return ok({ ...order, items, tickets })
  }

  // ---------------- GATE & SIMULATOR ----------------
  if (verb === 'GET' && (pathname === '/gate/active-tickets' || pathname === '/gate/timer-monitor')) {
    const incUnused = params.get('include_unused') === '1'
    const sql = `
      SELECT t.*, p.name AS product_name, o.order_no
      FROM tickets t
      LEFT JOIN products p ON p.id = t.product_id
      LEFT JOIN orders o ON o.id = t.order_id
      WHERE ${incUnused ? "t.status IN ('inside', 'outside', 'unused')" : "t.status IN ('inside', 'outside')"}
      ORDER BY t.id DESC
    `
    return ok(qAll(sql).map(t => enrichTicket(t, pathname === '/gate/timer-monitor')))
  }
  if (verb === 'POST' && pathname === '/gate/verify-access') {
    const code = String(payload.ticket_code || payload.code || '').trim().toUpperCase()
    const direction = String(payload.direction || 'IN').toUpperCase()
    const gateCode = payload.gate_code || (direction === 'OUT' ? 'GATE-OUT-1' : 'GATE-IN-1')
    const t = qOne('SELECT t.*, p.name AS product_name, o.order_no FROM tickets t LEFT JOIN products p ON p.id = t.product_id LEFT JOIN orders o ON o.id = t.order_id WHERE UPPER(t.ticket_code) = ?', [code])
    if (!t) {
      qRun('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [gateCode, code, '-', direction, 'DENY', 'Tiket tidak ditemukan', ts])
      return fail(404, `Tiket "${code}" tidak ditemukan.`, 'TICKET_NOT_FOUND')
    }
    const enriched = enrichTicket(t, true)
    if (direction === 'IN') {
      if (t.status === 'inside') return fail(409, 'Pengunjung masih tercatat di dalam area.', 'ALREADY_INSIDE')
      const start = t.start_time || ts
      const exp = t.expiry_time || (t.duration_minutes ? localTs(new Date(Date.now() + Number(t.duration_minutes) * 60000)) : null)
      qRun("UPDATE tickets SET status = 'inside', start_time = ?, expiry_time = ?, reentry_count = reentry_count + ? WHERE id = ?", [start, exp, t.status === 'outside' ? 1 : 0, t.id])
      qRun('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [gateCode, t.ticket_code, t.visitor_name, 'IN', 'ALLOW', 'Akses masuk dibuka (10 detik)', ts])
      return ok({ decision: 'ALLOW', gate_open_ms: 10000, direction: 'IN', ticket: enrichTicket(qOne('SELECT t.*, p.name AS product_name FROM tickets t LEFT JOIN products p ON p.id = t.product_id WHERE t.id = ?', [t.id]), true), message: `Silakan masuk, ${t.visitor_name}!` })
    }
    if (enriched.overtime_due) {
      qRun('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [gateCode, t.ticket_code, t.visitor_name, 'OUT', 'DENY', `Overtime ${enriched.calculated_overtime_minutes} mnt (Rp ${enriched.overtime_fee.toLocaleString('id-ID')})`, ts])
      return fail(402, `Overtime ${enriched.calculated_overtime_minutes} menit. Lunasi Rp ${enriched.overtime_fee.toLocaleString('id-ID')} terlebih dahulu.`, 'OVERTIME_DUE')
    }
    qRun("UPDATE tickets SET status = 'finished' WHERE id = ?", [t.id])
    qRun('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [gateCode, t.ticket_code, t.visitor_name, 'OUT', 'ALLOW', 'Akses keluar selesai', ts])
    return ok({ decision: 'ALLOW', gate_open_ms: 10000, direction: 'OUT', message: `Terima kasih telah bermain, ${t.visitor_name}!` })
  }
  if (verb === 'POST' && pathname === '/gate/pay-overtime') {
    const code = String(payload.ticket_code || '').trim().toUpperCase()
    const t = qOne('SELECT * FROM tickets WHERE UPPER(ticket_code) = ?', [code])
    if (!t) return fail(404, 'Tiket tidak ditemukan.')
    qRun("UPDATE tickets SET overtime_minutes = 60, overtime_fee = 0, expiry_time = ? WHERE id = ?", [localTs(new Date(Date.now() + 15 * 60000)), t.id])
    logAudit(me.name, 'OVERTIME_PAID', 'tickets', `Pelunasan overtime tiket ${t.ticket_code}`)
    return ok({ paid: true, message: `Overtime tiket ${t.ticket_code} telah dilunasi.` })
  }
  if (verb === 'GET' && pathname === '/simulator/logs') return ok(qAll('SELECT * FROM gate_logs ORDER BY id DESC LIMIT 40'))
  if (verb === 'GET' && pathname === '/simulator/outbox') return ok([])
  if (verb === 'POST' && pathname === '/simulator/fast-forward-time') {
    const mins = Number(payload.minutes || 60)
    const code = payload.ticket_code
    if (code) {
      const t = qOne('SELECT * FROM tickets WHERE UPPER(ticket_code) = UPPER(?)', [code])
      if (t && t.expiry_time) {
        const nextExp = localTs(new Date(new Date(String(t.expiry_time).replace(' ', 'T')).getTime() - mins * 60000))
        qRun('UPDATE tickets SET expiry_time = ? WHERE id = ?', [nextExp, t.id])
      }
    }
    return ok({ fast_forwarded: mins, message: `Waktu dipercepat ${mins} menit.` })
  }

  // ---------------- WAIVERS / BOOKINGS / REPORTS / SYSTEM ----------------
  if (verb === 'GET' && (pathname === '/waivers' || pathname === '/waivers/search')) {
    const q = String(params.get('q') || '').trim().toLowerCase()
    const rows = qAll('SELECT * FROM waivers ORDER BY id DESC')
      .map(w => ({ ...w, children: JSON.parse(w.children_json || '[]') }))
      .filter(w => !q || String(w.parent_name).toLowerCase().includes(q) || String(w.parent_phone).toLowerCase().includes(q) || String(w.waiver_code).toLowerCase().includes(q))
    return ok(rows)
  }
  if (verb === 'GET' && pathname === '/admin/bookings') {
    return ok(qAll('SELECT b.*, p.name AS package_name FROM bookings b LEFT JOIN products p ON b.package_product_id = p.id ORDER BY b.id DESC'))
  }
  if (verb === 'GET' && pathname === '/admin/item-sales') {
    return ok(qAll('SELECT oi.product_name, SUM(oi.qty) AS qty_sold, SUM(oi.line_total) AS revenue FROM order_items oi GROUP BY oi.product_id ORDER BY revenue DESC'))
  }
  if (verb === 'GET' && pathname === '/admin/system-data') {
    const section = params.get('section') || 'outlets'
    if (section === 'gates') return ok(qAll('SELECT * FROM gate_devices ORDER BY id'))
    if (section === 'access-logs') return ok(qAll('SELECT * FROM gate_logs ORDER BY id DESC LIMIT 100'))
    if (section === 'audit-logs') return ok(qAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100'))
    return ok(qAll('SELECT * FROM outlets ORDER BY id'))
  }
  if (verb === 'GET' && pathname === '/admin/users') {
    return ok(qAll('SELECT u.id, u.name, u.email, u.is_active, u.last_login_at, u.role_id, u.outlet_id, r.name AS role_name, o.name AS outlet_name FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN outlets o ON o.id = u.outlet_id ORDER BY u.id'))
  }
  if (verb === 'GET' && pathname === '/admin/roles') {
    return ok(qAll('SELECT r.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id) AS user_count FROM roles r ORDER BY r.id'))
  }
  if (verb === 'GET' && pathname === '/admin/roles-matrix') {
    const roles = qAll('SELECT * FROM roles ORDER BY id')
    const menus = qAll('SELECT * FROM menus ORDER BY sort_order, id')
    const permissions = qAll('SELECT * FROM role_menu_permissions')
    return ok({ roles, menus, permissions })
  }
  if (verb === 'GET' && pathname === '/admin/menus') return ok(qAll('SELECT * FROM menus ORDER BY sort_order, id'))
  if (verb === 'GET' && pathname === '/admin/backups') return ok({ backups: [], config: { enabled: false } })
  if (verb === 'GET' && pathname === '/reports/daily-stats') {
    const orders = qAll("SELECT * FROM orders WHERE status = 'paid'")
    return ok({
      total_revenue: orders.reduce((s, o) => s + Number(o.total || 0), 0),
      total_orders: orders.length,
      date: today
    })
  }
  if (verb === 'GET' && (pathname === '/reports/email-config' || pathname === '/reports/smtp-config')) {
    return ok({ enabled: false, host: '', target_email: '' })
  }

  return ok([])
}
