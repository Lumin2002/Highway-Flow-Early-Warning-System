"""
广州高速路况采集 + 导入 MySQL

采集策略：仅使用指定线路交通态势查询（/v3/traffic/status/road）
按路名逐条查询，去重合并后写入 traffic_data 表。

用法：
    python collect_and_import.py                  # 执行一次
    python collect_and_import.py --schedule       # 定时模式（每5分钟）
    python collect_and_import.py --import [file]  # 只导入指定 JSON
"""

import json, os, sys, time, glob, logging
from datetime import datetime

import requests
import pymysql
import schedule

# ══════════════════════════════════════════════════════
# 配置
# ══════════════════════════════════════════════════════
AMAP_KEY          = "28b1c266522a50727c4d3e2aa3402db1"
GUANGZHOU_ADCODE  = "440100"
ROAD_URL          = "https://restapi.amap.com/v3/traffic/status/road"
OUTPUT_DIR        = "output"
SCHEDULE_INTERVAL = 180  # 定时间隔（分钟），100次/日额度下建议 ≥ 180 分钟
REQUEST_INTERVAL  = 0.6  # 每次请求后等待（秒），避免触发限频

DB_CONFIG = {
    "host": "localhost", "port": 3306,
    "user": "root", "password": "123456",
    "database": "traffic_monitor", "charset": "utf8mb4"
}

# 高德 status（字符串）→ 系统 status
STATUS_MAP   = {"0": "NORMAL", "1": "NORMAL", "2": "WARNING", "3": "CONGESTION", "4": "CONGESTION"}
# 同一路段出现多次时保留最差路况
STATUS_ORDER = {"0": 0, "1": 1, "2": 2, "3": 3, "4": 4}

# 接口未返回速度时按路况估算
SPEED_EST     = {"0": 0.0,  "1": 90.0, "2": 40.0, "3": 15.0, "4": 5.0}
DENSITY_EST   = {"0": 0.0,  "1": 10.0, "2": 35.0, "3": 65.0, "4": 85.0}
OCCUPANCY_EST = {"0": 0,    "1": 18,   "2": 52,   "3": 80,   "4": 95}

# ══════════════════════════════════════════════════════
# 日志
# ══════════════════════════════════════════════════════
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler("collect.log", encoding="utf-8")
    ]
)
logger = logging.getLogger(__name__)

# ══════════════════════════════════════════════════════
# 从 MySQL highway_section 表加载路名列表
# ══════════════════════════════════════════════════════
def _load_highway_list_from_db():
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT highway FROM highway_section WHERE status = 'ACTIVE' GROUP BY highway ORDER BY MIN(id)")
            rows = cur.fetchall()
        names = [r[0] for r in rows if r[0]]
        logger.info("从数据库加载路名：%d 条", len(names))
        return names
    finally:
        conn.close()

# ══════════════════════════════════════════════════════
# 1. 采集
# ══════════════════════════════════════════════════════

def fetch_by_road(road_name):
    """
    调用高德指定线路交通态势查询接口。
    GET /v3/traffic/status/road
    返回该路名下所有 road 对象列表，失败返回 []。
    """
    try:
        resp = requests.get(ROAD_URL, params={
            "key":        AMAP_KEY,
            "name":       road_name,
            "adcode":     GUANGZHOU_ADCODE,
            "level":      "5",        # 5 包含高速/快速路/主干道（包含关系）
            "extensions": "all",      # 返回详细信息（含 speed、polyline 等）
            "output":     "JSON"
        }, timeout=12)
        resp.raise_for_status()
        data = resp.json()
    except Exception as e:
        logger.error("请求失败 name=%s error=%s", road_name, e)
        return []

    if data.get("status") != "1":
        logger.warning("查询无数据 name=%s infocode=%s info=%s",
                       road_name, data.get("infocode"), data.get("info"))
        return []

    roads = (data.get("trafficinfo") or {}).get("roads") or []
    logger.debug("name=%s → %d 条路段", road_name, len(roads))
    return roads


def extract_center(polyline):
    """从 polyline 坐标串提取第一个点作为路段代表坐标（起点更贴近实际位置）"""
    if not polyline:
        return None, None
    try:
        pts = [p.split(",") for p in polyline.split(";") if "," in p]
        if not pts:
            return None, None
        # 取第一个点（路段起点）
        first = pts[0]
        return round(float(first[0]), 6), round(float(first[1]), 6)
    except Exception:
        return None, None


