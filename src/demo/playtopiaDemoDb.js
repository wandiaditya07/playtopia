// Real In-Browser SQLite Engine (sql.js WebAssembly) used ONLY when VITE_DEMO_MODE=true.

const DB_KEY = 'playtopia_sqlite_v1'
const SQL_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3'

let sqlDb = null
let initPromise = null

export const ROUTE_MAP = {
  dashboard: '/app/dashboard',
  pos_cashier: '/app/pos',
  orders: '/app/orders',
  payments: '/app/payments',
  shifts: '/app/closing',
  access_scan: '/app/simulator',
  access_logs: '/app/access/logs',
  tickets: '/app/visitors',
  gates: '/app/gates',
  members: '/app/members',
  member_cards: '/app/member-cards',
  membership_plans: '/app/membership-plans',
  vouchers: '/app/vouchers',
  bookings: '/app/bookings',
  registrations: '/app/registrations',
  products: '/app/products',
  business_units: '/app/business-units',
  sales_report: '/app/reports/sales',
  item_report: '/app/reports/items',
  closing: '/app/reports/closing',
  report_schedules: '/app/reports/schedules',
  backups: '/app/reports/backups',
  outlets: '/app/system/outlets',
  users: '/app/system/users',
  roles: '/app/system/roles',
  menus: '/app/system/menus',
  audit_logs: '/app/system/audit-logs',
  settings: '/app/system/settings'
}

export async function hashPassword(plain) {
  const salted = `playtopia::v1::${plain}`
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted))
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
  }
  let h = 2166136261
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

function u8ToBase64(u8) {
  let bin = ''
  const chunk = 0x8000
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, Array.from(u8.subarray(i, i + chunk)))
  }
  return btoa(bin)
}

function base64ToU8(b64) {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function loadSqlJsScript() {
  if (typeof window.initSqlJs === 'function') return Promise.resolve(window.initSqlJs)
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${SQL_CDN}/sql-wasm.js"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(window.initSqlJs))
      existing.addEventListener('error', () => reject(new Error('Gagal memuat sql-wasm.js')))
      return
    }
    const script = document.createElement('script')
    script.src = `${SQL_CDN}/sql-wasm.js`
    script.async = true
    script.onload = () => resolve(window.initSqlJs)
    script.onerror = () => reject(new Error('Gagal memuat engine database lokal.'))
    document.head.appendChild(script)
  })
}

export function localTs(dateObj = new Date()) {
  const p = n => String(n).padStart(2, '0')
  return `${dateObj.getFullYear()}-${p(dateObj.getMonth() + 1)}-${p(dateObj.getDate())} ${p(dateObj.getHours())}:${p(dateObj.getMinutes())}:${p(dateObj.getSeconds())}`
}

export function localDate(dateObj = new Date()) {
  return localTs(dateObj).slice(0, 10)
}

export function persistDb() {
  if (!sqlDb || typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(DB_KEY, u8ToBase64(sqlDb.export()))
  } catch (e) {
    console.warn('[PlaytopiaDB] Gagal menyimpan SQLite:', e)
  }
}

export function qAll(sql, params = []) {
  const stmt = sqlDb.prepare(sql)
  const rows = []
  try {
    stmt.bind(params)
    while (stmt.step()) rows.push(stmt.getAsObject())
  } finally {
    stmt.free()
  }
  return rows
}

export function qOne(sql, params = []) {
  const rows = qAll(sql, params)
  return rows.length ? rows[0] : null
}

export function qRun(sql, params = []) {
  sqlDb.run(sql, params)
  persistDb()
}

export function qLastId() {
  return Number(qOne('SELECT last_insert_rowid() AS id')?.id || 0)
}

