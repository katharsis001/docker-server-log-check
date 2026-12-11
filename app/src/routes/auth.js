const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireAuth, JWT_SECRET } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/login — ตรวจสอบชื่อผู้ใช้และรหัสผ่าน แล้วออก JWT Token
router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({
      error: 'กรุณากรอกชื่อผู้ใช้และรหัสผ่านให้ครบถ้วน'
    });
  }

  try {
    // ใช้ Parameterized Query ($1) ป้องกันการโจมตีแบบ SQL Injection
    const result = await pool.query(
      'SELECT id, username, password_hash, role FROM users WHERE username = $1',
      [username.trim()]
    );

    const user = result.rows[0];

    // ถ้าไม่พบผู้ใช้ หรือรหัสผ่านไม่ตรงกับ Hash ให้ตอบ 401 เหมือนกัน (เพื่อไม่ให้ผู้ไม่หวังดีเดาชื่อผู้ใช้ได้)
    // Status 401 นี้จะถูกนำไปใช้วิเคราะห์ Log จับการสุ่มรหัสผ่านในโปรเจกต์ที่ 2 ด้วย!
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({
        error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
      });
    }

    // สร้าง JWT Token อายุ 8 ชั่วโมง ส่งกลับให้ฝั่งหน้าเว็บ (หรือแอปมือถือในโปรเจกต์ที่ 6) เก็บไว้ใช้
    const payload = {
      id: user.id,
      username: user.username,
      role: user.role
    };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '8h' });

    res.json({
      message: 'เข้าสู่ระบบสำเร็จ',
      token,
      user: payload
    });
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({
      error: 'เกิดข้อผิดพลาดฝั่งเซิร์ฟเวอร์ระหว่างเข้าสู่ระบบ'
    });
  }
});

// GET /api/auth/me — ทดสอบดึงข้อมูลผู้ใช้ปัจจุบันจาก Token
router.get('/me', requireAuth, (req, res) => {
  res.json({
    user: req.user
  });
});

module.exports = router;
