"""
历史交通数据模拟生成脚本

模拟近3年（2022-01-01 至今）广州高速路况历史数据，写入 traffic_history 表。
数据规律参考广州实际交通特征：
  - 工作日早高峰 7-9 时、晚高峰 17-19 时
  - 周末高峰 10-12 时、15-18 时
  - 节假日（春节/五一/国庆）拥堵加剧
  - 深夜 0-5 时路况畅通
  - 随机事故扰动

用法：
    python generate_history.py           # 生成3年数据（约需5-10分钟）
    python generate_history.py --days 30 # 只生成最近30天（快速测试）
    python generate_history.py --check   # 只统计已有数据量
"""

import sys
import random
import math
import logging
from datetime import datetime, timedelta, date

import pymysql

# ── 配置 ──────────────────────────────────────────────
DB_CONFIG = {
    "host": "localhost", "port": 3306,
    "user": "root", "password": "123456",
    "database": "traffic_monitor", "charset": "utf8mb4"
}

# 采集间隔：每3小时一条（与实际采集频率一致）
INTERVAL_HOURS = 3
BATCH_SIZE     = 500   # 每批插入条数

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

# ── 广州法定节假日（近3年主要节假日，格式 MM-DD） ──────
HOLIDAYS = {
    # 春节（除夕+7天）
    "01-21","01-22","01-23","01-24","01-25","01-26","01-27","01-28",  # 2023
    "02-09","02-10","02-11","02-12","02-13","02-14","02-15","02-16",  # 2024
    "01-28","01-29","01-30","01-31","02-01","02-02","02-03","02-04",  # 2025
    # 五一
    "04-29","04-30","05-01","05-02","05-03",
    "05-01","05-02","05-03","05-04","05-05",
    # 国庆
    "09-30","10-01","10-02","10-03","10-04","10-05","10-06","10-07",
    # 清明
    "04-04","04-05","04-06",
    # 端午
    "06-22","06-23","06-24",
    # 中秋
    "09-15","09-16","09-17",
}

def is_holiday(dt: date) -> bool:
    return dt.strftime("%m-%d") in HOLIDAYS

def is_peak(hour: int, weekday: int, holiday: bool) -> bool:
    """判断是否高峰期"""
    if holiday:
        return 9 <= hour <= 11 or 14 <= hour <= 17
    if weekday < 5:  # 工作日
        return (7 <= hour <= 9) or (17 <= hour <= 19)
    else:  # 周末
        return (10 <= hour <= 12) or (15 <= hour <= 18)

def base_speed(hour: int, weekday: int, holiday: bool, speed_limit: int = 100) -> float:
    """
    根据时段、星期、节假日生成基础均速。
    模拟广州高速真实规律。
    """
    # 深夜畅通
    if 0 <= hour <= 5:
        return speed_limit * random.uniform(0.82, 0.95)

    # 早高峰（工作日）
    if weekday < 5 and not holiday:
        if hour == 7:
            return speed_limit * random.uniform(0.45, 0.65)
        if hour == 8:
            return speed_limit * random.uniform(0.35, 0.55)
        if hour == 9:
            return speed_limit * random.uniform(0.50, 0.70)
        # 晚高峰
        if hour == 17:
            return speed_limit * random.uniform(0.40, 0.60)
        if hour == 18:
            return speed_limit * random.uniform(0.30, 0.50)
        if hour == 19:
            return speed_limit * random.uniform(0.50, 0.70)

    # 节假日拥堵
    if holiday:
        if 9 <= hour <= 11 or 14 <= hour <= 17:
            return speed_limit * random.uniform(0.30, 0.55)
        if hour == 18 or hour == 19:
            return speed_limit * random.uniform(0.40, 0.65)

    # 周末高峰
    if weekday >= 5 and not holiday:
        if 10 <= hour <= 12 or 15 <= hour <= 18:
            return speed_limit * random.uniform(0.55, 0.75)

    # 平峰
    return speed_limit * random.uniform(0.72, 0.92)

def speed_to_status(speed: float, speed_limit: int) -> str:
    ratio = speed / speed_limit
    if ratio < 0.40:
        return "CONGESTION"
    elif ratio < 0.65:
        return "WARNING"
    return "NORMAL"

def speed_to_density(speed: float, speed_limit: int) -> float:
    """速度越低密度越高"""
    ratio = speed / speed_limit
    if ratio < 0.40:
        return random.uniform(60, 90)
    elif ratio < 0.65:
        return random.uniform(30, 60)
    return random.uniform(5, 30)

def speed_to_occupancy(speed: float, speed_limit: int) -> int:
    ratio = speed / speed_limit
    if ratio < 0.40:
        return random.randint(75, 95)
    elif ratio < 0.65:
        return random.randint(45, 75)
    return random.randint(10, 45)

def speed_to_vehicle_count(density: float) -> int:
    return max(1, int(density * random.uniform(0.3, 0.5)))

