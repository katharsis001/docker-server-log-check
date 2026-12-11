// 1. โหลดค่าตัวแปรจากไฟล์ .env เข้ามาใน process.env
require('dotenv').config();

const path = require('path');
const express = require('express');
const pool = require('./db');
const authRoutes = require('./routes/auth');
const categoryRoutes = require('./routes/categories');
const productRoutes = require('./routes/products');
const movementRoutes = require('./routes/movements');

const app = express();
const PORT = process.env.PORT || 3000;

// บอกให้ Express เชื่อถือ Header (เช่น X-Forwarded-For) ที่ส่งต่อมาจาก Nginx Reverse Proxy 1 ชั้น
app.set('trust proxy', 1);

// 2. Middleware พื้นฐาน: ให้ Express อ่านข้อมูลรูปแบบ JSON ที่ส่งมาจากฝั่งหน้าเว็บหรือแอปได้
app.use(express.json());

// 3. เตรียมเสิร์ฟไฟล์หน้าเว็บ (HTML/CSS/JS) จากโฟลเดอร์ public (จะสร้างในขั้นถัดไป)
app.use(express.static(path.join(__dirname, '..', 'public')));

// 4. Route เช็กสถานะเซิร์ฟเวอร์และการเชื่อมต่อฐานข้อมูล PostgreSQL (Health Check)
app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT NOW() AS db_time, (SELECT COUNT(*)::int FROM products) AS product_count'
    );

    res.json({
      status: 'ok',
      message: 'Stock In-Out API & PostgreSQL connected!',
      database: result.rows[0]
    });
  } catch (error) {
    console.error('Database connection error:', error.message);
    res.status(500).json({
      status: 'error',
      message: 'เชื่อมต่อฐานข้อมูลไม่สำเร็จ กรุณาเช็กค่าในไฟล์ .env',
      detail: error.message
    });
  }
});

// 5. เชื่อมต่อ Routes ระบบยืนยันตัวตน หมวดหมู่ สินค้า และประวัติรับเข้า-เบิกออก
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/movements', movementRoutes);

// 6. สั่งให้เซิร์ฟเวอร์เริ่มทำงานที่พอร์ตที่กำหนด
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
