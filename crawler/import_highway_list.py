"""
将 highway_list.txt 导入 highway_section 表
每条路名作为一条路段记录，已存在则跳过（ON DUPLICATE KEY UPDATE）
"""
import os
import pymysql
from datetime import datetime

DB_CONFIG = {
    "host": "localhost", "port": 3306,
    "user": "root", "password": "123456",
    "database": "traffic_monitor", "charset": "utf8mb4"
}

HIGHWAY_LIST_FILE = os.path.join(os.path.dirname(__file__), "highway_list.txt")

# 按路名前缀推断限速和车道数
def infer_meta(name):
    # 高速公路：限速 120，4 车道
    if any(k in name for k in ["高速", "G4", "G15", "G35", "G94", "S15", "S39", "S41", "S43", "S2", "S3", "S7"]):
        return 120, 4
    # 城市快速路：限速 100，4 车道
    if any(k in name for k in ["快速", "大道"]):
        return 100, 4
    return 100, 4

def make_section_id(name):
    # 取路名前 20 字符，去空格，加 GZ- 前缀
    clean = name.replace(" ", "").replace("\t", "")[:20]
    return f"GZ-{clean}"

def load_names():
    with open(HIGHWAY_LIST_FILE, encoding="utf-8") as f:
        return [line.strip() for line in f if line.strip() and not line.startswith("#")]

def main():
    names = load_names()
    print(f"读取到 {len(names)} 条路名")

    rows = []
    for name in names:
        speed_limit, lane_count = infer_meta(name)
        rows.append((
            make_section_id(name),  # section_id
            name,                   # section_name
            name,                   # highway（路名即所属高速）
            0.0,                    # start_mileage
            0.0,                    # end_mileage（待补充）
            lane_count,
            speed_limit,
            "ACTIVE",
        ))

    sql = """
        INSERT INTO highway_section
            (section_id, section_name, highway, start_mileage, end_mileage,
             lane_count, speed_limit, status)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
        ON DUPLICATE KEY UPDATE
            section_name = VALUES(section_name),
            highway      = VALUES(highway),
            lane_count   = VALUES(lane_count),
            speed_limit  = VALUES(speed_limit),
            status       = VALUES(status)
    """

    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.executemany(sql, rows)
        conn.commit()
        print(f"导入完成：{len(rows)} 条路段已写入 highway_section")
        for r in rows:
            print(f"  {r[0]}  {r[1]}  限速:{r[6]}  车道:{r[5]}")
    except Exception as e:
        conn.rollback()
        print(f"导入失败：{e}")
        raise
    finally:
        conn.close()

if __name__ == "__main__":
    main()