# ── 加载路段列表 ──────────────────────────────────────
def load_sections():
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT section_id, section_name, speed_limit
                FROM highway_section
                WHERE status = 'ACTIVE'
                ORDER BY id
            """)
            rows = cur.fetchall()
        if not rows:
            # 如果 highway_section 为空，用默认路段
            rows = [
                ("GZ-S81", "S81广州环城高速", 120),
                ("GZ-G4",  "G4京港澳高速",   120),
                ("GZ-S3",  "S3广深沿江高速", 120),
                ("GZ-HNK", "华南快速干线",   100),
                ("GZ-NSG", "南沙港快速",     100),
            ]
        logger.info("加载路段：%d 条", len(rows))
        return rows
    finally:
        conn.close()

# ── 生成事故数据 ──────────────────────────────────────
def generate_accidents(sections, start_dt, end_dt):
    """每条路段平均每月 2~5 次事故"""
    accidents = []
    total_days = (end_dt - start_dt).days
    for sec_id, sec_name, _ in sections:
        # 每月随机 2~5 次
        monthly_count = random.randint(2, 5)
        total_count = int(total_days / 30 * monthly_count)
        for _ in range(total_count):
            dt = start_dt + timedelta(
                days=random.randint(0, total_days - 1),
                hours=random.randint(0, 23),
                minutes=random.randint(0, 59)
            )
            acc_type = random.choice(["COLLISION", "BREAKDOWN", "DEBRIS"])
            severity = random.choices(
                ["MINOR", "MODERATE", "SEVERE"],
                weights=[60, 30, 10]
            )[0]
            duration = {"MINOR": random.randint(15, 45),
                        "MODERATE": random.randint(45, 120),
                        "SEVERE": random.randint(120, 360)}[severity]
            impact = {"MINOR": random.uniform(5, 15),
                      "MODERATE": random.uniform(15, 35),
                      "SEVERE": random.uniform(35, 60)}[severity]
            accidents.append((sec_id, sec_name, acc_type, severity,
                               duration, round(impact, 1),
                               dt.strftime("%Y-%m-%d %H:%M:%S")))
    return accidents

# ── 写入数据库 ────────────────────────────────────────
def insert_history_batch(conn, rows):
    sql = """
        INSERT IGNORE INTO traffic_history
            (section_id, section_name, avg_speed, vehicle_count, density,
             lane_occupancy, status, hour_of_day, day_of_week,
             is_holiday, is_peak, collect_time)
        VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
    """
    with conn.cursor() as cur:
        cur.executemany(sql, rows)
    conn.commit()

def insert_accidents(conn, rows):
    sql = """
        INSERT INTO accident_history
            (section_id, section_name, accident_type, severity,
             duration_min, speed_impact, accident_time)
        VALUES (%s,%s,%s,%s,%s,%s,%s)
    """
    with conn.cursor() as cur:
        cur.executemany(sql, rows)
    conn.commit()

# ── 主流程 ────────────────────────────────────────────
def generate(days: int = None):
    sections = load_sections()

    end_dt   = datetime.now().replace(minute=0, second=0, microsecond=0)
    if days:
        start_dt = end_dt - timedelta(days=days)
    else:
        start_dt = datetime(2022, 1, 1, 0, 0, 0)

    total_hours = int((end_dt - start_dt).total_seconds() / 3600)
    steps       = total_hours // INTERVAL_HOURS
    total_rows  = steps * len(sections)

    logger.info("生成范围：%s → %s", start_dt.strftime("%Y-%m-%d"),
                end_dt.strftime("%Y-%m-%d"))
    logger.info("路段数：%d，时间步：%d，预计总行数：%d",
                len(sections), steps, total_rows)

    conn = pymysql.connect(**DB_CONFIG)
    try:
        batch = []
        inserted = 0

        for step in range(steps):
            dt = start_dt + timedelta(hours=step * INTERVAL_HOURS)
            hour    = dt.hour
            weekday = dt.weekday()   # 0=周一
            holiday = is_holiday(dt.date())
            peak    = is_peak(hour, weekday, holiday)

            for sec_id, sec_name, speed_limit in sections:
                speed = base_speed(hour, weekday, holiday, speed_limit)
                # 加随机噪声
                speed = max(5.0, speed + random.gauss(0, speed_limit * 0.03))
                speed = min(speed, speed_limit * 1.05)

                density   = speed_to_density(speed, speed_limit)
                occupancy = speed_to_occupancy(speed, speed_limit)
                v_count   = speed_to_vehicle_count(density)
                status    = speed_to_status(speed, speed_limit)

                batch.append((
                    sec_id, sec_name,
                    round(speed, 2), v_count,
                    round(density, 2), occupancy,
                    status, hour, weekday,
                    1 if holiday else 0,
                    1 if peak else 0,
                    dt.strftime("%Y-%m-%d %H:%M:%S")
                ))

            if len(batch) >= BATCH_SIZE:
                insert_history_batch(conn, batch)
                inserted += len(batch)
                batch = []
                if inserted % 50000 == 0:
                    logger.info("已写入 %d / %d 行 (%.1f%%)",
                                inserted, total_rows, inserted / total_rows * 100)

        if batch:
            insert_history_batch(conn, batch)
            inserted += len(batch)

        logger.info("历史流量数据写入完成：%d 行", inserted)

        # 生成事故数据
        logger.info("生成事故数据...")
        accidents = generate_accidents(sections, start_dt, end_dt)
        insert_accidents(conn, accidents)
        logger.info("事故数据写入完成：%d 条", len(accidents))

    finally:
        conn.close()

def check():
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT COUNT(*) FROM traffic_history")
            h = cur.fetchone()[0]
            cur.execute("SELECT COUNT(*) FROM accident_history")
            a = cur.fetchone()[0]
            cur.execute("SELECT MIN(collect_time), MAX(collect_time) FROM traffic_history")
            r = cur.fetchone()
        logger.info("traffic_history：%d 行，时间范围：%s → %s", h, r[0], r[1])
        logger.info("accident_history：%d 条", a)
    finally:
        conn.close()

if __name__ == "__main__":
    args = sys.argv[1:]
    if "--check" in args:
        check()
    elif "--days" in args:
        idx = args.index("--days")
        d = int(args[idx + 1]) if idx + 1 < len(args) else 30
        generate(days=d)
    else:
        generate()
