# docker-server-log-check

ระบบจำลองสถาปัตยกรรมเซิร์ฟเวอร์แบบแยก Container (**Nginx Reverse Proxy + Node.js Web App + PostgreSQL**) ด้วย **Docker Compose** พร้อมระบบจำกัดความถี่ป้องกันการสุ่มรหัสผ่าน (**Rate Limiting**) และสคริปต์ **Python** วิเคราะห์ไฟล์ Log เพื่อตรวจจับผู้บุกรุกอัตโนมัติ

> **ความเชื่อมโยงในชุดพอร์ตโฟลิโอ:** โปรเจกต์นี้ต่อยอดโดยตรงจากเว็บเช็กสต็อก [stock-in-out-web](https://github.com/katharsis001/stock-in-out-web) โดยนำมาจัดวางบนสถาปัตยกรรม Container มาตรฐานสาย **Cloud, DevOps & Network Security**

---

## สถาปัตยกรรมระบบ (System Architecture)

```mermaid
flowchart LR
    Client["ผู้ใช้งาน / Traffic Simulator"] -->|"HTTP Port 8080"| Nginx["Nginx Reverse Proxy (Rate Limit 5r/m)"]
    
    subgraph DockerNet["Docker Private Network (app_net)"]
        Nginx -->|"Port 3000"| Web["Node.js + Express (USER node)"]
        Web -->|"Port 5432"| DB[("PostgreSQL 16 (Auto-init SQL)")]
    end

    Nginx -->|"Bind Mount"| LogFile["logs/nginx/access.log"]
    LogFile -->|"Regex Parsing"| Analyzer["Python Log Analyzer"]
    Analyzer -->|"Export"| Report["reports/security_report.md"]
```

---

## ฟีเจอร์หลัก (Key Features)

1. **แยก 3 Containers ในเครือข่ายส่วนตัว (Network Isolation):**
   - `nginx` เป็นประตูทางเข้าเดียวที่เปิดพอร์ต `8080` สู่ภายนอก
   - `web` (Node.js) และ `db` (PostgreSQL) ซ่อนอยู่ในเครือข่ายภายใน `app_net` ไม่เปิดพอร์ตออกนอกเครื่องโดยตรง ป้องกันการยิงข้ามด่านตรวจ
2. **Container Hardening & Auto-Provisioning:**
   - `app/Dockerfile` ใช้ `node:22-alpine` ขนาดเล็ก และรันด้วยสิทธิ์ผู้ใช้ทั่วไป (`USER node`) แทน `root`
   - `database/init.sql` สร้างตารางฐานข้อมูล ข้อมูลจำลอง และบัญชีทดสอบแบบ Hash รหัสผ่านให้อัตโนมัติทันทีที่เปิดระบบ พร้อม `healthcheck` รอฐานข้อมูลพร้อมก่อนเริ่มเว็บ
3. **ป้องกัน Brute-force ด้วย Nginx Rate Limit:**
   - กำหนด `limit_req_zone` เฉพาะช่องทาง `POST /api/auth/login` ที่อัตราเฉลี่ย **5 ครั้ง/นาทีต่อ IP** (`burst=3 nodelay`)
   - หากยิงรัวเกินกำหนด Nginx จะตัดบล็อกด้วยรหัส **`429 Too Many Requests`** ทันทีก่อนถึงตัวแอปพลิเคชัน โดยไม่กระทบผู้ใช้งานปกติจาก IP อื่น
4. **สคริปต์ตรวจจับผู้บุกรุกจากไฟล์ Log (`scripts/analyze_logs.py`):**
   - แยกโครงสร้าง Nginx Access Log ด้วย Regular Expression (ใช้ Python Standard Library ล้วน ไม่ต้องติดตั้งแพ็กเกจภายนอก)
   - จัดระดับความเสี่ยงแยกระหว่าง **`CRITICAL`** (สุ่มรหัสผ่านรัว / โดนบล็อก `429`), **`LOW`** (พนักงานเผลอพิมพ์รหัสผิดเล็กน้อย — ลด False Positive), และ **`NORMAL`**
   - สร้างรายงานสรุปผลเป็นตาราง Markdown อัตโนมัติที่ [reports/security_report.md](reports/security_report.md)

---

## โครงสร้างโปรเจกต์ (Project Structure)

```text
docker-server-log-check/
├── app/                        # โค้ดแอปพลิเคชันจาก stock-in-out-web
│   ├── Dockerfile              # ใบสั่งสร้าง Image ของ Web App (Non-root user)
│   ├── .dockerignore
│   ├── package.json
│   ├── public/                 # หน้าเว็บ Frontend (HTML/CSS/JS)
│   └── src/                    # Backend REST API (Express + PostgreSQL)
├── database/
│   └── init.sql                # สคริปต์สร้างตารางและข้อมูลเริ่มต้นอัตโนมัติใน Container
├── nginx/
│   └── nginx.conf              # ตั้งค่า Reverse Proxy, Security Headers และ Rate Limit
├── scripts/
│   ├── simulate_traffic.py     # สคริปต์จำลองการใช้งานปกติและการสุ่มรหัสผ่านบน localhost
│   └── analyze_logs.py         # สคริปต์อ่าน Log จับ IP ต้องสงสัยและสร้างรายงานสรุป
├── sample_logs/
│   └── sample_access.log       # ตัวอย่างไฟล์ Log สำหรับทดสอบสคริปต์วิเคราะห์โดยไม่ต้องรัน Docker
├── reports/
│   └── security_report.md      # ตัวอย่างรายงานผลการตรวจจับความปลอดภัยที่สร้างจากสคริปต์
├── logs/nginx/                 # โฟลเดอร์รับไฟล์ access.log / error.log สดจาก Nginx Container
├── docker-compose.yml          # ไฟล์จัดการทั้ง 3 Containers เครือข่าย และ Volume
├── .env.example
└── README.md
```

---

## วิธีติดตั้งและรันทดสอบ (Installation & Usage)

### สิ่งที่ต้องมีในเครื่อง (Prerequisites)
- **Docker Desktop** (พร้อม `docker compose`)
- **Python 3.10+** *(ใช้เฉพาะ Standard Library ไม่ต้อง `pip install` เพิ่ม)*

### 1. ตั้งค่าไฟล์ `.env` และเปิดระบบทั้ง 3 Containers
```bash
git clone https://github.com/katharsis001/docker-server-log-check.git
cd docker-server-log-check

# คัดลอกไฟล์ตั้งค่าเริ่มต้น (สามารถแก้รหัสผ่านใน .env ได้ตามต้องการ)
cp .env.example .env

# สร้างและรันทั้ง 3 Containers เบื้องหลัง
docker compose up -d --build
docker compose ps
```
เปิดเบราว์เซอร์เข้าใช้งานเว็บผ่านด่าน Nginx ได้ที่ **http://localhost:8080**
- บัญชีทดสอบ: `admin` / `admin1234` หรือ `staff01` / `staff1234`

### 2. จำลองเหตุการณ์สุ่มรหัสผ่าน (Brute-force Simulation)
รันสคริปต์จำลองทราฟฟิกเข้าสู่ `http://localhost:8080/api/auth/login`:
```bash
python scripts/simulate_traffic.py
```
จะสังเกตเห็นว่า IP ผู้โจมตีจำลองจะได้รับรหัส `401` ในช่วงแรก และถูก Nginx ตัดบล็อกเป็นรหัส `429` ทันทีเมื่อยิงถี่เกินกำหนด ในขณะที่ IP พนักงานปกติยังเข้าสู่ระบบได้ (`200 OK`)

### 3. รันสคริปต์วิเคราะห์ไฟล์ Log และสร้างรายงานสรุป
```bash
# วิเคราะห์จากไฟล์ Log สดที่ Nginx บันทึกจริง
python scripts/analyze_logs.py

# (ทางเลือก) ทดสอบวิเคราะห์จากไฟล์ Log ตัวอย่างที่แนบมากับโปรเจกต์โดยไม่ต้องเปิด Docker
python scripts/analyze_logs.py --log sample_logs/sample_access.log --threshold 4
```
ผลลัพธ์จะแสดงบนหน้าจอ Terminal และสร้างไฟล์รายงานฉบับเต็มไว้ที่ `reports/security_report.md`

### 4. การปิดระบบเมื่อเลิกทดสอบ
```bash
docker compose down
```
*(และหากต้องการปิด Docker Engine บน Windows เพื่อคืนหน่วยความจำ สามารถกด Quit Docker Desktop ได้เลย)*

---

## ที่มาของข้อมูล หลักจริยธรรม และกฎหมายคอมพิวเตอร์ (Ethics & Data Provenance)

- **การจำกัดขอบเขตการทดสอบ (Authorized Local Testing Only):** สคริปต์ `scripts/simulate_traffic.py` ถูกเขียนให้ส่งคำขอไปยัง `http://localhost:8080` (ระบบจำลองภายในเครื่องของผู้พัฒนาเอง) เท่านั้น ห้ามและไม่สามารถนำไปใช้โจมตีระบบภายนอก เพื่อให้เป็นไปตามหลักจริยธรรมด้านความมั่นคงปลอดภัยไซเบอร์และ พ.ร.บ. ว่าด้วยการกระทำความผิดเกี่ยวกับคอมพิวเตอร์
- **หมายเลข IP มาตรฐานสำหรับงานทดสอบ (RFC 5737):** หมายเลข IP ที่ใช้จำลองในไฟล์ทดสอบและ `sample_logs/sample_access.log` (`192.0.2.0/24`, `198.51.100.0/24`, และ `203.0.113.0/24`) เป็นชุดหมายเลข IP ที่องค์กร IANA สงวนไว้สำหรับการเขียนเอกสารและการทดสอบตามมาตรฐาน **IETF RFC 5737** โดยเฉพาะ ไม่ใช่หมายเลข IP ของบุคคลหรือองค์กรจริงบนอินเทอร์เน็ต
- **ข้อมูลสินค้าและผู้ใช้จำลอง:** เป็นข้อมูลสังเคราะห์ที่สร้างขึ้นเองทั้งหมด (100% Synthetic Data) ต่อเนื่องจากโปรเจกต์ `stock-in-out-web`

---

## สัญญาอนุญาต (License)

เผยแพร่ภายใต้สัญญาอนุญาต **MIT License** เพื่อการศึกษาและพัฒนาพอร์ตโฟลิโอ
