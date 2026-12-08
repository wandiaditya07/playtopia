import express from 'express';
import { pool } from '../db_mysql.js';
import { enrichAndFilterSoftDeletes } from '../services/softDelete.js';

const router = express.Router();

// GET all products + active business units from MySQL playtopia_id
router.get('/', async (req, res) => {
  try {
    const { category } = req.query;
    let query = `
      SELECT 
        p.id,
        p.business_unit_id,
        p.sku as code,
        p.name,
        bu.code as category,
        bu.name as unit_name,
        p.product_type,
        p.base_price as price,
        p.play_minutes as duration_minutes,
        p.covers_children,
        p.is_open_play,
        p.max_reentry,
        p.tolerance_minutes,
        CONCAT(
          CASE 
            WHEN p.is_open_play = 1 THEN 'Bermain seharian sepuasnya tanpa batas waktu'
            WHEN p.play_minutes IS NOT NULL THEN CONCAT('Durasi ', p.play_minutes, ' Menit + Toleransi ', COALESCE(p.tolerance_minutes, 10), ' Menit, Maksimal ', COALESCE(p.max_reentry, 2), 'x Keluar')
            ELSE CONCAT('Item ', bu.name)
          END
        ) as description,
        p.is_active
      FROM products p
      JOIN business_units bu ON p.business_unit_id = bu.id
      WHERE p.is_active = 1 AND bu.is_active = 1 AND p.sku <> 'OT-FEE'
    `;
    const params = [];

    if (category && category !== 'ALL') {
      query += ' AND bu.code = ?';
      params.push(category);
    }
    query += ' ORDER BY bu.id ASC, p.base_price ASC';

    const [rawRows] = await pool.query(query, params);
    const rows = await enrichAndFilterSoftDeletes('products', rawRows);
    const [rawUnits] = await pool.query('SELECT id, code, name, is_active FROM business_units WHERE is_active = 1 ORDER BY id ASC');
    const units = await enrichAndFilterSoftDeletes('business_units', rawUnits);

    res.json({ success: true, data: rows, units });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
