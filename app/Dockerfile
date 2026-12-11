# 1. ใช้ Node.js เวอร์ชัน LTS แบบ Alpine Linux (ขนาดเล็ก เบา และลดช่องโหว่จากแพ็กเกจส่วนเกิน)
FROM node:22-alpine

# 2. กำหนดโฟลเดอร์ทำงานหลักภายใน Container
WORKDIR /usr/src/app

# 3. คัดลอกเฉพาะไฟล์รายการไลบรารีมาติดตั้งก่อน (ใช้ประโยชน์จาก Docker Layer Cache)
COPY package*.json ./
RUN npm ci --omit=dev

# 4. คัดลอกโค้ด Backend (src) และ Frontend (public) เข้าสู่ Container
COPY src ./src
COPY public ./public

# 5. หลักความปลอดภัย (Container Security): เปลี่ยนไปรันแอปด้วยสิทธิ์ผู้ใช้ทั่วไป (ไม่ใช้ root)
USER node

# 6. ระบุพอร์ตภายในที่แอปทำงาน และคำสั่งเริ่มต้นเมื่อเปิด Container
EXPOSE 3000
CMD ["npm", "start"]
