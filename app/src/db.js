require('dotenv').config();
const { Pool } = require('pg');

// สร้าง Connection Pool สำหรับจัดการการเชื่อมต่อกับ PostgreSQL
// ข้อดีของ Pool คือเปิดช่องเชื่อมต่อรอไว้ใช้ซ้ำได้ ไม่ต้องเสียเวลาต่อใหม่ทุกครั้งที่มีคนเรียก API
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME || 'stock_in_out_db',
});

module.exports = pool;
