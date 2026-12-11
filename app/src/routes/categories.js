const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

// ทุก Route ในไฟล์นี้ต้องผ่านการ Login (มี Token) ก่อนใช้งาน
router.use(requireAuth);

// GET /api/categories — ดึงรายการหมวดหมู่สินค้าทั้งหมด
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, name, description, created_at FROM categories ORDER BY id ASC'
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Get categories error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถดึงข้อมูลหมวดหมู่ได้' });
  }
});

// POST /api/categories — เพิ่มหมวดหมู่สินค้าใหม่
router.post('/', async (req, res) => {
  const { name, description } = req.body || {};

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'กรุณาระบุชื่อหมวดหมู่' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO categories (name, description)
       VALUES ($1, $2)
       RETURNING id, name, description, created_at`,
      [name.trim(), description ? description.trim() : null]
    );
    res.status(201).json(result.rows[0]);
  } catch (error) {
    // รหัส 23505 ของ PostgreSQL คือข้อมูลซ้ำในคอลัมน์ที่เป็น UNIQUE
    if (error.code === '23505') {
      return res.status(409).json({ error: 'ชื่อหมวดหมู่นี้มีอยู่ในระบบแล้ว' });
    }
    console.error('Create category error:', error.message);
    res.status(500).json({ error: 'ไม่สามารถเพิ่มหมวดหมู่ได้' });
  }
});

module.exports = router;
