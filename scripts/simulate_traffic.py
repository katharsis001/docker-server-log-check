"""
สคริปต์จำลองทราฟฟิกเพื่อทดสอบ Nginx Rate Limit และสร้างข้อมูล Log สำหรับวิเคราะห์ความปลอดภัย
หมายเหตุด้านจริยธรรม (Ethics & Safety):
1. สคริปต์นี้จำกัดเป้าหมายเฉพาะ http://localhost:8080 เท่านั้น ห้ามใช้ยิงเซิร์ฟเวอร์ภายนอก
2. IP ที่ใช้จำลองใน X-Forwarded-For เป็น IP มาตรฐาน RFC 5737 (TEST-NET-1/2/3) สำหรับงานเอกสารและทดสอบโดยเฉพาะ
"""

import json
import sys
import urllib.error
import urllib.request

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

BASE_URL = "http://localhost:8080"


def send_login(simulated_ip: str, username: str, password: str, user_agent: str = "SimClient/1.0") -> int:
    """ส่งคำขอ POST /api/auth/login ไปยัง Nginx บน localhost พร้อมระบุ IP จำลอง"""
    url = f"{BASE_URL}/api/auth/login"
    payload = json.dumps({"username": username, "password": password}).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Forwarded-For": simulated_ip,
            "User-Agent": user_agent,
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            return resp.status
    except urllib.error.HTTPError as err:
        return err.code


def main() -> None:
    print("=== เริ่มจำลองเหตุการณ์ใช้งานปกติ และการสุ่มรหัสผ่าน (Brute-force) ===\n")

    # 1. พนักงานปกติ (192.0.2.10 - RFC 5737 TEST-NET-1) ล็อกอินถูกต้อง
    status = send_login("192.0.2.10", "admin", "admin1234", "Mozilla/5.0 (NormalStaff)")
    print(f"[ผู้ใช้ปกติ 192.0.2.10] ล็อกอินถูกต้อง -> HTTP {status}")

    # 2. พนักงานทั่วไปเผลอพิมพ์รหัสผิด 2 ครั้ง แล้วครั้งที่ 3 พิมพ์ถูก (ไม่ควรถูกตีความว่าเป็นแฮกเกอร์)
    typo_results = [
        send_login("192.0.2.25", "staff01", "wrong1", "Mozilla/5.0 (OfficePC)"),
        send_login("192.0.2.25", "staff01", "wrong2", "Mozilla/5.0 (OfficePC)"),
        send_login("192.0.2.25", "staff01", "staff1234", "Mozilla/5.0 (OfficePC)"),
    ]
    print(f"[พนักงานพิมพ์ผิดเล็กน้อย 192.0.2.25] ผลลัพธ์ 3 ครั้ง -> HTTP {typo_results}")

    # 3. ผู้โจมตีรายที่ 1 (203.0.113.45 - RFC 5737 TEST-NET-3) ยิงสุ่มรหัส admin รัว 12 ครั้ง
    attacker1_ip = "203.0.113.45"
    guessed_passwords = [
        "123456", "password", "admin", "12345678", "qwerty", "admin123",
        "letmein", "welcome", "pass1234", "root123", "stock123", "000000"
    ]
    attacker1_results = [
        send_login(attacker1_ip, "admin", pw, "Hydra-Sim/9.5")
        for pw in guessed_passwords
    ]
    print(f"[ผู้โจมตี #1 {attacker1_ip}] สุ่มรหัส 12 ครั้งรวด -> HTTP {attacker1_results}")

    # 4. ผู้โจมตีรายที่ 2 (198.51.100.88 - RFC 5737 TEST-NET-2) ยิงสุ่มหลายชื่อผู้ใช้ 8 ครั้ง
    attacker2_ip = "198.51.100.88"
    credential_pairs = [
        ("root", "root"), ("administrator", "admin"), ("admin", "111111"), ("user", "1234"),
        ("staff", "staff"), ("manager", "123456"), ("admin", "admin888"), ("test", "test")
    ]
    attacker2_results = [
        send_login(attacker2_ip, user, pw, "Python-BruteBot/1.0")
        for user, pw in credential_pairs
    ]
    print(f"[ผู้โจมตี #2 {attacker2_ip}] สุ่มรหัส 8 ครั้งรวด  -> HTTP {attacker2_results}")

    # 5. พิสูจน์ว่าขณะผู้โจมตีโดนแบน 429 พนักงานปกติ (192.0.2.10) ยังล็อกอินได้ปกติ!
    normal_after = send_login("192.0.2.10", "admin", "admin1234", "Mozilla/5.0 (NormalStaff)")
    print(f"\n[เช็กความเสถียร 192.0.2.10] พนักงานปกติล็อกอินซ้ำหลังเกิดเหตุ -> HTTP {normal_after}")
    print("\n=== จำลองทราฟฟิกเสร็จสมบูรณ์! ลองเปิดดูไฟล์ logs/nginx/access.log ได้เลย ===")


if __name__ == "__main__":
    main()
