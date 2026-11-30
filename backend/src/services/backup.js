import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { pool } from '../db_mysql.js';
import { sendEmail, getTargetEmail } from './mailer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_BACKUP_DIR = path.resolve(__dirname, '../../backups');
const BACKUP_CONFIG_KEY = 'backup_config';

const DEFAULT_CONFIG = {
  target_dir: DEFAULT_BACKUP_DIR,
  auto_enabled: false,
  schedule_time: '23:00',
  keep_files: 30,
  send_email: false
};

function sanitizeConfig(raw = {}) {
  const targetDir = String(raw.target_dir || '').trim() || DEFAULT_BACKUP_DIR;
  const timeMatch = String(raw.schedule_time || '').trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  const scheduleTime = timeMatch ? `${timeMatch[1]}:${timeMatch[2]}` : '23:00';
  const keepFiles = Math.min(Math.max(Number(raw.keep_files) || 30, 1), 365);

  return {
    target_dir: path.resolve(targetDir),
    auto_enabled: Boolean(raw.auto_enabled),
    schedule_time: scheduleTime,
    keep_files: keepFiles,
    send_email: Boolean(raw.send_email)
  };
}

export async function getBackupConfig() {
  try {
    const [rows] = await pool.query(
      'SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1',
      [BACKUP_CONFIG_KEY]
    );
    if (rows.length > 0 && rows[0].setting_value) {
      const parsed = typeof rows[0].setting_value === 'string'
        ? JSON.parse(rows[0].setting_value)
        : rows[0].setting_value;
      return sanitizeConfig(parsed);
    }
  } catch (err) {
    console.warn('[BACKUP] Fallback ke konfigurasi default:', err.message);
  }
  return { ...DEFAULT_CONFIG };
}

export async function saveBackupConfig(input = {}) {
  const cfg = sanitizeConfig(input);
  await pool.query(
    `INSERT INTO settings (setting_key, setting_value, created_at, updated_at)
     VALUES (?, ?, NOW(), NOW())
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()`,
    [BACKUP_CONFIG_KEY, JSON.stringify(cfg)]
  );
  return cfg;
}

export function testBackupPath(dirPath) {
  const resolved = path.resolve(String(dirPath || '').trim() || DEFAULT_BACKUP_DIR);
  fs.mkdirSync(resolved, { recursive: true });
  const probeFile = path.join(resolved, `.playtopia-probe-${Date.now()}.tmp`);
  fs.writeFileSync(probeFile, 'ok', 'utf8');
  fs.unlinkSync(probeFile);
  return { ok: true, resolved_path: resolved };
}

function escapeSqlValue(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : 'NULL';
  if (typeof val === 'boolean') return val ? '1' : '0';
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) return 'NULL';
    const iso = val.toISOString().slice(0, 23).replace('T', ' ');
    return `'${iso}'`;
  }
  if (Buffer.isBuffer(val)) {
    return `0x${val.toString('hex')}`;
  }
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  return `'${str
    .replace(/\\/g, '\\\\')
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/'/g, "''")}'`;
}

async function generateSqlDump() {
  const conn = await pool.getConnection();
  try {
    const dbName = process.env.DB_NAME || 'playtopia_id';
    const lines = [
      `-- Playtopia POS Database Snapshot`,
      `-- Database: ${dbName}`,
      `-- Generated At: ${new Date().toISOString()}`,
      `SET FOREIGN_KEY_CHECKS=0;`,
      ''
    ];

    const [tableRows] = await conn.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    const tableNames = tableRows.map(r => Object.values(r)[0]);

    for (const table of tableNames) {
      const [createRes] = await conn.query(`SHOW CREATE TABLE \`${table}\``);
      const createSql = createRes[0]?.['Create Table'];
      lines.push(`-- Table: ${table}`);
      lines.push(`DROP TABLE IF EXISTS \`${table}\`;`);
      if (createSql) {
        lines.push(`${createSql};`);
      }

      const [rows] = await conn.query(`SELECT * FROM \`${table}\``);
      if (rows.length > 0) {
        const cols = Object.keys(rows[0]).map(c => `\`${c}\``).join(', ');
        const chunkSize = 100;
        for (let i = 0; i < rows.length; i += chunkSize) {
          const chunk = rows.slice(i, i + chunkSize);
          const tuples = chunk.map(row => {
            const vals = Object.keys(rows[0]).map(k => escapeSqlValue(row[k])).join(', ');
            return `(${vals})`;
          });
          lines.push(`INSERT INTO \`${table}\` (${cols}) VALUES\n${tuples.join(',\n')};`);
        }
      }
      lines.push('');
    }

    lines.push('SET FOREIGN_KEY_CHECKS=1;', '');
    return lines.join('\n');
  } finally {
    conn.release();
  }
}

