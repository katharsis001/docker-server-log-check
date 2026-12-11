const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'dev_local_secret_change_in_env';

// Middleware ทำหน้าที่เป็น "ยามตรวจบัตรผ่าน (Token)" ก่อนเข้าใช้งาน API ที่ต้องการความปลอดภัย
function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  // รูปแบบมาตรฐานสากลคือ "Authorization: Bearer <token>"
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน (ไม่พบ Token)'
    });
  }

  const token = authHeader.split(' ')[1];

  try {
    // ตรวจสอบว่า Token ถูกสร้างจากเซิร์ฟเวอร์เราจริง และยังไม่หมดอายุ
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // แนบข้อมูลผู้ใช้ { id, username, role } ไว้ให้ Route ถัดไปใช้งานต่อ
    next();
  } catch (error) {
    return res.status(401).json({
      error: 'Token ไม่ถูกต้องหรือหมดอายุ กรุณาเข้าสู่ระบบใหม่'
    });
  }
}

module.exports = { requireAuth, JWT_SECRET };
