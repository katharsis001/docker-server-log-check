"""
สคริปต์อ่านและวิเคราะห์ไฟล์ Nginx Access Log เพื่อตรวจจับ IP ที่สุ่มรหัสผ่านถี่ผิดปกติ (Brute-force Detection)
- แยกข้อความแต่ละบรรทัดด้วย Regular Expression (Regex)
- นับสถิติการยิง POST /api/auth/login แยกราย IP (200 สำเร็จ, 401 รหัสผิด, 429 ถูก Rate Limit บล็อก)
- แยกแยะผู้โจมตีออกจากพนักงานทั่วไปที่พิมพ์รหัสผิดเล็กน้อย (ลด False Positive)
- แสดงผลสรุปบนหน้าจอ และบันทึกไฟล์รายงาน Markdown ลงใน reports/security_report.md
"""

import argparse
import re
import sys
from datetime import datetime
from pathlib import Path

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

# รูปแบบ Regex สำหรับอ่านบรรทัด Nginx Combined Log Format
LOG_PATTERN = re.compile(
    r'^(?P<ip>\S+) \S+ \S+ \[(?P<time>[^\]]+)\] '
    r'"(?P<method>[A-Z]+) (?P<path>\S+) [^"]+" '
    r'(?P<status>\d{3}) (?P<bytes>\d+) "[^"]*" "(?P<agent>[^"]*)"'
)


def classify_risk(stats: dict, threshold: int) -> str:
    """จัดระดับความเสี่ยงของแต่ละ IP จากพฤติกรรมการล็อกอิน"""
    failed_total = stats["failed_401"] + stats["blocked_429"]

    if failed_total >= threshold or stats["blocked_429"] > 0:
        return "CRITICAL (สงสัยสุ่มรหัสผ่าน)"
    if stats["failed_401"] > 0:
        return "LOW (พิมพ์รหัสผิดทั่วไป)"
    return "NORMAL (ใช้งานปกติ)"


def analyze_log_file(log_path: Path, threshold: int) -> tuple[int, dict]:
    """อ่านไฟล์ Log ทีละบรรทัดและสรุปสถิติการเรียก /api/auth/login แยกตาม IP"""
    total_lines = 0
    ip_stats: dict[str, dict] = {}

    with log_path.open("r", encoding="utf-8", errors="replace") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            total_lines += 1

            match = LOG_PATTERN.match(line)
            if not match:
                continue

            data = match.groupdict()
            # สนใจเฉพาะคำขอที่ยิงเข้ามาที่ช่องทาง Login (/api/auth/login)
            if data["path"] != "/api/auth/login":
                continue

            ip = data["ip"]
            status = int(data["status"])

            if ip not in ip_stats:
                ip_stats[ip] = {
                    "total_attempts": 0,
                    "success_200": 0,
                    "failed_401": 0,
                    "blocked_429": 0,
                    "other": 0,
                    "first_seen": data["time"],
                    "last_seen": data["time"],
                    "agents": set(),
                }

            entry = ip_stats[ip]
            entry["total_attempts"] += 1
            entry["last_seen"] = data["time"]
            entry["agents"].add(data["agent"])

            if status == 200:
                entry["success_200"] += 1
            elif status == 401:
                entry["failed_401"] += 1
            elif status == 429:
                entry["blocked_429"] += 1
            else:
                entry["other"] += 1

    # คำนวณระดับความเสี่ยงให้แต่ละ IP
    for stats in ip_stats.values():
        stats["risk"] = classify_risk(stats, threshold)

    return total_lines, ip_stats