def normalize_road(road):
    """将高德 road 对象转换为内部标准格式"""
    status = str(road.get("status") or "1")
    try:
        speed = float(road.get("speed") or SPEED_EST.get(status, 60.0))
    except (ValueError, TypeError):
        speed = SPEED_EST.get(status, 60.0)

    polyline = road.get("polyline") or ""
    lng, lat = extract_center(polyline)
    lcodes   = str(road.get("lcodes") or road.get("lcode") or "").strip()

    return {
        "name":      (road.get("name") or "未知路段").strip(),
        "status":    status,
        "speed":     speed,
        "polyline":  polyline,
        "lng":       lng,
        "lat":       lat,
        "lcodes":    lcodes,
        "direction": road.get("direction") or "",
        "angle":     road.get("angle") or "",
    }


def crawl():
    """
    从数据库读取路名，逐条调用指定线路接口，去重合并（同路段保留最差路况）。
    返回标准化路段列表。
    """
    highways = _load_highway_list_from_db()
    seen = {}  # dedup_key → road

    def dedup_key(r):
        return r["lcodes"] if r["lcodes"] else r["name"]

    def merge(road):
        key = dedup_key(road)
        existing = seen.get(key)
        if existing is None or \
                STATUS_ORDER.get(road["status"], 0) >= STATUS_ORDER.get(existing["status"], 0):
            seen[key] = road

    total = len(highways)
    logger.info("开始采集，共 %d 条路名", total)

    for i, name in enumerate(highways, 1):
        logger.info("[%d/%d] 查询：%s", i, total, name)
        roads = fetch_by_road(name)
        for road in roads:
            merge(normalize_road(road))
        logger.info("  → %d 条路段（累计 %d）", len(roads), len(seen))
        time.sleep(REQUEST_INTERVAL)

    result = list(seen.values())

    # 路况分布统计
    dist = {}
    for r in result:
        dist[r["status"]] = dist.get(r["status"], 0) + 1
    logger.info("采集完成：共 %d 条路段 | 未知:%d 畅通:%d 缓行:%d 拥堵:%d",
                len(result),
                dist.get("0", 0), dist.get("1", 0),
                dist.get("2", 0), dist.get("3", 0) + dist.get("4", 0))
    return result


# ══════════════════════════════════════════════════════
# 2. 保存 JSON（可选，便于调试回溯）
# ══════════════════════════════════════════════════════

def save_json(roads):
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    ts   = datetime.now().strftime("%Y%m%d_%H%M%S")
    path = os.path.join(OUTPUT_DIR, f"guangzhou_highway_{ts}.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump({
            "crawl_time": datetime.now().isoformat(),
            "city":       "广州市",
            "adcode":     GUANGZHOU_ADCODE,
            "total":      len(roads),
            "roads":      roads
        }, f, ensure_ascii=False, indent=2)
    logger.info("JSON 已保存：%s", path)
    return path


# ══════════════════════════════════════════════════════
# 3. 导入 MySQL
# ══════════════════════════════════════════════════════

def make_section_id(road):
    """生成路段唯一 ID：优先用 lcodes，否则用路名哈希"""
    lcodes = road.get("lcodes", "").strip()
    if lcodes:
        return "GZ-" + lcodes[:30]
    name = road.get("name") or "unknown"
    return "GZ-" + str(abs(hash(name)) % 10000000)


def road_to_row(road, collect_time):
    status    = str(road.get("status", "1"))
    speed     = float(road.get("speed") or SPEED_EST.get(status, 60.0))
    density   = DENSITY_EST.get(status, 10.0)
    occupancy = OCCUPANCY_EST.get(status, 18)
    direction = road.get("direction") or ""
    return (
        make_section_id(road),
        road.get("name", "未知路段"),
        int(density * 0.4),
        speed,
        density,
        occupancy,
        STATUS_MAP.get(status, "NORMAL"),
        road.get("lng"),
        road.get("lat"),
        direction,
        collect_time,
        collect_time
    )


def ensure_unique_index(cur):
    cur.execute("""
        SELECT COUNT(1) FROM information_schema.statistics
        WHERE table_schema = DATABASE()
          AND table_name   = 'traffic_data'
          AND index_name   = 'uk_section_id'
    """)
    if cur.fetchone()[0] == 0:
        cur.execute("ALTER TABLE traffic_data ADD UNIQUE KEY uk_section_id (section_id)")
        logger.info("已创建 section_id 唯一索引")


