const MAX_PHOTO_LENGTH = 2 * 1024 * 1024; // ~1.5-2MB base64 ceiling

/**
 * Validate and normalize compressed image data URL (JPEG/PNG/WEBP base64).
 */
export function normalizePhotoData(raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return '';
  }
  if (val.length > MAX_PHOTO_LENGTH) {
    return '';
  }
  return val;
}

export function normalizePhoneKey(phone) {
  return String(phone || '').replace(/[^\d+]/g, '').trim();
}

export function photoKeyForPhone(phone) {
  const clean = normalizePhoneKey(phone);
  return clean ? `photo:${clean}`.slice(0, 78) : '';
}

function extractPhotoFromSetting(rawVal) {
  if (!rawVal) return '';
  if (typeof rawVal === 'object') {
    return String(rawVal.photo_url || '');
  }
  try {
    const parsed = JSON.parse(rawVal);
    return String(parsed?.photo_url || '');
  } catch {
    return '';
  }
}

export async function savePhotoByPhone(db, phone, rawPhoto) {
  const key = photoKeyForPhone(phone);
  const validPhoto = normalizePhotoData(rawPhoto);
  if (!key || !validPhoto) return '';

  const payload = JSON.stringify({ photo_url: validPhoto });
  const [existing] = await db.query(
    'SELECT id FROM settings WHERE setting_key = ? LIMIT 1',
    [key]
  );

  if (existing.length > 0) {
    await db.query(
      'UPDATE settings SET setting_value = ?, updated_at = NOW() WHERE id = ?',
      [payload, existing[0].id]
    );
  } else {
    await db.query(
      'INSERT INTO settings (outlet_id, setting_key, setting_value, updated_at) VALUES (1, ?, ?, NOW())',
      [key, payload]
    );
  }
  return validPhoto;
}

export async function getPhotoByPhone(db, phone) {
  const key = photoKeyForPhone(phone);
  if (!key) return '';
  const [rows] = await db.query(
    'SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1',
    [key]
  );
  return rows.length > 0 ? extractPhotoFromSetting(rows[0].setting_value) : '';
}

export async function getPhotosByPhones(db, phones = []) {
  const keys = [...new Set((phones || []).map(photoKeyForPhone).filter(Boolean))];
  const map = new Map();
  if (keys.length === 0) return map;

  const placeholders = keys.map(() => '?').join(', ');
  const [rows] = await db.query(
    `SELECT setting_key, setting_value FROM settings WHERE setting_key IN (${placeholders})`,
    keys
  );

  for (const r of rows) {
    const cleanPhone = String(r.setting_key || '').replace(/^photo:/, '');
    const photo = extractPhotoFromSetting(r.setting_value);
    if (cleanPhone && photo) {
      map.set(cleanPhone, photo);
    }
  }
  return map;
}
