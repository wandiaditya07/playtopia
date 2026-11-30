import { pool } from '../db_mysql.js';

const SETTING_PREFIX = 'soft_deletes:';
const columnSupportCache = new Map();

async function tableHasNativeDeletedAt(tableName) {
  if (columnSupportCache.has(tableName)) {
    return columnSupportCache.get(tableName);
  }
  try {
    const [cols] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE 'deleted_at'`);
    const exists = cols.length > 0;
    columnSupportCache.set(tableName, exists);
    return exists;
  } catch {
    return false;
  }
}

export async function getSoftDeleteMap(tableName) {
  try {
    const [rows] = await pool.query(
      'SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1',
      [`${SETTING_PREFIX}${tableName}`]
    );
    if (rows.length === 0 || !rows[0].setting_value) return {};
    const parsed = typeof rows[0].setting_value === 'string'
      ? JSON.parse(rows[0].setting_value)
      : rows[0].setting_value;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function saveSoftDeleteMap(tableName, map) {
  await pool.query(
    `INSERT INTO settings (setting_key, setting_value, created_at, updated_at)
     VALUES (?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
    [`${SETTING_PREFIX}${tableName}`, JSON.stringify(map || {})]
  );
}

export async function enrichAndFilterSoftDeletes(tableName, rows, { includeDeleted = false } = {}) {
  const map = await getSoftDeleteMap(tableName);
  const enriched = (rows || []).map(row => {
    const meta = map[String(row.id)];
    const nativeDeletedAt = row.deleted_at || null;
    const deletedAt = nativeDeletedAt || meta?.deleted_at || null;
    return {
      ...row,
      deleted_at: deletedAt,
      deleted_by_name: meta?.deleted_by_name || null,
      is_deleted: Boolean(deletedAt)
    };
  });

  if (includeDeleted) return enriched;
  return enriched.filter(r => !r.is_deleted);
}

export async function markSoftDeleted(tableName, id, req, inactiveUpdateSql, inactiveParams = []) {
  const cleanId = Number(id);
  const nowIso = new Date().toISOString();

  if (inactiveUpdateSql) {
    await pool.query(inactiveUpdateSql, inactiveParams);
  }

  const hasNative = await tableHasNativeDeletedAt(tableName);
  if (hasNative) {
    await pool.query(`UPDATE \`${tableName}\` SET deleted_at = NOW() WHERE id = ?`, [cleanId]).catch(() => {});
  }

  const map = await getSoftDeleteMap(tableName);
  map[String(cleanId)] = {
    deleted_at: nowIso,
    deleted_by: req?.user?.id || null,
    deleted_by_name: req?.user?.name || 'System'
  };
  await saveSoftDeleteMap(tableName, map);

  return { id: cleanId, deleted_at: nowIso };
}

export async function restoreSoftDeleted(tableName, id, req, activeUpdateSql, activeParams = []) {
  const cleanId = Number(id);

  if (activeUpdateSql) {
    await pool.query(activeUpdateSql, activeParams);
  }

  const hasNative = await tableHasNativeDeletedAt(tableName);
  if (hasNative) {
    await pool.query(`UPDATE \`${tableName}\` SET deleted_at = NULL WHERE id = ?`, [cleanId]).catch(() => {});
  }

  const map = await getSoftDeleteMap(tableName);
  if (map[String(cleanId)]) {
    delete map[String(cleanId)];
    await saveSoftDeleteMap(tableName, map);
  }

  return { id: cleanId, restored_at: new Date().toISOString(), restored_by: req?.user?.name || 'System' };
}
