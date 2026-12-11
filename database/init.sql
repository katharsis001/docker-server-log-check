-- ไฟล์เริ่มต้นฐานข้อมูลอัตโนมัติสำหรับ PostgreSQL Container (/docker-entrypoint-initdb.d/)
SET client_encoding = 'UTF8';

-- 1. ตารางผู้ใช้งาน (users)
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'staff')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. ตารางหมวดหมู่สินค้า (categories)
CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. ตารางสินค้า (products)
CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY,
    sku VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(150) NOT NULL,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    unit VARCHAR(30) NOT NULL DEFAULT 'ชิ้น',
    quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    min_stock INTEGER NOT NULL DEFAULT 5 CHECK (min_stock >= 0),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. ตารางประวัติรับเข้า-เบิกออก (stock_movements)
CREATE TABLE IF NOT EXISTS stock_movements (
    id SERIAL PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    movement_type VARCHAR(10) NOT NULL CHECK (movement_type IN ('IN', 'OUT')),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- บัญชีผู้ใช้เริ่มต้นสำหรับทดสอบ (เข้ารหัส bcrypt เรียบร้อย: admin/admin1234 และ staff01/staff1234)
INSERT INTO users (username, password_hash, role) VALUES
    ('admin', '$2b$10$pe.ENIsU8MJvIIAWJA/Q4OD5jFICa5RWzmTIfJkeQiyhI97rcIu6S', 'admin'),
    ('staff01', '$2b$10$oD3iZ19Nc7lAp.ihLauIkeX8FW8SMA.yAbPuDlB5qcrJlSfZF9B6G', 'staff')
ON CONFLICT (username) DO NOTHING;

-- ข้อมูลหมวดหมู่และสินค้าจำลองเริ่มต้น (100% Synthetic Sample Data)
INSERT INTO categories (name, description) VALUES
    ('เครื่องใช้สำนักงาน', 'กระดาษ ปากกา แฟ้ม และวัสดุสำนักงาน'),
    ('อุปกรณ์คอมพิวเตอร์', 'เมาส์ คีย์บอร์ด สายเชื่อมต่อ และอุปกรณ์เสริม'),
    ('เครื่องดื่มและสวัสดิการ', 'น้ำดื่ม กาแฟ และของใช้ส่วนกลาง')
ON CONFLICT (name) DO NOTHING;

INSERT INTO products (sku, name, category_id, unit, quantity, min_stock) VALUES
    ('OFF-001', 'กระดาษถ่ายเอกสาร A4 80 แกรม', 1, 'รีม', 25, 10),
    ('OFF-002', 'ปากกาลูกลื่นสีน้ำเงิน', 1, 'กล่อง', 3, 5),
    ('IT-001', 'เมาส์ไร้สาย USB', 2, 'ชิ้น', 12, 5),
    ('IT-002', 'สาย HDMI ยาว 2 เมตร', 2, 'เส้น', 2, 5),
    ('DRK-001', 'น้ำดื่มแพ็ค 12 ขวด', 3, 'แพ็ค', 18, 8)
ON CONFLICT (sku) DO NOTHING;