function createSchema() {
  sqlDb.run(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      description TEXT DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS outlets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      address TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      timezone TEXT DEFAULT 'Asia/Jakarta',
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS business_units (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS menus (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      parent_id INTEGER,
      code TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      icon TEXT DEFAULT 'circle',
      route TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      is_group INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS role_menu_permissions (
      role_id INTEGER NOT NULL,
      menu_id INTEGER NOT NULL,
      can_read INTEGER DEFAULT 0,
      can_create INTEGER DEFAULT 0,
      can_update INTEGER DEFAULT 0,
      can_delete INTEGER DEFAULT 0,
      PRIMARY KEY (role_id, menu_id)
    );
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_id INTEGER NOT NULL,
      outlet_id INTEGER DEFAULT 1,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_unit_id INTEGER NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      product_type TEXT DEFAULT 'ticket',
      base_price INTEGER NOT NULL DEFAULT 0,
      play_minutes INTEGER,
      covers_children INTEGER DEFAULT 1,
      is_open_play INTEGER DEFAULT 0,
      max_reentry INTEGER DEFAULT 2,
      tolerance_minutes INTEGER DEFAULT 10,
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS membership_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      duration_days INTEGER DEFAULT 90,
      price INTEGER NOT NULL DEFAULT 0,
      playground_discount_pct INTEGER DEFAULT 20,
      cafe_discount_pct INTEGER DEFAULT 10,
      is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT DEFAULT '',
      balance INTEGER DEFAULT 0,
      points INTEGER DEFAULT 0,
      plan_id INTEGER DEFAULT 1,
      expires_on TEXT,
      status TEXT DEFAULT 'active',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS member_children (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      birth_date TEXT,
      gender TEXT DEFAULT 'L'
    );
    CREATE TABLE IF NOT EXISTS member_cards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      member_id INTEGER NOT NULL,
      card_uid TEXT NOT NULL UNIQUE,
      status TEXT DEFAULT 'active',
      issued_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS vouchers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      discount_type TEXT DEFAULT 'percent',
      discount_value INTEGER NOT NULL DEFAULT 0,
      min_purchase INTEGER DEFAULT 0,
      max_discount INTEGER,
      valid_from TEXT,
      valid_until TEXT,
      usage_limit INTEGER DEFAULT 100,
      used_count INTEGER DEFAULT 0,
      stackable_with_member INTEGER DEFAULT 1,
      is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS shifts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_id INTEGER DEFAULT 1,
      user_id INTEGER NOT NULL,
      opening_cash INTEGER DEFAULT 0,
      closing_cash INTEGER,
      expected_cash INTEGER,
      cash_difference INTEGER,
      status TEXT DEFAULT 'open',
      notes TEXT DEFAULT '',
      opened_at TEXT NOT NULL,
      closed_at TEXT
    );
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_no TEXT NOT NULL UNIQUE,
      outlet_id INTEGER DEFAULT 1,
      shift_id INTEGER,
      cashier_id INTEGER,
      member_id INTEGER,
      voucher_id INTEGER,
      subtotal INTEGER DEFAULT 0,
      member_discount INTEGER DEFAULT 0,
      voucher_discount INTEGER DEFAULT 0,
      total INTEGER DEFAULT 0,
      status TEXT DEFAULT 'paid',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      product_name TEXT NOT NULL,
      unit_price INTEGER NOT NULL,
      qty INTEGER NOT NULL,
      line_total INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      method TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT DEFAULT 'paid',
      approval_code TEXT,
      card_last4 TEXT,
      midtrans_order_id TEXT,
      paid_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      ticket_code TEXT NOT NULL UNIQUE,
      visitor_name TEXT DEFAULT 'Pengunjung',
      ticket_price INTEGER DEFAULT 0,
      duration_minutes INTEGER,
      is_open_play INTEGER DEFAULT 0,
      max_reentry INTEGER DEFAULT 2,
      reentry_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'unused',
      start_time TEXT,
      expiry_time TEXT,
      overtime_minutes INTEGER DEFAULT 0,
      overtime_fee INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gate_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      outlet_id INTEGER DEFAULT 1,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      direction TEXT DEFAULT 'BOTH',
      api_key TEXT NOT NULL,
      is_active INTEGER DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS gate_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gate_code TEXT,
      ticket_code TEXT,
      visitor_name TEXT,
      direction TEXT,
      decision TEXT,
      reason TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_no TEXT NOT NULL UNIQUE,
      contact_name TEXT NOT NULL,
      contact_phone TEXT NOT NULL,
      event_date TEXT NOT NULL,
      pax_count INTEGER DEFAULT 10,
      package_product_id INTEGER,
      deposit_amount INTEGER DEFAULT 0,
      status TEXT DEFAULT 'confirmed',
      order_id INTEGER,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS waivers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      waiver_code TEXT NOT NULL UNIQUE,
      parent_name TEXT NOT NULL,
      parent_phone TEXT NOT NULL,
      parent_email TEXT DEFAULT '',
      children_json TEXT NOT NULL,
      agreed_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_name TEXT,
      action TEXT,
      entity TEXT,
      summary TEXT,
      created_at TEXT NOT NULL
    );
  `)
}

async function seedDb() {
  const adminHash = await hashPassword('admin123')
  const kasirHash = await hashPassword('kasir123')
  const ownerHash = await hashPassword('owner123')
  const now = new Date()
  const ts = localTs(now)
  const today = localDate(now)

  const settingsPairs = [
    ['enable_time_simulator', '1', 'Aktifkan simulasi percepat waktu gate'],
    ['overtime_grace_minutes', '10', 'Toleransi keterlambatan keluar (menit)'],
    ['tax_pct', '0', 'PPN / PB1 (%)'],
    ['receipt_footer', 'Terima kasih telah bermain di Playtopia!', 'Footer struk kasir'],
    ['outlet_name', 'Playtopia Grand Indonesia', 'Nama outlet aktif'],
  ]
  settingsPairs.forEach(s => sqlDb.run('INSERT INTO settings (key, value, description) VALUES (?, ?, ?)', s))

  sqlDb.run('INSERT INTO outlets (id, code, name, address, phone) VALUES (1, ?, ?, ?, ?)', [
    'PT-GI', 'Playtopia Grand Indonesia', 'Jl. M.H. Thamrin No.1, Jakarta Pusat', '021-23580001'
  ])

  sqlDb.run('INSERT INTO business_units (id, code, name) VALUES (1, ?, ?)', ['PLAYGROUND', 'Playground'])
  sqlDb.run('INSERT INTO business_units (id, code, name) VALUES (2, ?, ?)', ['CAFE', 'Cafe & Resto'])
  sqlDb.run('INSERT INTO business_units (id, code, name) VALUES (3, ?, ?)', ['RETAIL', 'Merchandise & Socks'])

  sqlDb.run('INSERT INTO roles (id, name, description) VALUES (1, ?, ?)', ['Owner', 'Pemilik — akses dashboard dan laporan'])
  sqlDb.run('INSERT INTO roles (id, name, description) VALUES (2, ?, ?)', ['Admin', 'Administrator sistem penuh & RBAC'])
  sqlDb.run('INSERT INTO roles (id, name, description) VALUES (3, ?, ?)', ['Kasir', 'Operasional kasir POS, shift, visitor & gate'])

  const menuDefs = [
    [1, null, 'dashboard', 'Dashboard', 'home', '/dashboard', 1, 0],
    [10, null, 'grp_pos', 'Point of Sale', 'shopping-cart', '', 2, 1],
    [11, 10, 'pos_cashier', 'Kasir POS', 'credit-card', '/pos', 1, 0],
    [12, 10, 'orders', 'Daftar Order', 'file-text', '/orders', 2, 0],
    [13, 10, 'payments', 'Pembayaran', 'dollar-sign', '/payments', 3, 0],
    [14, 10, 'shifts', 'Shift & Closing', 'clock', '/closing', 4, 0],
    [20, null, 'grp_gate', 'Access Control', 'shield', '', 3, 1],
    [21, 20, 'access_scan', 'Simulator Gate', 'cpu', '/simulator', 1, 0],
    [22, 20, 'tickets', 'Pengunjung Aktif', 'users', '/visitors', 2, 0],
    [23, 20, 'access_logs', 'Log Gate Scan', 'activity', '/access/logs', 3, 0],
    [24, 20, 'gates', 'Perangkat Gate', 'hard-drive', '/gates', 4, 0],
    [30, null, 'grp_members', 'Members & Promo', 'award', '', 4, 1],
    [31, 30, 'members', 'Direktori Member', 'user-check', '/members', 1, 0],
    [32, 30, 'member_cards', 'Kartu RFID', 'credit-card', '/member-cards', 2, 0],
    [33, 30, 'membership_plans', 'Paket Member', 'star', '/membership-plans', 3, 0],
    [34, 30, 'vouchers', 'Voucher & Promo', 'tag', '/vouchers', 4, 0],
    [40, null, 'grp_booking', 'Booking & Online', 'calendar', '', 5, 1],
    [41, 40, 'bookings', 'Booking Rombongan', 'calendar', '/bookings', 1, 0],
    [42, 40, 'registrations', 'Waiver Online', 'clipboard', '/registrations', 2, 0],
    [50, null, 'grp_catalog', 'Katalog', 'package', '', 6, 1],
    [51, 50, 'products', 'Produk & Tiket', 'box', '/products', 1, 0],
    [52, 50, 'business_units', 'Unit Bisnis', 'layers', '/business-units', 2, 0],
    [60, null, 'grp_reports', 'Laporan', 'bar-chart-2', '', 7, 1],
    [61, 60, 'sales_report', 'Penjualan', 'trending-up', '/reports/sales', 1, 0],
    [62, 60, 'item_report', 'Item Terjual', 'pie-chart', '/reports/items', 2, 0],
    [63, 60, 'closing', 'Rekap Closing', 'file-check', '/reports/closing', 3, 0],
    [64, 60, 'backups', 'Backup Data', 'database', '/reports/backups', 4, 0],
    [70, null, 'grp_system', 'System Admin', 'settings', '', 8, 1],
    [71, 70, 'outlets', 'Outlet', 'map-pin', '/system/outlets', 1, 0],
    [72, 70, 'users', 'Pengguna', 'users', '/system/users', 2, 0],
    [73, 70, 'roles', 'Role & RBAC', 'lock', '/system/roles', 3, 0],
    [74, 70, 'audit_logs', 'Audit Logs', 'list', '/system/audit-logs', 4, 0],
    [75, 70, 'settings', 'Pengaturan', 'sliders', '/system/settings', 5, 0],
  ]
  menuDefs.forEach(m => sqlDb.run('INSERT INTO menus (id, parent_id, code, label, icon, route, sort_order, is_group) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', m))

  // Permissions: Admin (2) gets ALL, Owner (1) gets dashboard/reports/orders/members/catalog read, Kasir (3) gets POS/gate/shift/members
  const kasirCodes = new Set(['dashboard', 'pos_cashier', 'orders', 'shifts', 'access_scan', 'tickets', 'access_logs', 'members', 'member_cards', 'bookings', 'registrations'])
  const ownerCodes = new Set(['dashboard', 'orders', 'payments', 'sales_report', 'item_report', 'closing', 'members', 'products', 'business_units', 'audit_logs'])
  for (const m of menuDefs) {
    const id = m[0], code = m[2], isGroup = m[7]
    sqlDb.run('INSERT INTO role_menu_permissions VALUES (2, ?, 1, 1, 1, 1)', [id])
    if (isGroup || ownerCodes.has(code)) {
      sqlDb.run('INSERT INTO role_menu_permissions VALUES (1, ?, 1, 0, 0, 0)', [id])
    }
    if (isGroup || kasirCodes.has(code)) {
      sqlDb.run('INSERT INTO role_menu_permissions VALUES (3, ?, 1, 1, 1, 0)', [id])
    }
  }

  sqlDb.run('INSERT INTO users (id, role_id, outlet_id, name, email, password_hash) VALUES (1, 2, 1, ?, ?, ?)', ['Admin Playtopia', 'admin@playtopia.id', adminHash])
  sqlDb.run('INSERT INTO users (id, role_id, outlet_id, name, email, password_hash) VALUES (2, 3, 1, ?, ?, ?)', ['Rina Kasir', 'kasir@playtopia.id', kasirHash])
  sqlDb.run('INSERT INTO users (id, role_id, outlet_id, name, email, password_hash) VALUES (3, 1, 1, ?, ?, ?)', ['Budi Owner', 'owner@playtopia.id', ownerHash])

  const products = [
    [1, 1, 'PG-1H', 'Tiket Bermain 1 Jam', 'ticket', 90000, 60, 1, 0, 1, 10],
    [2, 1, 'PG-2H', 'Tiket Bermain 2 Jam', 'ticket', 140000, 120, 1, 0, 2, 10],
    [3, 1, 'PG-DAY', 'Tiket Open Play (Seharian)', 'ticket', 180000, null, 1, 1, 4, 0],
    [4, 1, 'PG-COMP', 'Tiket Pendamping Tambahan', 'ticket', 50000, null, 0, 1, 4, 0],
    [5, 1, 'PG-BDAY', 'Paket Ulang Tahun (10 Anak)', 'package', 2500000, 180, 10, 0, 3, 15],
    [6, 2, 'CF-FRY', 'French Fries Crispy', 'food', 35000, null, 0, 0, 0, 0],
    [7, 2, 'CF-NUG', 'Chicken Nugget Basket', 'food', 42000, null, 0, 0, 0, 0],
    [8, 2, 'CF-CHOC', 'Iced Chocolate Latte', 'beverage', 38000, null, 0, 0, 0, 0],
    [9, 2, 'CF-WTR', 'Mineral Water 600ml', 'beverage', 12000, null, 0, 0, 0, 0],
    [10, 3, 'RT-SCK', 'Kaos Kaki Anti Slip Playtopia', 'retail', 20000, null, 0, 0, 0, 0],
  ]
  products.forEach(p => sqlDb.run(
    'INSERT INTO products (id, business_unit_id, sku, name, product_type, base_price, play_minutes, covers_children, is_open_play, max_reentry, tolerance_minutes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    p
  ))

  sqlDb.run('INSERT INTO membership_plans (id, code, name, duration_days, price, playground_discount_pct, cafe_discount_pct) VALUES (1, ?, ?, 90, 250000, 20, 10)', ['GOLD-3M', 'Playtopia Gold 3 Bulan'])
  sqlDb.run('INSERT INTO membership_plans (id, code, name, duration_days, price, playground_discount_pct, cafe_discount_pct) VALUES (2, ?, ?, 365, 850000, 25, 15)', ['PLAT-1Y', 'Playtopia Platinum 1 Tahun'])

  const expDate = new Date(now.getTime() + 75 * 86400000)
  const expStr = localDate(expDate)
  sqlDb.run('INSERT INTO members (id, member_code, name, phone, email, balance, points, plan_id, expires_on, created_at) VALUES (1, ?, ?, ?, ?, 450000, 240, 1, ?, ?)', ['MBR-001', 'Siti Rahma', '081234567890', 'siti@email.com', expStr, ts])
  sqlDb.run('INSERT INTO members (id, member_code, name, phone, email, balance, points, plan_id, expires_on, created_at) VALUES (2, ?, ?, ?, ?, 280000, 120, 1, ?, ?)', ['MBR-002', 'Andi Wijaya', '081298765432', 'andi@email.com', expStr, ts])
  sqlDb.run('INSERT INTO members (id, member_code, name, phone, email, balance, points, plan_id, expires_on, created_at) VALUES (3, ?, ?, ?, ?, 600000, 410, 2, ?, ?)', ['MBR-003', 'Maya Putri', '081355551234', 'maya@email.com', expStr, ts])

  sqlDb.run('INSERT INTO member_children (member_id, name, birth_date, gender) VALUES (1, ?, ?, ?)', ['Arka Pratama', '2020-04-12', 'L'])
  sqlDb.run('INSERT INTO member_children (member_id, name, birth_date, gender) VALUES (2, ?, ?, ?)', ['Nadia Wijaya', '2019-09-25', 'P'])
  sqlDb.run('INSERT INTO member_children (member_id, name, birth_date, gender) VALUES (3, ?, ?, ?)', ['Kenzo Malik', '2021-01-08', 'L'])

  sqlDb.run('INSERT INTO member_cards (member_id, card_uid, issued_at) VALUES (1, ?, ?)', ['RFID-A1B2C3', ts])
  sqlDb.run('INSERT INTO member_cards (member_id, card_uid, issued_at) VALUES (2, ?, ?)', ['RFID-D4E5F6', ts])
  sqlDb.run('INSERT INTO member_cards (member_id, card_uid, issued_at) VALUES (3, ?, ?)', ['RFID-778899', ts])

  const nextMonth = localDate(new Date(now.getTime() + 45 * 86400000))
  sqlDb.run('INSERT INTO vouchers (code, name, discount_type, discount_value, min_purchase, max_discount, valid_from, valid_until, usage_limit, used_count) VALUES (?, ?, ?, 20, 100000, 50000, ?, ?, 200, 14)', ['PLAY20', 'Diskon Bermain 20%', 'percent', today, nextMonth])
  sqlDb.run('INSERT INTO vouchers (code, name, discount_type, discount_value, min_purchase, max_discount, valid_from, valid_until, usage_limit, used_count) VALUES (?, ?, ?, 25000, 150000, 25000, ?, ?, 100, 8)', ['HEMAT25K', 'Potongan Rp 25.000', 'fixed', today, nextMonth])
  sqlDb.run('INSERT INTO vouchers (code, name, discount_type, discount_value, min_purchase, max_discount, valid_from, valid_until, usage_limit, used_count) VALUES (?, ?, ?, 10, 50000, 20000, ?, ?, 150, 5)', ['CAFE10', 'Promo Cafe 10%', 'percent', today, nextMonth])

  // Active shift ready for POS checkout!
  sqlDb.run('INSERT INTO shifts (id, outlet_id, user_id, opening_cash, status, opened_at) VALUES (1, 1, 1, 500000, ?, ?)', ['open', localTs(new Date(now.getTime() - 3 * 3600000))])

  // Completed sample orders today
  const seedOrders = [
    [1, 'INV-PT-0001', 1, 1, 1, 200000, 32000, 0, 168000, 'qris', -110, [[2, 'Tiket Bermain 2 Jam', 140000, 1], [10, 'Kaos Kaki Anti Slip Playtopia', 20000, 1], [8, 'Iced Chocolate Latte', 38000, 1]]],
    [2, 'INV-PT-0002', 1, 2, null, 215000, 0, 0, 215000, 'cash', -85, [[3, 'Tiket Open Play (Seharian)', 180000, 1], [6, 'French Fries Crispy', 35000, 1]]],
    [3, 'INV-PT-0003', 1, 1, 2, 132000, 20000, 0, 112000, 'member_balance', -50, [[1, 'Tiket Bermain 1 Jam', 90000, 1], [7, 'Chicken Nugget Basket', 42000, 1]]],
    [4, 'INV-PT-0004', 1, 2, 3, 270000, 54000, 0, 216000, 'card_edc', -25, [[2, 'Tiket Bermain 2 Jam', 140000, 1], [1, 'Tiket Bermain 1 Jam', 90000, 1], [10, 'Kaos Kaki Anti Slip Playtopia', 20000, 2]]],
  ]
  for (const [id, no, shiftId, cashierId, memId, sub, mDisc, vDisc, tot, method, minAgo, items] of seedOrders) {
    const ots = localTs(new Date(now.getTime() + minAgo * 60000))
    sqlDb.run('INSERT INTO orders (id, order_no, outlet_id, shift_id, cashier_id, member_id, subtotal, member_discount, voucher_discount, total, status, created_at) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [id, no, shiftId, cashierId, memId, sub, mDisc, vDisc, tot, 'paid', ots])
    sqlDb.run('INSERT INTO payments (order_id, method, amount, status, paid_at) VALUES (?, ?, ?, ?, ?)', [id, method, tot, 'paid', ots])
    for (const [pid, pname, price, qty] of items) {
      sqlDb.run('INSERT INTO order_items (order_id, product_id, product_name, unit_price, qty, line_total) VALUES (?, ?, ?, ?, ?, ?)', [id, pid, pname, price, qty, price * qty])
    }
  }

  // Active playground tickets (1 overtime for dramatic live monitor demo!)
  sqlDb.run('INSERT INTO tickets (order_id, product_id, ticket_code, visitor_name, ticket_price, duration_minutes, is_open_play, max_reentry, status, start_time, expiry_time, created_at) VALUES (1, 2, ?, ?, 140000, 120, 0, 2, ?, ?, ?, ?)', [
    'TKT-PT-1001', 'Arka Pratama', 'inside',
    localTs(new Date(now.getTime() - 45 * 60000)),
    localTs(new Date(now.getTime() + 75 * 60000)),
    localTs(new Date(now.getTime() - 46 * 60000))
  ])
  sqlDb.run('INSERT INTO tickets (order_id, product_id, ticket_code, visitor_name, ticket_price, duration_minutes, is_open_play, max_reentry, status, start_time, expiry_time, created_at) VALUES (2, 3, ?, ?, 180000, NULL, 1, 4, ?, ?, NULL, ?)', [
    'TKT-PT-1002', 'Bintang Kecil', 'inside',
    localTs(new Date(now.getTime() - 60 * 60000)),
    localTs(new Date(now.getTime() - 62 * 60000))
  ])
  sqlDb.run('INSERT INTO tickets (order_id, product_id, ticket_code, visitor_name, ticket_price, duration_minutes, is_open_play, max_reentry, status, start_time, expiry_time, created_at) VALUES (3, 1, ?, ?, 90000, 60, 0, 1, ?, ?, ?, ?)', [
    'TKT-PT-1003', 'Nadia Wijaya', 'inside',
    localTs(new Date(now.getTime() - 82 * 60000)),
    localTs(new Date(now.getTime() - 22 * 60000)), // Overtime 22 min!
    localTs(new Date(now.getTime() - 84 * 60000))
  ])
  sqlDb.run('INSERT INTO tickets (order_id, product_id, ticket_code, visitor_name, ticket_price, duration_minutes, is_open_play, max_reentry, status, start_time, expiry_time, created_at) VALUES (4, 2, ?, ?, 140000, 120, 0, 2, ?, NULL, NULL, ?)', [
    'TKT-PT-1004', 'Kenzo Malik', 'unused',
    localTs(new Date(now.getTime() - 25 * 60000))
  ])

  sqlDb.run('INSERT INTO gate_devices (code, name, direction, api_key) VALUES (?, ?, ?, ?)', ['GATE-IN-1', 'Turnstile Masuk Utama', 'IN', 'gk_demo_in_001'])
  sqlDb.run('INSERT INTO gate_devices (code, name, direction, api_key) VALUES (?, ?, ?, ?)', ['GATE-OUT-1', 'Turnstile Keluar Utama', 'OUT', 'gk_demo_out_001'])

  sqlDb.run('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', ['GATE-IN-1', 'TKT-PT-1001', 'Arka Pratama', 'IN', 'ALLOW', 'Tiket valid — timer dimulai (120 menit)', localTs(new Date(now.getTime() - 45 * 60000))])
  sqlDb.run('INSERT INTO gate_logs (gate_code, ticket_code, visitor_name, direction, decision, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', ['GATE-IN-1', 'TKT-PT-1003', 'Nadia Wijaya', 'IN', 'ALLOW', 'Tiket valid — timer dimulai (60 menit)', localTs(new Date(now.getTime() - 82 * 60000))])

  sqlDb.run('INSERT INTO bookings (booking_no, contact_name, contact_phone, event_date, pax_count, package_product_id, deposit_amount, status, notes, created_at) VALUES (?, ?, ?, ?, 10, 5, 1000000, ?, ?, ?)', [
    'BKG-2026-001', 'Dian Sari', '081211112222', localDate(new Date(now.getTime() + 5 * 86400000)), 'confirmed', 'Ulang tahun Alif ke-6', ts
  ])
  sqlDb.run('INSERT INTO bookings (booking_no, contact_name, contact_phone, event_date, pax_count, package_product_id, deposit_amount, status, notes, created_at) VALUES (?, ?, ?, ?, 15, 5, 1250000, ?, ?, ?)', [
    'BKG-2026-002', 'TK Ceria Mandiri', '081344445555', localDate(new Date(now.getTime() + 12 * 86400000)), 'pending', 'Kunjungan field trip sekolah', ts
  ])

  sqlDb.run('INSERT INTO waivers (waiver_code, parent_name, parent_phone, parent_email, children_json, agreed_at) VALUES (?, ?, ?, ?, ?, ?)', [
    'WVR-001', 'Siti Rahma', '081234567890', 'siti@email.com', JSON.stringify([{ name: 'Arka Pratama', age: 6 }]), ts
  ])
  sqlDb.run('INSERT INTO waivers (waiver_code, parent_name, parent_phone, parent_email, children_json, agreed_at) VALUES (?, ?, ?, ?, ?, ?)', [
    'WVR-002', 'Andi Wijaya', '081298765432', 'andi@email.com', JSON.stringify([{ name: 'Nadia Wijaya', age: 7 }]), ts
  ])

  sqlDb.run('INSERT INTO audit_logs (actor_name, action, entity, summary, created_at) VALUES (?, ?, ?, ?, ?)', ['Admin Playtopia', 'SHIFT_OPEN', 'shifts', 'Buka shift kasir pagi (modal Rp 500.000)', localTs(new Date(now.getTime() - 3 * 3600000))])

  persistDb()
}

export function ensurePlaytopiaDb() {
  if (sqlDb) return Promise.resolve()
  if (initPromise) return initPromise
  initPromise = (async () => {
    const initSqlJs = await loadSqlJsScript()
    const SQL = await initSqlJs({ locateFile: f => `${SQL_CDN}/${f}` })
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(DB_KEY) : null
    if (saved) {
      try {
        sqlDb = new SQL.Database(base64ToU8(saved))
        qOne('SELECT COUNT(*) AS c FROM users')
        return
      } catch {
        localStorage.removeItem(DB_KEY)
      }
    }
    sqlDb = new SQL.Database()
    createSchema()
    await seedDb()
  })()
  return initPromise
}

export function getRoleMenuStructure(roleId) {
  const menus = qAll('SELECT * FROM menus WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
  const perms = qAll('SELECT * FROM role_menu_permissions WHERE role_id = ?', [roleId])
  const permByMenuId = new Map(perms.map(p => [p.menu_id, p]))
  const permissions = {}
  for (const m of menus) {
    if (!m.is_group) {
      const p = permByMenuId.get(m.id)
      permissions[m.code] = {
        can_read: Boolean(p?.can_read),
        can_create: Boolean(p?.can_create),
        can_update: Boolean(p?.can_update),
        can_delete: Boolean(p?.can_delete)
      }
    }
  }
  const topLevel = menus.filter(m => m.parent_id === null)
  const childrenByParent = new Map()
  for (const m of menus) {
    if (m.parent_id !== null) {
      if (!childrenByParent.has(m.parent_id)) childrenByParent.set(m.parent_id, [])
      childrenByParent.get(m.parent_id).push(m)
    }
  }
  const menuGroups = []
  for (const top of topLevel) {
    if (top.is_group) {
      const children = (childrenByParent.get(top.id) || [])
        .filter(ch => permByMenuId.get(ch.id)?.can_read)
        .map(ch => ({
          id: ch.id,
          code: ch.code,
          label: ch.label,
          icon: ch.icon,
          path: ROUTE_MAP[ch.code] || (`/app${ch.route || ''}`),
          permissions: permissions[ch.code]
        }))
      if (children.length > 0) {
        menuGroups.push({ id: top.id, code: top.code, label: top.label, icon: top.icon, is_group: true, items: children })
      }
    } else if (permByMenuId.get(top.id)?.can_read) {
      menuGroups.push({
        id: top.id,
        code: top.code,
        label: top.label,
        icon: top.icon,
        is_group: false,
        items: [{
          id: top.id,
          code: top.code,
          label: top.label,
          icon: top.icon,
          path: ROUTE_MAP[top.code] || (`/app${top.route || ''}`),
          permissions: permissions[top.code]
        }]
      })
    }
  }
  return { menu_groups: menuGroups, permissions }
}

export function logAudit(actorName, action, entity, summary) {
  qRun('INSERT INTO audit_logs (actor_name, action, entity, summary, created_at) VALUES (?, ?, ?, ?, ?)', [
    actorName || 'System', action, entity, summary, localTs()
  ])
}