def generate_markdown_report(
    log_path: Path,
    report_path: Path,
    total_lines: int,
    ip_stats: dict,
    threshold: int,
) -> None:
    """สร้างไฟล์รายงานสรุปความปลอดภัยในรูปแบบ Markdown"""
    report_path.parent.mkdir(parents=True, exist_ok=True)
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # เรียงลำดับเอา IP ที่มีความเสี่ยงสูงสุด (ยอด 401 + 429 มากสุด) ขึ้นก่อน
    sorted_ips = sorted(
        ip_stats.items(),
        key=lambda item: (item[1]["failed_401"] + item[1]["blocked_429"], item[1]["total_attempts"]),
        reverse=True,
    )

    suspicious_ips = [
        (ip, s) for ip, s in sorted_ips if s["risk"].startswith("CRITICAL")
    ]

    lines = [
        "# รายงานสรุปการตรวจสอบความปลอดภัยจาก Nginx Access Log",
        "",
        f"- **วัน-เวลาที่วิเคราะห์:** `{now_str}`",
        f"- **ไฟล์ Log ต้นทาง:** `{log_path.as_posix()}`",
        f"- **จำนวนบรรทัด Log ทั้งหมดที่อ่าน:** `{total_lines}` บรรทัด",
        f"- **เกณฑ์ตัดสินการสุ่มรหัสผ่าน (Threshold):** ล้มเหลวตั้งแต่ `{threshold}` ครั้งขึ้นไป หรือถูกบล็อก `429`",
        f"- **จำนวน IP ต้องสงสัยระดับวิกฤต (CRITICAL):** `{len(suspicious_ips)}` รายการ",
        "",
        "---",
        "",
        "## 1. ตารางสรุปพฤติกรรมการเข้าสู่ระบบ (`/api/auth/login`) แยกราย IP",
        "",
        "| IP Address | ยิงทั้งหมด | สำเร็จ (200) | รหัสผิด (401) | ถูกบล็อก (429) | User-Agent ล่าสุด | ระดับความเสี่ยง |",
        "| :--- | :---: | :---: | :---: | :---: | :--- | :--- |",
    ]

    for ip, s in sorted_ips:
        agent_sample = sorted(s["agents"])[0] if s["agents"] else "-"
        lines.append(
            f"| `{ip}` | {s['total_attempts']} | {s['success_200']} | "
            f"{s['failed_401']} | {s['blocked_429']} | `{agent_sample}` | **{s['risk']}** |"
        )

    lines.extend([
        "",
        "---",
        "",
        "## 2. รายชื่อ IP ที่ตรวจพบพฤติกรรมสุ่มรหัสผ่าน (Action Required)",
        "",
    ])

    if not suspicious_ips:
        lines.append("- ไม่พบ IP ที่มีพฤติกรรมสุ่มรหัสผ่านเกินเกณฑ์ที่กำหนด")
    else:
        for ip, s in suspicious_ips:
            failed_sum = s["failed_401"] + s["blocked_429"]
            lines.append(
                f"- **`{ip}`** — พยายามล็อกอินล้มเหลวรวม **{failed_sum} ครั้ง** "
                f"(รหัสผิด `401` = {s['failed_401']} ครั้ง, ถูก Nginx Rate Limit บล็อก `429` = {s['blocked_429']} ครั้ง) "
                f"ช่วงเวลา `{s['first_seen']}` ถึง `{s['last_seen']}`"
            )

        lines.extend([
            "",
            "### ข้อเสนอแนะในการป้องกันเพิ่มเติม",
            "1. นำ IP ระดับ **CRITICAL** ขึ้นบัญชีดำ (Deny List) บน Nginx หรือ Firewall หากยังยิงซ้ำต่อเนื่อง",
            "2. คงค่า Nginx `limit_req_zone` (`5r/m`) บน `/api/auth/login` ไว้ ซึ่งช่วยสกัดคำขอส่วนเกินเป็น `429` ก่อนถึงตัวแอปและฐานข้อมูลได้สำเร็จ",
        ])

    report_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description="วิเคราะห์ Nginx Access Log เพื่อตรวจจับ Brute-force Login")
    parser.add_argument(
        "--log",
        default="logs/nginx/access.log",
        help="ที่อยู่ไฟล์ Nginx access.log (ค่าเริ่มต้น: logs/nginx/access.log)",
    )
    parser.add_argument(
        "--threshold",
        type=int,
        default=4,
        help="จำนวนครั้งที่ล็อกอินผิดพลาดขั้นต่ำที่จะจัดเป็นผู้ต้องสงสัย (ค่าเริ่มต้น: 4)",
    )
    parser.add_argument(
        "--output",
        default="reports/security_report.md",
        help="ที่อยู่ไฟล์รายงานผลลัพธ์ (ค่าเริ่มต้น: reports/security_report.md)",
    )
    args = parser.parse_args()

    log_path = Path(args.log)
    report_path = Path(args.output)

    if not log_path.exists():
        print(f"ไม่พบไฟล์ Log ที่: {log_path}")
        print("คำแนะนำ: รัน docker compose up และ scripts/simulate_traffic.py ก่อน หรือระบุ --log sample_logs/sample_access.log")
        sys.exit(1)

    total_lines, ip_stats = analyze_log_file(log_path, args.threshold)
    generate_markdown_report(log_path, report_path, total_lines, ip_stats, args.threshold)

    print("=== สรุปผลการตรวจจับความปลอดภัย (Nginx Log Security Check) ===")
    print(f"ไฟล์ที่ตรวจ: {log_path} (อ่านทั้งหมด {total_lines} บรรทัด)\n")

    sorted_ips = sorted(
        ip_stats.items(),
        key=lambda item: (item[1]["failed_401"] + item[1]["blocked_429"], item[1]["total_attempts"]),
        reverse=True,
    )

    for ip, s in sorted_ips:
        print(
            f"- IP: {ip:<15} | รวม: {s['total_attempts']:>2} ครั้ง "
            f"(200={s['success_200']}, 401={s['failed_401']}, 429={s['blocked_429']}) "
            f"-> {s['risk']}"
        )

    print(f"\nบันทึกรายงานสรุปฉบับเต็มไว้ที่: {report_path}")


if __name__ == "__main__":
    main()