def import_to_mysql(source):
    """source 为路段列表（list）或 JSON 文件路径（str）"""
    if isinstance(source, str):
        with open(source, "r", encoding="utf-8") as f:
            roads = json.load(f).get("roads", [])
    else:
        roads = source

    if not roads:
        logger.warning("无路段数据可导入")
        return

    collect_time = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    rows = [road_to_row(r, collect_time) for r in roads]

    sql = """
        INSERT INTO traffic_data
            (section_id, section_name, vehicle_count, avg_speed,
             density, lane_occupancy, status, lng, lat, direction, collect_time, create_time)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            section_name   = VALUES(section_name),
            vehicle_count  = VALUES(vehicle_count),
            avg_speed      = VALUES(avg_speed),
            density        = VALUES(density),
            lane_occupancy = VALUES(lane_occupancy),
            status         = VALUES(status),
            lng            = VALUES(lng),
            lat            = VALUES(lat),
            direction      = VALUES(direction),
            collect_time   = VALUES(collect_time)
    """
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            ensure_unique_index(cur)
            cur.executemany(sql, rows)
        conn.commit()
        logger.info("Upsert 完成：%d 条路段已更新", len(rows))
        # 写完数据后触发预警分析
        analyze_and_alert(rows, conn)
    except Exception as e:
        conn.rollback()
        logger.error("导入失败：%s", e)
        raise
    finally:
        conn.close()


def analyze_and_alert(rows, conn):
    """
    对本轮采集数据执行预警分析，对拥堵/缓行路段生成预警记录。
    规则与 TrafficMonitorServiceImpl.analyzeAndAlert 保持一致。
    """
    DEFAULT_SPEED_LIMIT = 120

    alert_sql = """
        INSERT INTO alert
            (section_id, section_name, alert_type, alert_level,
             description, status, lng, lat, alert_time, create_time)
        VALUES (%s, %s, %s, %s, %s, 'ACTIVE', %s, %s, NOW(), NOW())
    """

    alerts = []
    now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    for row in rows:
        # row 顺序：section_id, section_name, vehicle_count, avg_speed,
        #           density, lane_occupancy, status, lng, lat, collect_time, create_time
        section_id   = row[0]
        section_name = row[1]
        speed        = float(row[3] or 0)
        density      = float(row[4] or 0)
        occupancy    = int(row[5] or 0)
        lng          = row[7]
        lat          = row[8]

        alert = None

        # 严重拥堵：速度 < 40 且 密度 > 50
        if speed < 40 and density > 50:
            alert = (section_id, section_name, "CONGESTION", "HIGH",
                     f"严重拥堵：平均速度 {speed:.0f} km/h，密度 {density:.0f} 辆/km",
                     lng, lat)
        # 车道占有率过高
        elif occupancy > 85:
            alert = (section_id, section_name, "CONGESTION", "HIGH",
                     f"车道占有率过高：{occupancy}%", lng, lat)
        # 超速（用默认限速，Python 端不查数据库限速表）
        elif speed > DEFAULT_SPEED_LIMIT * 1.2:
            alert = (section_id, section_name, "SPEED", "HIGH",
                     f"超速预警：平均速度 {speed:.0f} km/h，限速 {DEFAULT_SPEED_LIMIT} km/h",
                     lng, lat)
        # 中度拥堵：速度 < 60 且 密度 > 35
        elif speed < 60 and density > 35:
            alert = (section_id, section_name, "CONGESTION", "MEDIUM",
                     f"中度拥堵：平均速度 {speed:.0f} km/h", lng, lat)

        if alert:
            alerts.append(alert)

    if not alerts:
        logger.info("预警分析：无需生成预警")
        return

    try:
        conn2 = pymysql.connect(**DB_CONFIG)
        with conn2.cursor() as cur:
            cur.executemany(alert_sql, alerts)
        conn2.commit()
        conn2.close()
        logger.info("预警分析：生成 %d 条预警", len(alerts))
    except Exception as e:
        logger.error("预警写入失败：%s", e)


# ══════════════════════════════════════════════════════
# 4. 主流程
# ══════════════════════════════════════════════════════

def run_once():
    logger.info("═" * 50)
    logger.info("开始采集 %s", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))
    try:
        roads = crawl()
        save_json(roads)
        import_to_mysql(roads)
        logger.info("本轮完成 ✓  路段数：%d", len(roads))
        # 采集完成后触发 LSTM 预测
        try:
            from lstm_predict import run_predict
            run_predict()
        except Exception as e:
            logger.warning("LSTM 预测跳过（依赖未安装或出错）：%s", e)
    except Exception as e:
        logger.error("本轮出错：%s", e, exc_info=True)


def main():
    args = sys.argv[1:]

    if "--import" in args:
        idx = args.index("--import")
        f = args[idx + 1] if idx + 1 < len(args) else None
        if not f:
            files = sorted(glob.glob(os.path.join(OUTPUT_DIR, "guangzhou_highway_*.json")))
            f = files[-1] if files else None
        if f:
            import_to_mysql(f)
        else:
            logger.error("未找到 JSON 文件，请先运行一次采集")
        return

    if "--schedule" in args:
        logger.info("定时模式：每 %d 分钟执行一次", SCHEDULE_INTERVAL)
        run_once()
        schedule.every(SCHEDULE_INTERVAL).minutes.do(run_once)
        while True:
            schedule.run_pending()
            time.sleep(10)
        return

    run_once()


if __name__ == "__main__":
    main()
