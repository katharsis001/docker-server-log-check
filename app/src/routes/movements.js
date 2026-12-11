const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// ทุกการดูประวัติหรือรับเข้า-เบิกออก ต้อง Login ก่อนเสมอ (เพื่อระบุตัวผู้ทำรายการจาก req.user.id)
router.use(requireAuth);

// GET /api/movements — ดึงประวัติการรับเข้า-เบิกออกล่าสุด (รองรับกรองตาม ?product_id=...)
router.get('/', async (req, res) => {
  const { product_id } = req.query;

  try {
    const values = [];
    let whereClause = '';

    if (product_id) {
      values.push(Number(product_id));
      whereClause = 'WHERE m.product_id = $1';
    }

    const result = await pool.query(
      `SELECT
         m.id,
         m.product_id,
         p.sku,
         p.name AS product_name,
         p.unit,
         m.movement_type,
         m.quantity,
         m.note,
         u.username AS performed_by,
         m.created_at
       FROM stock_movements m
       JOIN products p ON m.product_id = p.id
       LEFT JOIN users u ON m.user_id = u.id
       ${whereClause}
       ORDER BY m.created_at DESC, m.id DESC
       LIMIT 50`,
      values
    );

    res.json(result.rows);
  } catch (error) {
    console.error('Get movements error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถดึงประวัติรับเข้า-เบิกออกได้' });
  }
});

// POST /api/movements — บันทึกรับเข้า (IN) หรือ เบิกออก (OUT) ด้วย Database Transaction
router.post('/', async (req, res) => {
  const { product_id, movement_type, quantity, note } = req.body || {};

  const prodId = Number(product_id);
  const type = typeof movement_type === 'string' ? movement_type.trim().toUpperCase() : '';
  const qty = Number(quantity);

  if (!prodId || !['IN', 'OUT'].includes(type)) {
    return res.status(400).json({
      error: 'กรุณาระบุรหัสสินค้า (product_id) และประเภทรายการเป็น IN หรือ OUT'
    });
  }

  if (!Number.isInteger(qty) || qty <= 0) {
    return res.status(400).json({
      error: 'จำนวนที่รับเข้าหรือเบิกออกต้องเป็นจำนวนเต็มบวก (มากกว่า 0)'
    });
  }

  // ขอ Connection เฉพาะกิจจาก Pool เพื่อรันคำสั่งแบบ Transaction
  const client = await pool.connect();

  try {
    // 1. เริ่มต้น Transaction: คำสั่งหลังจากนี้ต้องสำเร็จทั้งหมด ถ้าพังกลางคันจะยกเลิกทั้งหมด
    await client.query('BEGIN');

    // 2. ดึงยอดปัจจุบันของสินค้า พร้อมใช้ FOR UPDATE ล็อกแถวชั่วคราว (กันคนกดเบิกซ้อนพร้อมกัน)
    const productResult = await client.query(
      'SELECT id, sku, name, quantity, min_stock FROM products WHERE id = $1 FOR UPDATE',
      [prodId]
    );

    if (productResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'ไม่พบสินค้านี้ในระบบ' });
    }

    const product = productResult.rows[0];

    // 3. กรณีเบิกออก (OUT) ต้องเช็กว่ามีของพอให้เบิกไหม (ห้ามสต็อกติดลบ!)
    if (type === 'OUT' && product.quantity < qty) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: `ยอดคงเหลือไม่พอเบิก (มีอยู่ ${product.quantity} ต้องการเบิก ${qty})`
      });
    }

    // 4. คำนวณและอัปเดตยอดคงเหลือใหม่ในตาราง products
    const newQuantity = type === 'IN' ? product.quantity + qty : product.quantity - qty;

    await client.query(
      `UPDATE products
       SET quantity = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [newQuantity, prodId]
    );

    // 5. บันทึกประวัติการทำรายการลงตาราง stock_movements พร้อมระบุผู้ทำรายการ (req.user.id)
    const movementResult = await client.query(
      `INSERT INTO stock_movements (product_id, user_id, movement_type, quantity, note)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [prodId, req.user.id, type, qty, note ? note.trim() : null]
    );

    // 6. ยืนยันการบันทึกข้อมูลทั้ง 2 ตารางพร้อมกัน
    await client.query('COMMIT');

    res.status(201).json({
      message: type === 'IN' ? 'บันทึกรับสินค้าเข้าคลังสำเร็จ' : 'บันทึกเบิกสินค้าออกจากคลังสำเร็จ',
      movement: movementResult.rows[0],
      product: {
        id: product.id,
        sku: product.sku,
        name: product.name,
        previous_quantity: product.quantity,
        new_quantity: newQuantity,
        min_stock: product.min_stock,
        is_low_stock: newQuantity <= product.min_stock
      }
    });
  } catch (error) {
    // หากเกิดข้อผิดพลาดใดๆ ให้ย้อนค่ากลับ (Rollback) เพื่อไม่ให้ยอดสต็อกเพี้ยน
    await client.query('ROLLBACK');
    console.error('Stock movement error:', error.message);
    res.status(500).json({ error: 'เกิดข้อผิดพลาดในการบันทึกสต็อก ระบบยกเลิกรายการอัตโนมัติแล้ว' });
  } finally {
    // คืน Connection กลับเข้า Pool เสมอ ไม่ว่าจะสำเร็จหรือเกิด Error
    client.release();
  }
});

module.exports = router;
