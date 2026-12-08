import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool, sha256 } from '../db_mysql.js';
import { requireRole, requirePermission } from '../middleware/auth.js';
import {
  enrichAndFilterSoftDeletes,
  markSoftDeleted,
  restoreSoftDeleted
} from '../services/softDelete.js';
import {
  getBackupConfig,
  saveBackupConfig,
  testBackupPath,
  runDatabaseBackup,
  listBackupLogs,
  getBackupLogById
} from '../services/backup.js';
import {
  normalizePhotoData,
  normalizePhoneKey,
  savePhotoByPhone,
  getPhotosByPhones
} from '../utils/photo.js';
import {
  parseBookingNotes,
  serializeBookingNotes
} from '../services/groupPass.js';

const router = express.Router();

// Audit logger
async function logAudit(req, action, entityType, entityId, newData = null) {
  try {
    await pool.query(
      `INSERT INTO audit_logs (user_id, outlet_id, action, entity_type, entity_id, new_data, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        req.user?.id || null,
        req.user?.outlet_id || 1,
        action,
        entityType,
        String(entityId || ''),
        newData ? JSON.stringify(newData) : null,
        req.ip || '127.0.0.1'
      ]
    );
  } catch (e) {
    console.warn('Audit log warn:', e.message);
  }
}

// Dashboard
router.get('/dashboard', async (req, res) => {
  try {
    const [[orderStats]] = await pool.query(`
      SELECT
        COUNT(*) AS total_orders,
        COALESCE(SUM(total), 0) AS total_revenue,
        COALESCE(SUM(CASE WHEN DATE(created_at) = CURDATE() THEN total ELSE 0 END), 0) AS today_revenue,
        COUNT(CASE WHEN DATE(created_at) = CURDATE() THEN 1 END) AS today_orders
      FROM orders WHERE status = 'paid'
    `);

    const [[visitorStats]] = await pool.query(`
      SELECT
        COUNT(*) AS active_visitors,
        COUNT(CASE WHEN ends_at IS NOT NULL AND NOW() > DATE_ADD(ends_at, INTERVAL COALESCE(tolerance_minutes, 10) MINUTE) AND status = 'active' THEN 1 END) AS overtime_visitors
      FROM tickets
      WHERE status IN ('issued', 'active') AND DATE(created_at) = CURDATE()
    `);

    const [[memberStats]] = await pool.query(`
      SELECT COUNT(*) AS total_members, COALESCE(SUM(balance), 0) AS total_wallet_balance
      FROM members WHERE status = 'active'
    `);

    const [unitSales] = await pool.query(`
      SELECT bu.code, bu.name, COALESCE(SUM(oi.line_total), 0) AS revenue, COALESCE(SUM(oi.quantity), 0) AS qty_sold
      FROM business_units bu
      LEFT JOIN products p ON p.business_unit_id = bu.id AND p.sku <> 'OT-FEE'
      LEFT JOIN order_items oi ON oi.product_id = p.id
      LEFT JOIN orders o ON oi.order_id = o.id AND o.status = 'paid'
      WHERE bu.is_active = 1
      GROUP BY bu.id, bu.code, bu.name
      ORDER BY revenue DESC
    `);

    const [recentOrders] = await pool.query(`
      SELECT o.id, o.order_no, o.order_no AS order_number, o.customer_name, o.total, o.status, o.created_at,
             p.method AS payment_method, u.name AS cashier_name, m.name AS member_name
      FROM orders o
      LEFT JOIN payments p ON p.order_id = o.id
      LEFT JOIN users u ON o.cashier_id = u.id
      LEFT JOIN members m ON o.member_id = m.id
      ORDER BY o.id DESC LIMIT 6
    `);

    const [recentScans] = await pool.query(`
      SELECT al.id, al.direction, al.result, al.deny_reason, al.scanned_at, al.scanned_code AS credential_value, t.ticket_code
      FROM access_logs al
      LEFT JOIN tickets t ON al.ticket_id = t.id
      ORDER BY al.id DESC LIMIT 6
    `);

    res.json({
      success: true,
      data: {
        kpis: {
          today_revenue: orderStats.today_revenue,
          revenue_today: orderStats.today_revenue,
          today_orders: orderStats.today_orders,
          orders_today: orderStats.today_orders,
          total_revenue: orderStats.total_revenue,
          total_orders: orderStats.total_orders,
          active_visitors: visitorStats.active_visitors,
          overtime_visitors: visitorStats.overtime_visitors,
          total_members: memberStats.total_members,
          total_wallet_balance: memberStats.total_wallet_balance,
          total_member_balance: memberStats.total_wallet_balance
        },
        unit_sales: unitSales,
        revenue_by_unit: unitSales,
        recent_orders: recentOrders,
        recent_scans: recentScans
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Roles matrix
router.get('/roles-matrix', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawRoles] = await pool.query('SELECT * FROM roles ORDER BY id ASC');
    const [rawMenus] = await pool.query('SELECT * FROM menus ORDER BY sort_order ASC, id ASC');
    const [permissions] = await pool.query('SELECT * FROM role_menu_permissions');
    const [rawUsers] = await pool.query(`
      SELECT u.id, u.role_id, u.outlet_id, u.name, u.email, u.is_active, u.last_login_at, u.created_at,
             r.name AS role_name, o.name AS outlet_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN outlets o ON u.outlet_id = o.id
      ORDER BY u.id ASC
    `);
    const [rawOutlets] = await pool.query('SELECT id, code, name FROM outlets WHERE is_active = 1 ORDER BY id ASC');

    const [roles, menus, users, outlets] = await Promise.all([
      enrichAndFilterSoftDeletes('roles', rawRoles, { includeDeleted }),
      enrichAndFilterSoftDeletes('menus', rawMenus, { includeDeleted }),
      enrichAndFilterSoftDeletes('users', rawUsers, { includeDeleted }),
      enrichAndFilterSoftDeletes('outlets', rawOutlets, { includeDeleted: false })
    ]);

    res.json({
      success: true,
      data: { roles, menus, permissions, users, outlets }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create role
router.post('/roles', requirePermission('roles', 'create'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim() || `Role operasional ${name}`;
    const cloneFromRoleId = Number(req.body?.clone_from_role_id) || 0;

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: 'Nama role wajib diisi (minimal 2 karakter).' });
    }

    const [dup] = await conn.query('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) LIMIT 1', [name]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: `Role dengan nama "${name}" sudah terdaftar.` });
    }

    await conn.beginTransaction();
    const [info] = await conn.query(
      `INSERT INTO roles (name, description, is_system, is_active, created_at, updated_at)
       VALUES (?, ?, 0, 1, NOW(), NOW())`,
      [name, description]
    );
    const newRoleId = info.insertId;

    const [allMenus] = await conn.query('SELECT id, code FROM menus ORDER BY id ASC');
    let sourceMap = new Map();
    if (cloneFromRoleId > 0) {
      const [srcPerms] = await conn.query(
        'SELECT menu_id, can_read, can_create, can_update, can_delete FROM role_menu_permissions WHERE role_id = ?',
        [cloneFromRoleId]
      );
      sourceMap = new Map(srcPerms.map(p => [Number(p.menu_id), p]));
    }

    for (const m of allMenus) {
      const src = sourceMap.get(Number(m.id));
      const isDashboard = m.code === 'dashboard';
      const canRead = src ? (src.can_read ? 1 : 0) : (isDashboard ? 1 : 0);
      const canCreate = src ? (src.can_create ? 1 : 0) : 0;
      const canUpdate = src ? (src.can_update ? 1 : 0) : 0;
      const canDelete = src ? (src.can_delete ? 1 : 0) : 0;

      await conn.query(
        `INSERT INTO role_menu_permissions (role_id, menu_id, can_read, can_create, can_update, can_delete)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [newRoleId, m.id, canRead, canCreate, canUpdate, canDelete]
      );
    }

    await conn.commit();
    await logAudit(req, 'CREATE_ROLE', 'roles', newRoleId, { name, description, cloneFromRoleId });
    res.status(201).json({
      success: true,
      message: `Role "${name}" berhasil dibuat.`,
      data: { id: newRoleId, name, description }
    });
  } catch (error) {
    await conn.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

// Update role
router.put('/roles/:id', requirePermission('roles', 'update'), async (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const description = String(req.body?.description || '').trim();

    if (!Number.isInteger(roleId) || !name) {
      return res.status(400).json({ success: false, message: 'Nama role wajib diisi.' });
    }

    const [rows] = await pool.query('SELECT * FROM roles WHERE id = ? LIMIT 1', [roleId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Role tidak ditemukan.' });
    }

    const existing = rows[0];
    const finalName = existing.is_system ? existing.name : name;

    const [dup] = await pool.query('SELECT id FROM roles WHERE LOWER(name) = LOWER(?) AND id <> ? LIMIT 1', [finalName, roleId]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: `Nama role "${finalName}" sudah digunakan.` });
    }

    await pool.query(
      'UPDATE roles SET name = ?, description = ?, updated_at = NOW() WHERE id = ?',
      [finalName, description, roleId]
    );

    await logAudit(req, 'UPDATE_ROLE', 'roles', roleId, { name: finalName, description });
    res.json({ success: true, message: `Informasi role "${finalName}" berhasil diperbarui.` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Soft Delete role (ERP deleted_at)
router.delete('/roles/:id', requirePermission('roles', 'delete'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const roleId = Number(req.params.id);
    const fallbackRoleId = Number(req.query?.fallback_role_id || req.body?.fallback_role_id) || 3;

    const [rows] = await conn.query('SELECT * FROM roles WHERE id = ? LIMIT 1', [roleId]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Role tidak ditemukan.' });
    }
    if (rows[0].is_system || [1, 2, 3].includes(roleId)) {
      return res.status(400).json({ success: false, message: 'Role bawaan sistem (Client, Admin, Staff) tidak dapat dihapus.' });
    }

    await conn.beginTransaction();
    await conn.query('UPDATE users SET role_id = ?, updated_at = NOW() WHERE role_id = ?', [fallbackRoleId, roleId]);
    await conn.commit();

    const meta = await markSoftDeleted('roles', roleId, req, 'UPDATE roles SET is_active = 0, updated_at = NOW() WHERE id = ?', [roleId]);
    await logAudit(req, 'SOFT_DELETE_ROLE', 'roles', roleId, { name: rows[0].name, fallbackRoleId, deleted_at: meta.deleted_at });
    res.json({ success: true, message: `Role "${rows[0].name}" berhasil diarsipkan (soft delete).`, data: meta });
  } catch (error) {
    await conn.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

router.post('/roles/:id/restore', requirePermission('roles', 'update'), async (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const meta = await restoreSoftDeleted('roles', roleId, req, 'UPDATE roles SET is_active = 1, updated_at = NOW() WHERE id = ?', [roleId]);
    await logAudit(req, 'RESTORE_ROLE', 'roles', roleId, meta);
    res.json({ success: true, message: 'Role berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Assign user to role
router.put('/roles/:id/assign-user', requirePermission('roles', 'update'), async (req, res) => {
  try {
    const roleId = Number(req.params.id);
    const userId = Number(req.body?.user_id);

    if (!Number.isInteger(roleId) || !Number.isInteger(userId)) {
      return res.status(400).json({ success: false, message: 'Data role_id dan user_id wajib valid.' });
    }

    const [rRows] = await pool.query('SELECT id, name FROM roles WHERE id = ? LIMIT 1', [roleId]);
    if (rRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Role tujuan tidak ditemukan.' });
    }

    const [uRows] = await pool.query('SELECT id, name, email FROM users WHERE id = ? LIMIT 1', [userId]);
    if (uRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Pengguna tidak ditemukan.' });
    }

    await pool.query('UPDATE users SET role_id = ?, updated_at = NOW() WHERE id = ?', [roleId, userId]);
    await logAudit(req, 'ASSIGN_USER_ROLE', 'users', userId, { role_id: roleId, role_name: rRows[0].name });

    res.json({
      success: true,
      message: `${uRows[0].name} berhasil dimasukkan ke dalam role ${rRows[0].name}.`
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Matrix permissions
router.put('/roles-matrix', requirePermission('roles', 'update'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const roleId = Number(req.body?.role_id);
    const items = req.body?.permissions;
    if (!Number.isInteger(roleId) || !Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Data role_id dan permissions wajib diisi.' });
    }

    await conn.beginTransaction();
    for (const item of items) {
      const menuId = Number(item.menu_id);
      if (!Number.isInteger(menuId)) continue;
      const canRead = item.can_read ? 1 : 0;
      const canCreate = item.can_create ? 1 : 0;
      const canUpdate = item.can_update ? 1 : 0;
      const canDelete = item.can_delete ? 1 : 0;

      await conn.query(
        `INSERT INTO role_menu_permissions (role_id, menu_id, can_read, can_create, can_update, can_delete)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           can_read = VALUES(can_read),
           can_create = VALUES(can_create),
           can_update = VALUES(can_update),
           can_delete = VALUES(can_delete)`,
        [roleId, menuId, canRead, canCreate, canUpdate, canDelete]
      );
    }
    await conn.commit();

    await logAudit(req, 'UPDATE_ROLE_PERMISSIONS', 'roles', roleId, { count: items.length });
    res.json({ success: true, message: 'Hak akses role berhasil diperbarui!' });
  } catch (error) {
    await conn.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

// Users
router.get('/users', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawUsers] = await pool.query(`
      SELECT u.id, u.role_id, u.outlet_id, u.name, u.email, u.is_active, u.last_login_at, u.created_at,
             r.name AS role_name, o.name AS outlet_name
      FROM users u
      JOIN roles r ON u.role_id = r.id
      LEFT JOIN outlets o ON u.outlet_id = o.id
      ORDER BY u.id ASC
    `);
    const [rawRoles] = await pool.query('SELECT id, name, description FROM roles WHERE is_active = 1 ORDER BY id ASC');
    const [rawOutlets] = await pool.query('SELECT id, code, name FROM outlets WHERE is_active = 1 ORDER BY id ASC');
    const [users, roles, outlets] = await Promise.all([
      enrichAndFilterSoftDeletes('users', rawUsers, { includeDeleted }),
      enrichAndFilterSoftDeletes('roles', rawRoles),
      enrichAndFilterSoftDeletes('outlets', rawOutlets)
    ]);
    res.json({ success: true, data: { users, roles, outlets } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/users', requirePermission('users', 'create'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '').trim();
    const roleId = Number(req.body?.role_id);
    const outletId = Number(req.body?.outlet_id) || 1;

    if (!name || !email || password.length < 4 || !Number.isInteger(roleId)) {
      return res.status(400).json({ success: false, message: 'Nama, email, role, dan password (min 4 karakter) wajib diisi.' });
    }

    const [dup] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: 'Email sudah digunakan oleh akun lain.' });
    }

    const hash = bcrypt.hashSync(password, 10);
    const [info] = await pool.query(
      `INSERT INTO users (role_id, outlet_id, name, email, password_hash, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [roleId, outletId, name, email, hash]
    );
    await logAudit(req, 'CREATE_USER', 'users', info.insertId, { name, email, roleId });
    res.status(201).json({ success: true, message: 'User baru berhasil ditambahkan!', data: { id: info.insertId } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/users/:id', requirePermission('users', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const roleId = Number(req.body?.role_id);
    const outletId = Number(req.body?.outlet_id) || 1;
    const isActive = req.body?.is_active ? 1 : 0;
    const newPassword = String(req.body?.password || '').trim();

    if (!Number.isInteger(id) || !name || !Number.isInteger(roleId)) {
      return res.status(400).json({ success: false, message: 'Data user tidak valid.' });
    }

    if (newPassword) {
      if (newPassword.length < 6) {
        return res.status(400).json({ success: false, message: 'Password baru minimal 6 karakter.' });
      }
      await pool.query(
        'UPDATE users SET name = ?, role_id = ?, outlet_id = ?, is_active = ?, password_hash = ?, updated_at = NOW() WHERE id = ?',
        [name, roleId, outletId, isActive, bcrypt.hashSync(newPassword, 10), id]
      );
    } else {
      await pool.query(
        'UPDATE users SET name = ?, role_id = ?, outlet_id = ?, is_active = ?, updated_at = NOW() WHERE id = ?',
        [name, roleId, outletId, isActive, id]
      );
    }

    await logAudit(req, 'UPDATE_USER', 'users', id, { name, roleId, isActive });
    res.json({ success: true, message: 'Data user berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/users/:id', requirePermission('users', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID pengguna tidak valid.' });
    }
    if (id === Number(req.user?.id)) {
      return res.status(400).json({ success: false, message: 'Anda tidak dapat menghapus akun yang sedang login.' });
    }
    const meta = await markSoftDeleted('users', id, req, 'UPDATE users SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_USER', 'users', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Pengguna berhasil dinonaktifkan & diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/users/:id/restore', requirePermission('users', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('users', id, req, 'UPDATE users SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_USER', 'users', id, meta);
    res.json({ success: true, message: 'Akun pengguna berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Menus
router.get('/menus', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawMenus] = await pool.query('SELECT * FROM menus ORDER BY sort_order ASC, id ASC');
    const menus = await enrichAndFilterSoftDeletes('menus', rawMenus, { includeDeleted });
    res.json({ success: true, data: menus });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/menus', requirePermission('menus', 'create'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const label = String(req.body?.label || '').trim();
    const code = String(req.body?.code || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
    const route = String(req.body?.route || '').trim() || null;
    const icon = String(req.body?.icon || 'fi flaticon-layers').trim();
    const isGroup = req.body?.is_group ? 1 : 0;
    const parentId = isGroup ? null : (Number(req.body?.parent_id) || null);
    const sortOrder = Number(req.body?.sort_order) || 90;

    if (!label || !code) {
      return res.status(400).json({ success: false, message: 'Kode dan label menu wajib diisi.' });
    }
    const [dup] = await conn.query('SELECT id FROM menus WHERE code = ? LIMIT 1', [code]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: `Kode menu "${code}" sudah terdaftar.` });
    }

    await conn.beginTransaction();
    const [info] = await conn.query(
      `INSERT INTO menus (parent_id, code, label, icon, route, sort_order, is_group, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [parentId, code, label, icon, route, sortOrder, isGroup]
    );
    const [roles] = await conn.query('SELECT id, name FROM roles');
    for (const r of roles) {
      const full = r.name === 'Admin' || r.id === 2 ? 1 : 0;
      await conn.query(
        `INSERT INTO role_menu_permissions (role_id, menu_id, can_read, can_create, can_update, can_delete)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [r.id, info.insertId, full, full, full, full]
      );
    }
    await conn.commit();
    await logAudit(req, 'CREATE_MENU', 'menus', info.insertId, { code, label, route, isGroup, parentId });
    res.status(201).json({ success: true, message: `Menu "${label}" berhasil ditambahkan!`, data: { id: info.insertId } });
  } catch (error) {
    await conn.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

router.put('/menus/:id', requirePermission('menus', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const label = String(req.body?.label || '').trim();
    const sortOrder = Number(req.body?.sort_order) || 0;
    const isActive = req.body?.is_active ? 1 : 0;
    const route = req.body?.route !== undefined ? (String(req.body.route || '').trim() || null) : undefined;

    if (!Number.isInteger(id) || !label) {
      return res.status(400).json({ success: false, message: 'Label menu wajib diisi.' });
    }
    if (route !== undefined) {
      await pool.query(
        'UPDATE menus SET label = ?, route = ?, sort_order = ?, is_active = ?, updated_at = NOW() WHERE id = ?',
        [label, route, sortOrder, isActive, id]
      );
    } else {
      await pool.query(
        'UPDATE menus SET label = ?, sort_order = ?, is_active = ?, updated_at = NOW() WHERE id = ?',
        [label, sortOrder, isActive, id]
      );
    }
    await logAudit(req, 'UPDATE_MENU', 'menus', id, { label, sortOrder, isActive, route });
    res.json({ success: true, message: 'Menu berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/menus/:id', requirePermission('menus', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID menu tidak valid.' });
    }
    const meta = await markSoftDeleted('menus', id, req, 'UPDATE menus SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_MENU', 'menus', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Menu berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/menus/:id/restore', requirePermission('menus', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('menus', id, req, 'UPDATE menus SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_MENU', 'menus', id, meta);
    res.json({ success: true, message: 'Menu berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Catalog (Business Units & Products)
router.get('/catalog', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawProducts] = await pool.query(`
      SELECT p.*, p.play_minutes AS duration_minutes, p.tolerance_minutes AS grace_period_minutes,
             bu.code AS unit_code, bu.name AS unit_name
      FROM products p
      JOIN business_units bu ON p.business_unit_id = bu.id
      WHERE p.sku <> 'OT-FEE'
      ORDER BY p.business_unit_id ASC, p.base_price ASC
    `);
    const [rawUnits] = await pool.query('SELECT * FROM business_units ORDER BY id ASC');
    const [products, units] = await Promise.all([
      enrichAndFilterSoftDeletes('products', rawProducts, { includeDeleted }),
      enrichAndFilterSoftDeletes('business_units', rawUnits, { includeDeleted })
    ]);
    res.json({ success: true, data: { products, units, business_units: units } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/business-units', requirePermission(['business_units', 'products'], 'create'), async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const name = String(req.body?.name || '').trim();
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Kode dan Nama unit bisnis wajib diisi.' });
    }
    const [dup] = await pool.query('SELECT id FROM business_units WHERE UPPER(code) = ? LIMIT 1', [code]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: `Kode unit "${code}" sudah terdaftar.` });
    }

    const [info] = await pool.query(
      'INSERT INTO business_units (code, name, is_active, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
      [code, name, isActive]
    );
    await logAudit(req, 'CREATE_BUSINESS_UNIT', 'business_units', info.insertId, { code, name, isActive });
    res.status(201).json({ success: true, message: `Unit bisnis "${name}" berhasil ditambahkan!`, data: { id: info.insertId } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/business-units/:id', requirePermission(['business_units', 'products'], 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const code = String(req.body?.code || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    const name = String(req.body?.name || '').trim();
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !code || !name) {
      return res.status(400).json({ success: false, message: 'Data unit bisnis tidak valid.' });
    }
    const [dup] = await pool.query('SELECT id FROM business_units WHERE UPPER(code) = ? AND id <> ? LIMIT 1', [code, id]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: `Kode unit "${code}" sudah digunakan.` });
    }

    await pool.query(
      'UPDATE business_units SET code = ?, name = ?, is_active = ?, updated_at = NOW() WHERE id = ?',
      [code, name, isActive, id]
    );
    await logAudit(req, 'UPDATE_BUSINESS_UNIT', 'business_units', id, { code, name, isActive });
    res.json({ success: true, message: 'Unit bisnis berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/business-units/:id', requirePermission(['business_units', 'products'], 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID unit bisnis tidak valid.' });
    }
    const meta = await markSoftDeleted('business_units', id, req, 'UPDATE business_units SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_BUSINESS_UNIT', 'business_units', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Unit bisnis berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/business-units/:id/restore', requirePermission(['business_units', 'products'], 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('business_units', id, req, 'UPDATE business_units SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_BUSINESS_UNIT', 'business_units', id, meta);
    res.json({ success: true, message: 'Unit bisnis berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/products', requirePermission('products', 'create'), async (req, res) => {
  try {
    const category = String(req.body?.category || 'PLAYGROUND').toUpperCase();
    let unitId = Number(req.body?.business_unit_id) || 0;
    if (!unitId) {
      const [buRows] = await pool.query('SELECT id FROM business_units WHERE UPPER(code) = ? LIMIT 1', [category]);
      unitId = buRows[0]?.id || (category === 'CAFE' ? 5 : 1);
    }
    const productType = String(req.body?.product_type || (category === 'CAFE' ? 'fnb' : 'ticket'));
    const skuPrefix = category.slice(0, 2) || (productType === 'fnb' ? 'CF' : 'PG');
    const sku = String(req.body?.sku || `${skuPrefix}-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const basePrice = Number(req.body?.base_price);
    const isOpenPlay = req.body?.is_open_play ? 1 : 0;
    const playMinutes = isOpenPlay || productType === 'fnb' ? null : (Number(req.body?.play_minutes || req.body?.duration_minutes) || 60);
    const maxReentry = productType === 'fnb' ? 0 : (Number(req.body?.max_reentry) ?? 2);
    const toleranceMinutes = productType === 'fnb' ? 0 : (Number(req.body?.tolerance_minutes || req.body?.grace_period_minutes) ?? 10);

    if (!sku || !name || !Number.isFinite(basePrice) || basePrice < 0) {
      return res.status(400).json({ success: false, message: 'SKU, Nama Produk, dan Harga wajib valid.' });
    }

    const [info] = await pool.query(
      `INSERT INTO products (business_unit_id, sku, name, product_type, base_price, play_minutes, is_open_play, covers_children, covers_companions, max_reentry, tolerance_minutes, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
      [unitId, sku, name, productType, basePrice, playMinutes, isOpenPlay, productType === 'fnb' ? 0 : 1, productType === 'fnb' ? 0 : 1, maxReentry, toleranceMinutes]
    );
    await logAudit(req, 'CREATE_PRODUCT', 'products', info.insertId, { sku, name, unitId, productType, basePrice });
    res.status(201).json({ success: true, message: 'Produk baru berhasil ditambahkan!', data: { id: info.insertId } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/products/:id', requirePermission('products', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const basePrice = Number(req.body?.base_price);
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !name || !Number.isFinite(basePrice) || basePrice < 0) {
      return res.status(400).json({ success: false, message: 'Nama dan harga produk wajib valid.' });
    }

    const [existingRows] = await pool.query('SELECT * FROM products WHERE id = ? LIMIT 1', [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Produk tidak ditemukan.' });
    }
    const existing = existingRows[0];
    const unitId = Number(req.body?.business_unit_id) || existing.business_unit_id;
    const productType = String(req.body?.product_type || existing.product_type || 'ticket');
    const isOpenPlay = req.body?.is_open_play !== undefined ? (req.body.is_open_play ? 1 : 0) : existing.is_open_play;
    const playMinutes = isOpenPlay || productType === 'fnb'
      ? null
      : (Number(req.body?.play_minutes || req.body?.duration_minutes) || existing.play_minutes || 60);
    const maxReentry = productType === 'fnb'
      ? 0
      : (req.body?.max_reentry !== undefined ? Number(req.body.max_reentry) : existing.max_reentry);
    const toleranceMinutes = productType === 'fnb'
      ? 0
      : ((req.body?.tolerance_minutes ?? req.body?.grace_period_minutes) !== undefined
        ? Number(req.body?.tolerance_minutes ?? req.body?.grace_period_minutes)
        : existing.tolerance_minutes);

    await pool.query(
      `UPDATE products
       SET business_unit_id = ?, name = ?, product_type = ?, base_price = ?,
           play_minutes = ?, is_open_play = ?, covers_children = ?, covers_companions = ?,
           max_reentry = ?, tolerance_minutes = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [unitId, name, productType, basePrice, playMinutes, isOpenPlay, productType === 'fnb' ? 0 : 1, productType === 'fnb' ? 0 : 1, maxReentry, toleranceMinutes, isActive, id]
    );
    await logAudit(req, 'UPDATE_PRODUCT', 'products', id, { unitId, name, productType, basePrice, isActive });
    res.json({ success: true, message: 'Produk berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/products/:id', requirePermission('products', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID produk tidak valid.' });
    }
    const meta = await markSoftDeleted('products', id, req, 'UPDATE products SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_PRODUCT', 'products', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Produk berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/products/:id/restore', requirePermission('products', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('products', id, req, 'UPDATE products SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_PRODUCT', 'products', id, meta);
    res.json({ success: true, message: 'Produk berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

function encodeMemberWithChildren(parentName, children) {
  const p = String(parentName || '').replace(/\|\|/g, '-').trim();
  const childPart = (children || [])
    .map(c => `${String(c.name || '').replace(/[:|,]/g, ' ').trim()}:${Math.max(1, Math.min(18, Number(c.age) || 5))}`)
    .filter(Boolean)
    .join(', ');
  const combined = childPart ? `${p} || ${childPart}` : p;
  return combined.slice(0, 120);
}

function parseWaiverRowChildren(row) {
  if (!row) return [];
  const rawGuest = String(row.guest_name || '').trim();
  if (rawGuest.includes('||')) {
    const [, cPart] = rawGuest.split('||');
    if (cPart) {
      return cPart
        .split(',')
        .map(item => {
          const [n, a] = String(item || '').trim().split(':');
          const name = String(n || '').trim();
          const age = Math.max(1, Math.min(18, Number(a) || 5));
          return name ? { name, age } : null;
        })
        .filter(Boolean);
    }
  }
  return [];
}

// Members & Promo
router.get('/members-promo', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawMembers] = await pool.query(`
      SELECT m.*, m.name AS full_name, m.balance AS wallet_balance,
             COALESCE(m.expires_on, DATE(DATE_ADD(m.created_at, INTERVAL 3 MONTH))) AS expires_on,
             mc.card_uid, mc.status AS card_status,
             COALESCE(p.name, 'Member Swipe') AS tier_name,
             20 AS playground_discount_pct,
             10 AS cafe_discount_pct,
             20 AS discount_percent
      FROM members m
      LEFT JOIN member_cards mc ON mc.member_id = m.id AND mc.status = 'active'
      LEFT JOIN membership_plans p ON m.plan_id = p.id
      ORDER BY m.id DESC
    `);
    const members = await enrichAndFilterSoftDeletes('members', rawMembers, { includeDeleted });
    const [waiverRows] = await pool.query('SELECT * FROM online_registrations ORDER BY id DESC');
    const waiverByPhone = new Map();
    for (const w of waiverRows) {
      const ph = String(w.phone || '').trim();
      if (ph && !waiverByPhone.has(ph)) {
        waiverByPhone.set(ph, w);
      }
    }
    const photoMap = await getPhotosByPhones(pool, members.map(m => m.phone));
    for (const m of members) {
      const w = waiverByPhone.get(String(m.phone || '').trim());
      m.children = w ? parseWaiverRowChildren(w) : [];
      m.waiver_code = w ? w.registration_code : null;
      m.photo_url = photoMap.get(normalizePhoneKey(m.phone)) || '';
    }

    const [cards] = await pool.query(`
      SELECT mc.id, mc.member_id, mc.card_uid, mc.status, mc.issued_at, mc.blocked_at, mc.created_at,
             m.member_code, m.name AS member_name, m.phone AS member_phone, m.balance AS wallet_balance,
             COALESCE(p.name, 'Reguler') AS plan_name, COALESCE(p.discount_percent, 10) AS discount_percent
      FROM member_cards mc
      LEFT JOIN members m ON mc.member_id = m.id
      LEFT JOIN membership_plans p ON m.plan_id = p.id
      ORDER BY mc.id DESC
    `);
    const [rawPlans] = await pool.query(`
      SELECT *, valid_days AS duration_days,
        CASE
          WHEN valid_days >= 365 THEN 'Sepuasnya (VIP)'
          WHEN valid_days >= 90 THEN '5x Masuk'
          WHEN valid_days >= 30 THEN '2x Masuk'
          ELSE '1x Masuk'
        END AS included_entries_label
      FROM membership_plans
      ORDER BY price ASC
    `);
    const [rawVouchers] = await pool.query('SELECT *, min_purchase AS min_order_amount, usage_limit AS quota FROM vouchers ORDER BY id DESC');
    const [plans, vouchers] = await Promise.all([
      enrichAndFilterSoftDeletes('membership_plans', rawPlans, { includeDeleted }),
      enrichAndFilterSoftDeletes('vouchers', rawVouchers, { includeDeleted })
    ]);
    res.json({ success: true, data: { members, cards, plans, vouchers } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/members', requirePermission('members', 'create'), async (req, res) => {
  const conn = await pool.getConnection();
  try {
    const name = String(req.body?.name || req.body?.full_name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const email = String(req.body?.email || '').trim() || null;
    const incomingPhoto = normalizePhotoData(req.body?.photo_url || req.body?.photo_data);
    const cardUid = String(req.body?.card_uid || '').trim();
    const initialBalance = Math.max(0, Number(req.body?.initial_balance) || 0);
    const rawChildren = Array.isArray(req.body?.children) ? req.body.children : [];
    const cleanChildren = rawChildren
      .map(c => ({
        name: String(c?.name || '').trim(),
        age: Math.max(1, Math.min(18, Number(c?.age) || 5))
      }))
      .filter(c => c.name.length > 0);

    if (!name || !phone) {
      return res.status(400).json({ success: false, message: 'Nama dan No. HP member wajib diisi.' });
    }

    await conn.beginTransaction();
    const [existingWaiver] = await conn.query(
      'SELECT id FROM online_registrations WHERE phone = ? ORDER BY id DESC LIMIT 1',
      [phone]
    );

    const code = 'MBR-' + Date.now().toString().slice(-6);
    const [mInfo] = await conn.query(
      `INSERT INTO members (member_code, name, phone, email, registered_outlet_id, expires_on, balance, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, DATE_ADD(CURDATE(), INTERVAL 3 MONTH), ?, 'active', NOW(), NOW())`,
      [code, name, phone, email, req.user?.outlet_id || 1, initialBalance]
    );

    if (incomingPhoto) {
      await savePhotoByPhone(conn, phone, incomingPhoto);
    }

    if (cardUid) {
      await conn.query(
        `INSERT INTO member_cards (member_id, card_uid, status, issued_at, created_at, active_member_id)
         VALUES (?, ?, 'active', NOW(), NOW(), ?)`,
        [mInfo.insertId, cardUid, mInfo.insertId]
      );
    }

    if (cleanChildren.length > 0) {
      const encodedGuest = encodeMemberWithChildren(name, cleanChildren);
      if (existingWaiver.length > 0) {
        await conn.query(
          'UPDATE online_registrations SET guest_name = ?, email = ?, children_count = ?, updated_at = NOW() WHERE id = ?',
          [encodedGuest, email, cleanChildren.length, existingWaiver[0].id]
        );
      } else {
        const regCode = `WV-${code.replace('MBR-', '')}`;
        await conn.query(
          `INSERT INTO online_registrations (registration_code, outlet_id, guest_name, phone, email, visit_date, children_count, companions_count, status, created_at, updated_at)
           VALUES (?, 1, ?, ?, ?, CURDATE(), ?, 1, 'registered', NOW(), NOW())`,
          [regCode, encodedGuest, phone, email, cleanChildren.length]
        );
      }
    }

    await conn.commit();
    res.status(201).json({ success: true, message: 'Member & data anak berhasil didaftarkan!', data: { id: mInfo.insertId, member_code: code } });
  } catch (error) {
    await conn.rollback();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    conn.release();
  }
});

router.put('/members/:id/children', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [mRows] = await pool.query('SELECT * FROM members WHERE id = ?', [id]);
    if (mRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Member tidak ditemukan.' });
    }
    const member = mRows[0];
    const rawChildren = Array.isArray(req.body?.children) ? req.body.children : [];
    const cleanChildren = rawChildren
      .map(c => ({
        name: String(c?.name || '').trim(),
        age: Math.max(1, Math.min(18, Number(c?.age) || 5))
      }))
      .filter(c => c.name.length > 0);

    if (cleanChildren.length === 0) {
      return res.status(400).json({ success: false, message: 'Minimal 1 nama anak wajib diisi.' });
    }

    const encodedGuest = encodeMemberWithChildren(member.name, cleanChildren);
    const [existingWaiver] = await pool.query(
      'SELECT id FROM online_registrations WHERE phone = ? ORDER BY id DESC LIMIT 1',
      [member.phone]
    );

    if (existingWaiver.length > 0) {
      await pool.query(
        'UPDATE online_registrations SET guest_name = ?, children_count = ?, updated_at = NOW() WHERE id = ?',
        [encodedGuest, cleanChildren.length, existingWaiver[0].id]
      );
    } else {
      const regCode = `WV-${String(member.member_code || id).replace('MBR-', '')}-${Date.now().toString().slice(-3)}`;
      await pool.query(
        `INSERT INTO online_registrations (registration_code, outlet_id, guest_name, phone, email, visit_date, children_count, companions_count, status, created_at, updated_at)
         VALUES (?, 1, ?, ?, ?, CURDATE(), ?, 1, 'registered', NOW(), NOW())`,
        [regCode, encodedGuest, member.phone, member.email || null, cleanChildren.length]
      );
    }

    await logAudit(req, 'UPDATE_MEMBER_CHILDREN', 'members', id, { children: cleanChildren });
    res.json({
      success: true,
      message: `Daftar anak untuk member ${member.name} berhasil disimpan!`,
      data: { children: cleanChildren }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/members/:id/topup', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const amount = Number(req.body?.amount);
    if (!Number.isInteger(id) || !Number.isFinite(amount) || amount < 10000) {
      return res.status(400).json({ success: false, message: 'Nominal top-up minimal Rp 10.000.' });
    }
    await pool.query('UPDATE members SET balance = balance + ?, updated_at = NOW() WHERE id = ?', [amount, id]);
    const [mRows] = await pool.query('SELECT balance FROM members WHERE id = ?', [id]);
    await logAudit(req, 'TOPUP_MEMBER', 'members', id, { amount });
    res.json({
      success: true,
      message: `Top-up saldo Rp ${amount.toLocaleString('id-ID')} berhasil ditambahkan!`,
      data: { new_balance: mRows[0]?.balance || amount }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Member Card Status Toggle (Active / Blocked)
router.put('/member-cards/:id/status', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const targetStatus = req.body?.status === 'blocked' ? 'blocked' : 'active';
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID kartu tidak valid.' });
    }
    await pool.query(
      `UPDATE member_cards 
       SET status = ?, blocked_at = IF(? = 'blocked', NOW(), NULL) 
       WHERE id = ?`,
      [targetStatus, targetStatus, id]
    );
    await logAudit(req, 'UPDATE_CARD_STATUS', 'member_cards', id, { status: targetStatus });
    res.json({
      success: true,
      message: targetStatus === 'blocked' ? 'Kartu RFID berhasil diblokir.' : 'Kartu RFID berhasil diaktifkan kembali.'
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Issue / Link RFID Card to Member
router.post('/member-cards', async (req, res) => {
  try {
    const memberId = Number(req.body?.member_id);
    const cardUid = String(req.body?.card_uid || '').trim();
    if (!memberId || !cardUid) {
      return res.status(400).json({ success: false, message: 'Member dan UID kartu RFID wajib diisi.' });
    }
    const [existing] = await pool.query(
      'SELECT id, member_id, status FROM member_cards WHERE card_uid = ? AND status = "active"',
      [cardUid]
    );
    if (existing.length > 0) {
      return res.status(400).json({
        success: false,
        message: `UID Kartu ${cardUid} sudah aktif digunakan oleh member ID #${existing[0].member_id}.`
      });
    }
    const [info] = await pool.query(
      `INSERT INTO member_cards (member_id, card_uid, status, issued_at, created_at, active_member_id)
       VALUES (?, ?, 'active', NOW(), NOW(), ?)`,
      [memberId, cardUid, memberId]
    );
    await logAudit(req, 'ISSUE_MEMBER_CARD', 'member_cards', info.insertId, { memberId, cardUid });
    res.status(201).json({ success: true, message: 'Kartu RFID berhasil dihubungkan ke member!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Membership Plans CRUD
router.post('/membership-plans', requirePermission('membership_plans', 'create'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    const price = Number(req.body?.price);
    const discountPercent = Math.min(100, Math.max(0, Number(req.body?.discount_percent) || 0));
    const validDays = Math.max(1, Number(req.body?.valid_days) || 30);
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!name || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, message: 'Nama dan harga paket membership wajib diisi dengan benar.' });
    }

    const [info] = await pool.query(
      `INSERT INTO membership_plans (name, price, discount_percent, valid_days, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NOW(), NOW())`,
      [name, price, discountPercent, validDays, isActive]
    );
    await logAudit(req, 'CREATE_MEMBERSHIP_PLAN', 'membership_plans', info.insertId, { name, price, validDays });
    res.status(201).json({ success: true, message: 'Paket membership berhasil ditambahkan!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/membership-plans/:id', requirePermission('membership_plans', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const price = Number(req.body?.price);
    const discountPercent = Math.min(100, Math.max(0, Number(req.body?.discount_percent) || 0));
    const validDays = Math.max(1, Number(req.body?.valid_days) || 30);
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !name || !Number.isFinite(price) || price < 0) {
      return res.status(400).json({ success: false, message: 'Data paket membership tidak lengkap/valid.' });
    }

    await pool.query(
      `UPDATE membership_plans
       SET name = ?, price = ?, discount_percent = ?, valid_days = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [name, price, discountPercent, validDays, isActive, id]
    );
    await logAudit(req, 'UPDATE_MEMBERSHIP_PLAN', 'membership_plans', id, { name, price, validDays, isActive });
    res.json({ success: true, message: 'Paket membership berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/membership-plans/:id', requirePermission('membership_plans', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID paket membership tidak valid.' });
    }
    const meta = await markSoftDeleted('membership_plans', id, req, 'UPDATE membership_plans SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_MEMBERSHIP_PLAN', 'membership_plans', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Paket membership berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/membership-plans/:id/restore', requirePermission('membership_plans', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('membership_plans', id, req, 'UPDATE membership_plans SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_MEMBERSHIP_PLAN', 'membership_plans', id, meta);
    res.json({ success: true, message: 'Paket membership berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/vouchers', requirePermission('vouchers', 'create'), async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const discountType = req.body?.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Number(req.body?.discount_value);
    const minPurchase = Math.max(0, Number(req.body?.min_purchase) || 0);
    const usageLimit = Math.max(1, Number(req.body?.usage_limit) || 100);

    if (!code || !name || !Number.isFinite(discountValue) || discountValue <= 0) {
      return res.status(400).json({ success: false, message: 'Kode, nama, dan nilai diskon voucher wajib valid.' });
    }
    if (discountType === 'percent' && discountValue > 100) {
      return res.status(400).json({ success: false, message: 'Diskon persen maksimal 100%.' });
    }

    const [info] = await pool.query(
      `INSERT INTO vouchers (code, name, discount_type, discount_value, min_purchase, max_discount, valid_from, valid_until, usage_limit, used_count, outlet_id, stackable_with_member, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), DATE_ADD(NOW(), INTERVAL 90 DAY), ?, 0, 1, 1, 1, NOW(), NOW())`,
      [code, name, discountType, discountValue, minPurchase, discountType === 'fixed' ? discountValue : 100000, usageLimit]
    );
    await logAudit(req, 'CREATE_VOUCHER', 'vouchers', info.insertId, { code, discountType, discountValue });
    res.status(201).json({ success: true, message: 'Voucher promo berhasil dibuat!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/vouchers/:id', requirePermission('vouchers', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const discountType = req.body?.discount_type === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Number(req.body?.discount_value);
    const minPurchase = Math.max(0, Number(req.body?.min_purchase) || 0);
    const usageLimit = Math.max(1, Number(req.body?.usage_limit) || 100);
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !code || !name || !Number.isFinite(discountValue) || discountValue <= 0) {
      return res.status(400).json({ success: false, message: 'Data voucher tidak valid.' });
    }
    await pool.query(
      `UPDATE vouchers
       SET code = ?, name = ?, discount_type = ?, discount_value = ?, min_purchase = ?, usage_limit = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [code, name, discountType, discountValue, minPurchase, usageLimit, isActive, id]
    );
    await logAudit(req, 'UPDATE_VOUCHER', 'vouchers', id, { code, name, discountType, discountValue, isActive });
    res.json({ success: true, message: 'Voucher berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/vouchers/:id', requirePermission('vouchers', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID voucher tidak valid.' });
    }
    const meta = await markSoftDeleted('vouchers', id, req, 'UPDATE vouchers SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_VOUCHER', 'vouchers', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Voucher berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/vouchers/:id/restore', requirePermission('vouchers', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('vouchers', id, req, 'UPDATE vouchers SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_VOUCHER', 'vouchers', id, meta);
    res.json({ success: true, message: 'Voucher berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/members/:id', requirePermission('members', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body?.name || req.body?.full_name || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const email = String(req.body?.email || '').trim() || null;
    const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
    if (!Number.isInteger(id) || !name || !phone) {
      return res.status(400).json({ success: false, message: 'Nama dan No. HP member wajib valid.' });
    }
    await pool.query(
      'UPDATE members SET name = ?, phone = ?, email = ?, status = ?, updated_at = NOW() WHERE id = ?',
      [name, phone, email, status, id]
    );
    await logAudit(req, 'UPDATE_MEMBER', 'members', id, { name, phone, status });
    res.json({ success: true, message: 'Data member berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/members/:id', requirePermission('members', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID member tidak valid.' });
    }
    const meta = await markSoftDeleted('members', id, req, "UPDATE members SET status = 'inactive', updated_at = NOW() WHERE id = ?", [id]);
    await logAudit(req, 'SOFT_DELETE_MEMBER', 'members', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Data member berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/members/:id/restore', requirePermission('members', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('members', id, req, "UPDATE members SET status = 'active', updated_at = NOW() WHERE id = ?", [id]);
    await logAudit(req, 'RESTORE_MEMBER', 'members', id, meta);
    res.json({ success: true, message: 'Data member berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Bookings
const ALLOWED_BOOKING_TYPES = new Set(['playdate', 'birthday', 'field_trip', 'corporate', 'other']);

function normalizeBookingType(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'school_trip') return 'field_trip';
  if (s === 'group') return 'playdate';
  return ALLOWED_BOOKING_TYPES.has(s) ? s : 'playdate';
}

function normalizeTimeStr(val, fallback) {
  const s = String(val || '').trim();
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) {
    return s.length === 5 ? `${s}:00` : s;
  }
  return fallback;
}

router.get('/bookings', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawBookings] = await pool.query(`
      SELECT b.*, b.booking_no AS booking_code, b.contact_name AS customer_name, b.contact_phone AS customer_phone,
             b.event_date AS booking_date, b.pax_count AS guest_count,
             p.name AS package_name, p.base_price AS package_price, p.sku AS package_sku,
             o.order_no AS order_no
      FROM bookings b
      LEFT JOIN products p ON b.package_product_id = p.id
      LEFT JOIN orders o ON b.order_id = o.id
      ORDER BY b.event_date DESC, b.id DESC LIMIT 100
    `);
    const enriched = rawBookings.map((b) => {
      const parsed = parseBookingNotes(b.notes);
      const depositAmount = Number(b.deposit_amount) || 0;
      const totalAmount = parsed.totalAmount !== null ? parsed.totalAmount : depositAmount;
      return {
        ...b,
        total_amount: totalAmount,
        total: totalAmount,
        deposit_amount: depositAmount,
        remaining_amount: Math.max(0, totalAmount - depositAmount),
        note_text: parsed.noteText
      };
    });
    const bookings = await enrichAndFilterSoftDeletes('bookings', enriched, { includeDeleted });
    res.json({ success: true, data: bookings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/bookings', requirePermission('bookings', 'create'), async (req, res) => {
  try {
    const contactName = String(req.body?.contact_name || req.body?.customer_name || '').trim();
    const contactPhone = String(req.body?.contact_phone || req.body?.customer_phone || '').trim();
    const contactEmail = String(req.body?.contact_email || '').trim() || null;
    const eventDate = String(req.body?.event_date || req.body?.booking_date || '').trim();
    const startTime = normalizeTimeStr(req.body?.start_time, '10:00:00');
    const endTime = normalizeTimeStr(req.body?.end_time, '13:00:00');
    const rawType = normalizeBookingType(req.body?.booking_type);
    const bookingType = rawType;
    const paxCount = Math.max(1, Math.min(500, Number(req.body?.pax_count || req.body?.guest_count) || 10));
    const packageProductId = req.body?.package_product_id ? Number(req.body.package_product_id) : null;
    const celebrantName = String(req.body?.celebrant_name || '').trim() || null;
    const depositAmount = Math.max(0, Number(req.body?.deposit_amount) || 0);
    const totalAmount = Math.max(depositAmount, Number(req.body?.total_amount ?? req.body?.total) || depositAmount);
    const noteText = String(req.body?.note_text ?? req.body?.notes ?? '').trim();
    const outletId = Number(req.body?.outlet_id || req.user?.outlet_id || 1);

    if (!contactName || !contactPhone || !eventDate) {
      return res.status(400).json({ success: false, message: 'Nama kontak/instansi, No. HP, dan Tanggal Acara wajib diisi.' });
    }

    const bookingNo = 'BKG-' + Date.now().toString().slice(-6);
    const serializedNotes = serializeBookingNotes(totalAmount, noteText);
    const [bInfo] = await pool.query(
      `INSERT INTO bookings (booking_no, outlet_id, booking_type, package_product_id, contact_name, contact_phone, contact_email,
                             event_date, start_time, end_time, pax_count, celebrant_name, notes, status, deposit_amount,
                             created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, NOW(), NOW())`,
      [bookingNo, outletId, bookingType, packageProductId, contactName, contactPhone, contactEmail,
       eventDate, startTime, endTime, paxCount, celebrantName, serializedNotes, depositAmount, req.user.id]
    );
    await logAudit(req, 'CREATE_BOOKING', 'bookings', bInfo.insertId, { bookingNo, bookingType, contactName, eventDate, paxCount, totalAmount, depositAmount });
    res.status(201).json({ success: true, message: `Booking #${bookingNo} berhasil dijadwalkan!` });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/bookings/:id', requirePermission('bookings', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const contactName = String(req.body?.contact_name || req.body?.customer_name || '').trim();
    const contactPhone = String(req.body?.contact_phone || req.body?.customer_phone || '').trim();
    const contactEmail = String(req.body?.contact_email || '').trim() || null;
    const eventDate = String(req.body?.event_date || req.body?.booking_date || '').trim();
    const startTime = normalizeTimeStr(req.body?.start_time, '10:00:00');
    const endTime = normalizeTimeStr(req.body?.end_time, '13:00:00');
    const rawType = normalizeBookingType(req.body?.booking_type);
    const bookingType = rawType;
    const paxCount = Math.max(1, Math.min(500, Number(req.body?.pax_count || req.body?.guest_count) || 10));
    const packageProductId = req.body?.package_product_id ? Number(req.body.package_product_id) : null;
    const celebrantName = String(req.body?.celebrant_name || '').trim() || null;
    const depositAmount = Math.max(0, Number(req.body?.deposit_amount) || 0);
    const totalAmount = Math.max(depositAmount, Number(req.body?.total_amount ?? req.body?.total) || depositAmount);
    const noteText = String(req.body?.note_text ?? req.body?.notes ?? '').trim();
    const status = String(req.body?.status || 'confirmed').toLowerCase();

    if (!Number.isInteger(id) || !contactName || !contactPhone || !eventDate) {
      return res.status(400).json({ success: false, message: 'Data booking tidak valid.' });
    }
    const serializedNotes = serializeBookingNotes(totalAmount, noteText);
    await pool.query(
      `UPDATE bookings
       SET booking_type = ?, package_product_id = ?, contact_name = ?, contact_phone = ?, contact_email = ?,
           event_date = ?, start_time = ?, end_time = ?, pax_count = ?, celebrant_name = ?, notes = ?,
           deposit_amount = ?, status = ?, updated_at = NOW()
       WHERE id = ?`,
      [bookingType, packageProductId, contactName, contactPhone, contactEmail,
       eventDate, startTime, endTime, paxCount, celebrantName, serializedNotes, depositAmount, status, id]
    );
    await logAudit(req, 'UPDATE_BOOKING', 'bookings', id, { bookingType, contactName, eventDate, paxCount, totalAmount, depositAmount, status });
    res.json({ success: true, message: 'Jadwal booking berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/bookings/:id', requirePermission('bookings', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID booking tidak valid.' });
    }
    const meta = await markSoftDeleted('bookings', id, req, "UPDATE bookings SET status = 'cancelled', updated_at = NOW() WHERE id = ?", [id]);
    await logAudit(req, 'SOFT_DELETE_BOOKING', 'bookings', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Jadwal booking berhasil dibatalkan & diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/bookings/:id/restore', requirePermission('bookings', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('bookings', id, req, "UPDATE bookings SET status = 'confirmed', updated_at = NOW() WHERE id = ?", [id]);
    await logAudit(req, 'RESTORE_BOOKING', 'bookings', id, meta);
    res.json({ success: true, message: 'Jadwal booking berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Helper for Daily / All-Time Item Sales Report (Point 8)
async function getItemSalesReport(dateParam) {
  const cleanDate = String(dateParam || '').trim();
  const isSpecificDate = /^\d{4}-\d{2}-\d{2}$/.test(cleanDate);
  const dateClause = isSpecificDate ? 'AND DATE(o.created_at) = ?' : '';
  const params = isSpecificDate ? [cleanDate] : [];

  const [rows] = await pool.query(`
    SELECT
      p.id,
      p.sku,
      p.name,
      p.product_type,
      p.base_price,
      p.is_active,
      bu.code AS unit_code,
      bu.name AS unit_name,
      COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.quantity ELSE 0 END), 0) AS total_qty,
      COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.line_discount ELSE 0 END), 0) AS total_discount,
      COALESCE(SUM(CASE WHEN o.id IS NOT NULL THEN oi.line_total ELSE 0 END), 0) AS total_revenue,
      COUNT(DISTINCT o.id) AS total_orders
    FROM products p
    JOIN business_units bu ON p.business_unit_id = bu.id
    LEFT JOIN order_items oi ON oi.product_id = p.id
    LEFT JOIN orders o ON oi.order_id = o.id AND o.status = 'paid' ${dateClause}
    WHERE p.sku <> 'OT-FEE'
    GROUP BY p.id, p.sku, p.name, p.product_type, p.base_price, p.is_active, bu.code, bu.name
    ORDER BY total_revenue DESC, total_qty DESC, p.business_unit_id ASC, p.base_price ASC
  `, params);

  return rows.map(r => ({
    ...r,
    base_price: Number(r.base_price) || 0,
    total_qty: Number(r.total_qty) || 0,
    total_discount: Number(r.total_discount) || 0,
    total_revenue: Number(r.total_revenue) || 0,
    total_orders: Number(r.total_orders) || 0,
    category_group: (r.product_type === 'fnb' || String(r.unit_code || '').toUpperCase().includes('CAFE') || String(r.unit_name || '').toLowerCase().includes('cafe'))
      ? 'CAFE'
      : 'PLAYGROUND'
  }));
}

// Daily Item Sales Report Endpoint (Point 8)
router.get('/item-sales', async (req, res) => {
  try {
    const rawDate = String(req.query.date || '').trim();
    const effectiveDate = rawDate === 'all'
      ? 'all'
      : (/^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10));
    const items = await getItemSalesReport(effectiveDate);
    res.json({
      success: true,
      data: {
        date: effectiveDate,
        items
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// System data
router.get('/system-data', async (req, res) => {
  try {
    const includeDeleted = req.query.include_deleted === '1';
    const [rawOutlets] = await pool.query('SELECT * FROM outlets ORDER BY id ASC');
    const [rawGates] = await pool.query(`
      SELECT id, outlet_id, code, name, direction, is_active, last_seen_at AS last_heartbeat_at, created_at,
             CASE WHEN api_key_hash IS NOT NULL AND api_key_hash <> '' THEN 1 ELSE 0 END AS has_api_key,
             CASE WHEN is_active = 1 AND last_seen_at IS NOT NULL AND last_seen_at >= DATE_SUB(NOW(), INTERVAL 3 MINUTE) THEN 1 ELSE 0 END AS is_online
      FROM gates
      ORDER BY id ASC
    `);
    const [outlets, gates] = await Promise.all([
      enrichAndFilterSoftDeletes('outlets', rawOutlets, { includeDeleted }),
      enrichAndFilterSoftDeletes('gates', rawGates, { includeDeleted })
    ]);
    const [settings] = await pool.query(
      "SELECT *, setting_key AS key_name, setting_value AS value_json FROM settings WHERE setting_key NOT LIKE 'photo:%' AND setting_key NOT LIKE 'soft_deletes:%' AND setting_key <> 'backup_config' ORDER BY id ASC"
    );
    const [auditLogs] = await pool.query(`
      SELECT al.*, u.name AS user_name, u.email AS user_email
      FROM audit_logs al
      LEFT JOIN users u ON al.user_id = u.id
      ORDER BY al.id DESC LIMIT 50
    `);
    const itemSales = await getItemSalesReport(req.query.date || new Date().toISOString().slice(0, 10));

    res.json({
      success: true,
      data: { outlets, gates, settings, audit_logs: auditLogs, item_sales: itemSales }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/settings', requirePermission('settings', 'update'), async (req, res) => {
  try {
    if (req.body?.key_name) {
      const key = String(req.body.key_name).trim();
      const val = String(req.body.value_json ?? '');
      await pool.query(
        `INSERT INTO settings (setting_key, setting_value, created_at, updated_at)
         VALUES (?, ?, NOW(), NOW())
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
        [key, val]
      );
      await logAudit(req, 'UPDATE_SETTINGS', 'settings', 0, { key, val });
      return res.json({ success: true, message: 'Pengaturan berhasil disimpan!' });
    }
    const items = req.body?.settings;
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Data settings wajib berupa array.' });
    }
    for (const s of items) {
      await pool.query('UPDATE settings SET setting_value = ?, updated_at = NOW() WHERE id = ?', [String(s.setting_value), Number(s.id)]);
    }
    await logAudit(req, 'UPDATE_SETTINGS', 'settings', 0, items);
    res.json({ success: true, message: 'Pengaturan operasional berhasil disimpan!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Runtime flags untuk Kasir, Simulator & Pengaturan Operasional (bisa dibaca semua role terautentikasi)
router.get('/runtime-config', async (req, res) => {
  try {
    const [rows] = await pool.query(
      "SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('payment_qris_mode', 'enable_time_simulator')"
    );
    const map = Object.fromEntries(rows.map(r => [r.setting_key, r.setting_value]));
    res.json({
      success: true,
      data: {
        payment_qris_mode: String(map.payment_qris_mode || 'static').toLowerCase() === 'sandbox' ? 'sandbox' : 'static',
        enable_time_simulator: String(map.enable_time_simulator ?? 'true').toLowerCase() !== 'false'
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Outlets CRUD (/app/system/outlets)
router.post('/outlets', requirePermission('outlets', 'create'), async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const address = String(req.body?.address || '').trim();
    const city = String(req.body?.city || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const timezone = String(req.body?.timezone || 'Asia/Jakarta').trim();
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Kode dan Nama cabang outlet wajib diisi.' });
    }

    const [info] = await pool.query(
      `INSERT INTO outlets (code, name, address, city, phone, timezone, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [code, name, address, city, phone, timezone, isActive]
    );
    await logAudit(req, 'CREATE_OUTLET', 'outlets', info.insertId, { code, name, city });
    res.status(201).json({ success: true, message: 'Cabang outlet baru berhasil ditambahkan!', data: { id: info.insertId } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/outlets/:id', requirePermission('outlets', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const address = String(req.body?.address || '').trim();
    const city = String(req.body?.city || '').trim();
    const phone = String(req.body?.phone || '').trim();
    const timezone = String(req.body?.timezone || 'Asia/Jakarta').trim();
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !code || !name) {
      return res.status(400).json({ success: false, message: 'Data cabang outlet tidak lengkap/valid.' });
    }

    await pool.query(
      `UPDATE outlets
       SET code = ?, name = ?, address = ?, city = ?, phone = ?, timezone = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [code, name, address, city, phone, timezone, isActive, id]
    );
    await logAudit(req, 'UPDATE_OUTLET', 'outlets', id, { code, name, city, isActive });
    res.json({ success: true, message: 'Data cabang outlet berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/outlets/:id', requirePermission('outlets', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID outlet tidak valid.' });
    }
    if (id === 1) {
      return res.status(400).json({ success: false, message: 'Cabang utama (#1) tidak dapat dihapus.' });
    }
    const meta = await markSoftDeleted('outlets', id, req, 'UPDATE outlets SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_OUTLET', 'outlets', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Cabang outlet berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/outlets/:id/restore', requirePermission('outlets', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('outlets', id, req, 'UPDATE outlets SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_OUTLET', 'outlets', id, meta);
    res.json({ success: true, message: 'Cabang outlet berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Gates CRUD & Vendor API Key (/app/gates)
router.post('/gates', requirePermission('gates', 'create'), async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const direction = String(req.body?.direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const outletId = Number(req.body?.outlet_id) || 1;
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!code || !name) {
      return res.status(400).json({ success: false, message: 'Kode dan nama perangkat gate wajib diisi.' });
    }

    const plainKey = `ptg_${crypto.randomBytes(16).toString('hex')}`;
    const [info] = await pool.query(
      `INSERT INTO gates (outlet_id, code, name, direction, api_key_hash, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [outletId, code, name, direction, sha256(plainKey), isActive]
    );
    await logAudit(req, 'CREATE_GATE', 'gates', info.insertId, { code, name, direction });
    res.status(201).json({
      success: true,
      message: 'Perangkat gate berhasil ditambahkan! Simpan API Key di bawah untuk konfigurasi mesin.',
      data: { id: info.insertId, code, name, direction, api_key: plainKey }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/gates/:id', requirePermission('gates', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const direction = String(req.body?.direction || 'IN').toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const isActive = req.body?.is_active === false || req.body?.is_active === 0 ? 0 : 1;

    if (!Number.isInteger(id) || !code || !name) {
      return res.status(400).json({ success: false, message: 'Data perangkat gate tidak valid.' });
    }

    await pool.query(
      `UPDATE gates
       SET code = ?, name = ?, direction = ?, is_active = ?, updated_at = NOW()
       WHERE id = ?`,
      [code, name, direction, isActive, id]
    );
    await logAudit(req, 'UPDATE_GATE', 'gates', id, { code, name, direction, isActive });
    res.json({ success: true, message: 'Data perangkat gate berhasil diperbarui!' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/gates/:id', requirePermission('gates', 'delete'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID gate tidak valid.' });
    }
    const meta = await markSoftDeleted('gates', id, req, 'UPDATE gates SET is_active = 0, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'SOFT_DELETE_GATE', 'gates', id, { deleted_at: meta.deleted_at });
    res.json({ success: true, message: 'Perangkat gate berhasil diarsipkan (soft delete).', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/gates/:id/restore', requirePermission('gates', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const meta = await restoreSoftDeleted('gates', id, req, 'UPDATE gates SET is_active = 1, updated_at = NOW() WHERE id = ?', [id]);
    await logAudit(req, 'RESTORE_GATE', 'gates', id, meta);
    res.json({ success: true, message: 'Perangkat gate berhasil dipulihkan!', data: meta });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/gates/:id/regenerate-key', requirePermission('gates', 'update'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ success: false, message: 'ID gate tidak valid.' });
    }
    const [rows] = await pool.query('SELECT id, code, name FROM gates WHERE id = ? LIMIT 1', [id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Perangkat gate tidak ditemukan.' });
    }

    const plainKey = `ptg_${crypto.randomBytes(16).toString('hex')}`;
    await pool.query('UPDATE gates SET api_key_hash = ?, updated_at = NOW() WHERE id = ?', [sha256(plainKey), id]);
    await logAudit(req, 'REGENERATE_GATE_KEY', 'gates', id, { code: rows[0].code });
    res.json({
      success: true,
      message: `API Key baru untuk ${rows[0].code} berhasil dibuat!`,
      data: { id, code: rows[0].code, name: rows[0].name, api_key: plainKey }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Backup Database (/app/reports/backups)
router.get('/backups', requirePermission('backups', 'read'), async (req, res) => {
  try {
    const [config, logs] = await Promise.all([getBackupConfig(), listBackupLogs(30)]);
    res.json({
      success: true,
      data: {
        config,
        logs,
        smtp_configured: Boolean(process.env.SMTP_USER && process.env.SMTP_PASS)
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.put('/backups/config', requirePermission('backups', 'update'), async (req, res) => {
  try {
    const cfg = await saveBackupConfig(req.body || {});
    await logAudit(req, 'UPDATE_BACKUP_CONFIG', 'settings', 0, cfg);
    res.json({ success: true, message: 'Konfigurasi backup database berhasil disimpan!', data: cfg });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/backups/test-path', requirePermission('backups', 'update'), async (req, res) => {
  try {
    const result = testBackupPath(req.body?.target_dir);
    res.json({
      success: true,
      message: `Folder "${result.resolved_path}" siap digunakan dan dapat ditulisi (writable).`,
      data: result
    });
  } catch (error) {
    res.status(400).json({
      success: false,
      message: `Folder tidak dapat diakses atau ditulisi: ${error.message}`
    });
  }
});

router.post('/backups/run', requirePermission('backups', 'create'), async (req, res) => {
  try {
    const sendEmailFlag = req.body?.send_email !== undefined ? Boolean(req.body.send_email) : null;
    const result = await runDatabaseBackup({ trigger: 'manual', sendEmailOverride: sendEmailFlag });
    await logAudit(req, 'RUN_DATABASE_BACKUP', 'backup_logs', result.id, { filename: result.filename, size_bytes: result.size_bytes });
    res.json({
      success: true,
      message: `Backup database berhasil dibuat (${result.filename})!`,
      data: result
    });
  } catch (error) {
    res.status(500).json({ success: false, message: `Gagal membuat backup: ${error.message}` });
  }
});

router.get('/backups/:id/download', requirePermission('backups', 'read'), async (req, res) => {
  try {
    const row = await getBackupLogById(req.params.id);
    if (!row || row.status !== 'success' || !row.location) {
      return res.status(404).json({ success: false, message: 'Data log backup tidak ditemukan.' });
    }
    if (!fs.existsSync(row.location)) {
      return res.status(404).json({ success: false, message: 'File backup tidak lagi tersedia di folder target.' });
    }
    const fname = path.basename(row.location);
    res.download(row.location, fname);
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