function pruneOldBackups(dirPath, keepFiles) {
  try {
    const entries = fs.readdirSync(dirPath)
      .filter(f => f.startsWith('playtopia-backup-') && f.endsWith('.sql.gz'))
      .map(f => {
        const full = path.join(dirPath, f);
        return { name: f, full, mtimeMs: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs);

    for (const old of entries.slice(keepFiles)) {
      fs.unlinkSync(old.full);
    }
  } catch (err) {
    console.warn('[BACKUP] Peringatan cleanup retensi file:', err.message);
  }
}

export async function runDatabaseBackup({ trigger = 'manual', sendEmailOverride = null } = {}) {
  const cfg = await getBackupConfig();
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  const filename = `playtopia-backup-${stamp}.sql.gz`;
  const targetPath = path.join(cfg.target_dir, filename);

  const [logInsert] = await pool.query(
    "INSERT INTO backup_logs (status, location, started_at) VALUES ('running', ?, NOW(3))",
    [targetPath]
  );
  const logId = logInsert.insertId;

  try {
    fs.mkdirSync(cfg.target_dir, { recursive: true });
    const sqlDump = await generateSqlDump();
    const gzBuffer = zlib.gzipSync(Buffer.from(sqlDump, 'utf8'), { level: 6 });
    fs.writeFileSync(targetPath, gzBuffer);

    const sizeBytes = gzBuffer.length;
    await pool.query(
      "UPDATE backup_logs SET status = 'success', location = ?, size_bytes = ?, finished_at = NOW(3) WHERE id = ?",
      [targetPath, sizeBytes, logId]
    );

    pruneOldBackups(cfg.target_dir, cfg.keep_files);

    const shouldSendEmail = sendEmailOverride !== null ? Boolean(sendEmailOverride) : cfg.send_email;
    let emailStatus = null;
    if (shouldSendEmail) {
      if (sizeBytes <= 15 * 1024 * 1024) {
        emailStatus = await sendEmail({
          to: getTargetEmail(),
          subject: `[Playtopia POS] Backup Database (${trigger}) - ${filename}`,
          text: `Backup database Playtopia berhasil dibuat (${(sizeBytes / 1024).toFixed(1)} KB). File terlampir: ${filename}`,
          html: `<p>Backup database <strong>Playtopia POS</strong> berhasil dibuat (${trigger}).</p><ul><li>File: <code>${filename}</code></li><li>Ukuran: ${(sizeBytes / 1024).toFixed(1)} KB</li><li>Lokasi Server: <code>${targetPath}</code></li></ul>`,
          attachments: [{ filename, path: targetPath }]
        });
      } else {
        emailStatus = { success: false, note: 'Ukuran file melebihi batas lampiran 15 MB; tersimpan di folder target.' };
      }
    }

    return {
      id: logId,
      status: 'success',
      filename,
      location: targetPath,
      size_bytes: sizeBytes,
      trigger,
      email_status: emailStatus
    };
  } catch (err) {
    await pool.query(
      "UPDATE backup_logs SET status = 'failed', error = ?, finished_at = NOW(3) WHERE id = ?",
      [String(err.message || 'Gagal membuat backup').slice(0, 1000), logId]
    ).catch(() => {});
    throw err;
  }
}

export async function listBackupLogs(limit = 30) {
  const [rows] = await pool.query(
    'SELECT id, status, location, size_bytes, error, started_at, finished_at FROM backup_logs ORDER BY id DESC LIMIT ?',
    [Math.min(Number(limit) || 30, 100)]
  );
  return rows.map(r => ({
    ...r,
    filename: r.location ? path.basename(r.location) : '-',
    file_exists: r.location ? fs.existsSync(r.location) : false
  }));
}

export async function getBackupLogById(id) {
  const [rows] = await pool.query(
    'SELECT id, status, location, size_bytes, error, started_at, finished_at FROM backup_logs WHERE id = ? LIMIT 1',
    [Number(id)]
  );
  return rows[0] || null;
}
