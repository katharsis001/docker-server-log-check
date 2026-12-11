const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// ทุก Route ของสินค้าต้อง Login ก่อนใช้งาน
router.use(requireAuth);

// GET /api/products — ดึงรายการสินค้าทั้งหมด (รองรับค้นหา ?search=... และกรองของใกล้หมด ?lowStock=true)
router.get('/', async (req, res) => {
  const { search, lowStock } = req.query;

  try {
    const conditions = [];
    const values = [];

    // ค้นหาจากรหัส SKU หรือชื่อสินค้า แบบไม่สนตัวพิมพ์เล็ก-ใหญ่ (ILIKE)
    if (search && search.trim()) {
      values.push(`%${search.trim()}%`);
      conditions.push(`(p.sku ILIKE $${values.length} OR p.name ILIKE $${values.length})`);
    }

    // กรองเฉพาะสินค้าที่ยอดคงเหลือต่ำกว่าหรือเท่ากับเกณฑ์ขั้นต่ำ
    if (lowStock === 'true') {
      conditions.push('p.quantity <= p.min_stock');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const query = `
      SELECT
        p.id,
        p.sku,
        p.name,
        p.category_id,
        c.name AS category_name,
        p.unit,
        p.quantity,
        p.min_stock,
        (p.quantity <= p.min_stock) AS is_low_stock,
        p.updated_at
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      ${whereClause}
      ORDER BY p.id ASC
    `;

    const result = await pool.query(query, values);
    res.json(result.rows);
  } catch (error) {
    console.error('Get products error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลสินค้าได้' });
  }
});

// GET /api/products/low-stock — ดึงรายการแจ้งเตือนสินค้าที่สต็อกต่ำกว่าเกณฑ์โดยเฉพาะ
router.get('/low-stock', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         p.id,
         p.sku,
         p.name,
         c.name AS category_name,
         p.unit,
         p.quantity,
         p.min_stock
       FROM products p
       LEFT JOIN categories c ON p.category_id = c.id
       WHERE p.quantity <= p.min_stock
       ORDER BY p.quantity ASC`
    );

    res.json({
      alert_count: result.rows.length,
      items: result.rows
    });
  } catch (error) {
    console.error('Low stock alert error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลแจ้งเตือนสต็อกต่ำได้' });
  }
});

// POST /api/products — เพิ่มรายการสินค้าใหม่ (Create)
router.post('/', async (req, res) => {
  const { sku, name, category_id, unit, quantity = 0, min_stock = 5 } = req.body || {};

  if (!sku || !sku.trim() || !name || !name.trim()) {
    return res.status(400).json({ error: 'กรุณาระบุรหัสสินค้า (SKU) และชื่อสินค้า' });
  }

  const initialQty = Number(quantity);
  const minStockNum = Number(min_stock);

  if (Number.isNaN(initialQty) || initialQty < 0 || Number.isNaN(minStockNum) || minStockNum < 0) {
    return res.status(400).json({ error: 'จำนวนคงเหลือและเกณฑ์ขั้นต่ำต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO products (sku, name, category_id, unit, quantity, min_stock)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [
        sku.trim().toUpperCase(),
        name.trim(),
        category_id ? Number(category_id) : null,
        unit && unit.trim() ? unit.trim() : 'ชิ้น',
        initialQty,
        minStockNum
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'รหัสสินค้า (SKU) นี้มีอยู่ในระบบแล้ว' });
    }
    console.error('Create product error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถเพิ่มสินค้าได้' });
  }
});

// PUT /api/products/:id — แก้ไขรายละเอียดสินค้าและเกณฑ์แจ้งเตือนขั้นต่ำ (Update)
// หมายเหตุ: การปรับยอดคงเหลือ (quantity) จะบังคับให้ทำผ่านระบบรับเข้า-เบิกออก เพื่อเก็บประวัติทุกครั้ง
router.put('/:id', async (req, res) => {
  const productId = Number(req.params.id);
  const { sku, name, category_id, unit, min_stock } = req.body || {};

  if (!sku || !sku.trim() || !name || !name.trim()) {
    return res.status(400).json({ error: 'กรุณาระบุรหัสสินค้า (SKU) และชื่อสินค้า' });
  }

  const minStockNum = Number(min_stock);
  if (Number.isNaN(minStockNum) || minStockNum < 0) {
    return res.status(400).json({ error: 'เกณฑ์ขั้นต่ำ (min_stock) ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป' });
  }

  try {
    const result = await pool.query(
      `UPDATE products
       SET sku = $1,
           name = $2,
           category_id = $3,
           unit = $4,
           min_stock = $5,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $6
       RETURNING *`,
      [
        sku.trim().toUpperCase(),
        name.trim(),
        category_id ? Number(category_id) : null,
        unit && unit.trim() ? unit.trim() : 'ชิ้น',
        minStockNum,
        productId
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'ไม่พบสินค้าที่ต้องการแก้ไข' });
    }

    res.json(result.rows[0]);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'รหัสสินค้า (SKU) นี้ซ้ำกับสินค้าอื่นในระบบ' });
    }
    console.error('Update product error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถแก้ไขข้อมูลสินค้าได้' });
  }
});

// DELETE /api/products/:id — ลบรายการสินค้า (Delete)
router.delete('/:id', async (req, res) => {
  const productId = Number(req.params.id);

  try {
    const result = await pool.query(
      'DELETE FROM products WHERE id = $1 RETURNING id, sku, name',
      [productId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'ไม่พบสินค้าที่ต้องการลบ' });
    }

    res.json({
      message: 'ลบสินค้าสำเร็จ',
      deleted: result.rows[0]
    });
  } catch (error) {
    console.error('Delete product error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถลบสินค้าได้' });
  }
});

module.exports = router;
