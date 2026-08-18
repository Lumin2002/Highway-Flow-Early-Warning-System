"""
高速交通流量实时检测预警系统 - 广州高速路况爬虫
使用高德交通态势路名查询接口，精确抓取广州市高速/快速路实时路况。
接口文档：https://lbs.amap.com/api/webservice/guide/api/trafficstatus
"""

import json
import os
import time
import logging
from datetime import datetime

import requests

from config import (
    AMAP_KEY, GUANGZHOU_ADCODE,
    TRAFFIC_ROAD_URL, TRAFFIC_RECTANGLE_URL,
    ROAD_LEVEL, GUANGZHOU_HIGHWAYS,
    REQUEST_INTERVAL, OUTPUT_DIR
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    handlers=[
        logging.StreamHandler(),
        logging.FileHandler("crawler.log", encoding="utf-8")
    ]
)
logger = logging.getLogger(__name__)


def fetch_by_road_name(road_name):
    """
    按路名查询高德交通态势（/v3/traffic/status/road）。
    返回该路名下所有路段的实时路况列表，失败返回 []。
    """
    params = {
        "key": AMAP_KEY,
        "name": road_name,
        "city": GUANGZHOU_ADCODE,
        "level": str(ROAD_LEVEL),
        "extensions": "all",
        "output": "JSON"
    }
    try:
        resp = requests.get(TRAFFIC_ROAD_URL, params=params, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        if data.get("status") == "1":
            roads = (data.get("trafficinfo") or {}).get("roads") or []
            return roads
        else:
            logger.warning("路名查询失败 name=%s info=%s infocode=%s",
                           road_name, data.get("info"), data.get("infocode"))
            return []
    except requests.RequestException as e:
        logger.error("请求失败 name=%s error=%s", road_name, e)
        return []


def fetch_rectangle_supplement(rectangles):
    """
    矩形区域补充抓取，覆盖路名查询可能遗漏的路段。
    rectangles: [(sw_lng, sw_lat, ne_lng, ne_lat), ...]
    """
    all_roads = []
    for sw_lng, sw_lat, ne_lng, ne_lat in rectangles:
        rect_str = "{},{};{},{}".format(sw_lng, sw_lat, ne_lng, ne_lat)
        params = {
            "key": AMAP_KEY,
            "rectangle": rect_str,
            "level": str(ROAD_LEVEL),
            "extensions": "all",
            "output": "JSON"
        }
        try:
            resp = requests.get(TRAFFIC_RECTANGLE_URL, params=params, timeout=10)
            resp.raise_for_status()
            data = resp.json()
            if data.get("status") == "1":
                roads = (data.get("trafficinfo") or {}).get("roads") or []
                all_roads.extend(roads)
            else:
                logger.warning("矩形查询失败 rect=%s info=%s", rect_str, data.get("info"))
        except requests.RequestException as e:
            logger.error("矩形请求失败 rect=%s error=%s", rect_str, e)
        time.sleep(REQUEST_INTERVAL)
    return all_roads


# 广州高速公路关键矩形区域（补充路名查询遗漏路段）
# 格式：(sw_lng, sw_lat, ne_lng, ne_lat)
SUPPLEMENT_RECTANGLES = [
    (113.05, 23.00, 113.45, 23.30),  # 广州南部（南沙、番禺）
    (113.20, 23.10, 113.60, 23.45),  # 广州东部（黄埔、增城）
    (112.90, 23.20, 113.25, 23.56),  # 广州北部（花都、从化）
    (112.85, 22.90, 113.20, 23.20),  # 广州西部（佛山交界）
]


def is_highway(road):
    """
    判断道路是否为高速/快速路（level 字段：1=高速，2=城市快速路）。
    高德返回的 road 对象中 level 字段标识道路等级。
    """
    level = str(road.get("level", ""))
    return level in ("1", "2")


def crawl_guangzhou_highways():
    """
    爬取广州市高速/快速路实时路况：
    1. 按路名逐条查询（精确）
    2. 矩形区域补充（覆盖遗漏）
    3. 去重合并，只保留高速/快速路
    """
    os.makedirs(OUTPUT_DIR, exist_ok=True)

    seen_keys = set()
    all_roads = []

    # ── 阶段1：路名精确查询 ──
    logger.info("=== 阶段1：按路名查询 %d 条高速公路 ===", len(GUANGZHOU_HIGHWAYS))
    for idx, name in enumerate(GUANGZHOU_HIGHWAYS, 1):
        logger.info("[%d/%d] 查询：%s", idx, len(GUANGZHOU_HIGHWAYS), name)
        roads = fetch_by_road_name(name)
        new_count = 0
        for road in roads:
            if not is_highway(road):
                continue
            key = "{}|{}".format(road.get("name", ""), road.get("lcodes", ""))
            if key not in seen_keys:
                seen_keys.add(key)
                all_roads.append(road)
                new_count += 1
        logger.info("  → 新增 %d 条（累计 %d 条）", new_count, len(all_roads))
        time.sleep(REQUEST_INTERVAL)

    # ── 阶段2：矩形区域补充 ──
    logger.info("=== 阶段2：矩形区域补充抓取（%d 个区域）===", len(SUPPLEMENT_RECTANGLES))
    supp_roads = fetch_rectangle_supplement(SUPPLEMENT_RECTANGLES)
    supp_new = 0
    for road in supp_roads:
        if not is_highway(road):
            continue
        key = "{}|{}".format(road.get("name", ""), road.get("lcodes", ""))
        if key not in seen_keys:
            seen_keys.add(key)
            all_roads.append(road)
            supp_new += 1
    logger.info("矩形补充新增 %d 条高速路段（累计 %d 条）", supp_new, len(all_roads))

    # ── 统计路况分布 ──
    status_count = {"0": 0, "1": 0, "2": 0, "3": 0}
    for road in all_roads:
        s = str(road.get("status", "0"))
        status_count[s] = status_count.get(s, 0) + 1
    logger.info("路况分布 → 未知:%d 畅通:%d 缓行:%d 拥堵:%d",
                status_count["0"], status_count["1"], status_count["2"], status_count["3"])

    # ── 保存结果 ──
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    merged = {
        "crawl_time": datetime.now().isoformat(),
        "city": "广州市",
        "adcode": GUANGZHOU_ADCODE,
        "road_type": "highway",
        "total_roads": len(all_roads),
        "status_distribution": status_count,
        "roads": all_roads
    }
    out_path = os.path.join(OUTPUT_DIR, "guangzhou_highway_{}.json".format(timestamp))
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(merged, f, ensure_ascii=False, indent=2)

    logger.info("=" * 50)
    logger.info("爬取完成：共 %d 条高速路段数据 → %s", len(all_roads), out_path)
    return out_path


if __name__ == "__main__":
    crawl_guangzhou_highways()
