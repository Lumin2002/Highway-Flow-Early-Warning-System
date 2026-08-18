"""
历史数据特征提取 + LSTM 训练数据预处理

从 traffic_history 表读取历史数据，完成：
  1. 车流规律统计（高峰均速、拥堵频率、周期性特征）
  2. 特征工程（时间编码、滑动窗口、归一化）
  3. 输出 LSTM 训练用的 numpy 数组，保存到 models/ 目录

用法：
    python feature_extract.py           # 提取所有路段特征
    python feature_extract.py --stats   # 只输出统计报告
    python feature_extract.py --section GZ-S81  # 指定路段
"""

import os
import sys
import json
import logging
import numpy as np
import pymysql
from datetime import datetime

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

DB_CONFIG = {
    "host": "localhost", "port": 3306,
    "user": "root", "password": "123456",
    "database": "traffic_monitor", "charset": "utf8mb4"
}

MODEL_DIR  = "models"
SEQ_LEN    = 8   # 输入序列长度（8步 × 3h = 24h）
PRED_STEPS = 3   # 预测步数

# ── 数据加载 ──────────────────────────────────────────

def load_section_history(section_id: str, limit: int = 50000):
    """加载指定路段历史数据，按时间升序"""
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT avg_speed, vehicle_count, density, lane_occupancy,
                       hour_of_day, day_of_week, is_holiday, is_peak,
                       collect_time
                FROM traffic_history
                WHERE section_id = %s
                ORDER BY collect_time
                LIMIT %s
            """, (section_id, limit))
            return cur.fetchall()
    finally:
        conn.close()

def load_all_sections():
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT DISTINCT section_id, section_name
                FROM traffic_history
                ORDER BY section_id
            """)
            return cur.fetchall()
    finally:
        conn.close()

# ── 统计分析 ──────────────────────────────────────────

def compute_stats(rows, section_name: str) -> dict:
    """计算车流规律统计指标"""
    if not rows:
        return {}

    speeds     = [r[0] for r in rows]
    v_counts   = [r[1] for r in rows]
    densities  = [r[2] for r in rows]
    hours      = [r[4] for r in rows]
    weekdays   = [r[5] for r in rows]
    is_holiday = [r[6] for r in rows]

    # 按小时统计均速
    hour_speeds = {}
    for i, h in enumerate(hours):
        hour_speeds.setdefault(h, []).append(speeds[i])
    hourly_avg = {h: round(np.mean(v), 2) for h, v in hour_speeds.items()}

    # 高峰/平峰/深夜均速
    peak_speeds    = [speeds[i] for i in range(len(rows)) if rows[i][7] == 1]
    offpeak_speeds = [speeds[i] for i in range(len(rows)) if rows[i][7] == 0 and 6 <= hours[i] <= 22]
    night_speeds   = [speeds[i] for i in range(len(rows)) if hours[i] <= 5]

    # 拥堵频率
    cong_count = sum(1 for r in rows if r[0] < 40)
    warn_count = sum(1 for r in rows if 40 <= r[0] < 60)
    cong_rate  = round(cong_count / len(rows) * 100, 2)
    warn_rate  = round(warn_count / len(rows) * 100, 2)

    # 节假日 vs 工作日
    holiday_speeds  = [speeds[i] for i in range(len(rows)) if is_holiday[i] == 1]
    workday_speeds  = [speeds[i] for i in range(len(rows)) if is_holiday[i] == 0 and weekdays[i] < 5]
    weekend_speeds  = [speeds[i] for i in range(len(rows)) if is_holiday[i] == 0 and weekdays[i] >= 5]

    stats = {
        "section_name":      section_name,
        "total_records":     len(rows),
        "avg_speed":         round(np.mean(speeds), 2),
        "min_speed":         round(min(speeds), 2),
        "max_speed":         round(max(speeds), 2),
        "std_speed":         round(np.std(speeds), 2),
        "avg_vehicle_count": round(np.mean(v_counts), 1),
        "avg_density":       round(np.mean(densities), 2),
        "congestion_rate":   cong_rate,
        "warning_rate":      warn_rate,
        "peak_avg_speed":    round(np.mean(peak_speeds), 2) if peak_speeds else 0,
        "offpeak_avg_speed": round(np.mean(offpeak_speeds), 2) if offpeak_speeds else 0,
        "night_avg_speed":   round(np.mean(night_speeds), 2) if night_speeds else 0,
        "holiday_avg_speed": round(np.mean(holiday_speeds), 2) if holiday_speeds else 0,
        "workday_avg_speed": round(np.mean(workday_speeds), 2) if workday_speeds else 0,
        "weekend_avg_speed": round(np.mean(weekend_speeds), 2) if weekend_speeds else 0,
        "hourly_avg_speed":  hourly_avg,
    }
    return stats

# ── 特征工程 ──────────────────────────────────────────

def encode_time(hour: int, day: int) -> list:
    """时间周期编码（sin/cos），避免 23→0 的跳变"""
    return [
        math.sin(2 * math.pi * hour / 24),
        math.cos(2 * math.pi * hour / 24),
        math.sin(2 * math.pi * day / 7),
        math.cos(2 * math.pi * day / 7),
    ]

def normalize(arr: np.ndarray):
    mn, mx = arr.min(), arr.max()
    if mx == mn:
        return np.zeros_like(arr), float(mn), float(mx)
    return (arr - mn) / (mx - mn), float(mn), float(mx)

def build_features(rows) -> np.ndarray:
    """
    构建特征矩阵，每行为一个时间步的特征向量：
    [speed_norm, density_norm, occupancy_norm, v_count_norm,
     sin_hour, cos_hour, sin_day, cos_day, is_holiday, is_peak]
    """
    import math
    speeds     = np.array([r[0] for r in rows], dtype=float)
    v_counts   = np.array([r[1] for r in rows], dtype=float)
    densities  = np.array([r[2] for r in rows], dtype=float)
    occupancy  = np.array([r[3] for r in rows], dtype=float)

    sp_norm, sp_mn, sp_mx = normalize(speeds)
    vc_norm, _, _         = normalize(v_counts)
    de_norm, _, _         = normalize(densities)
    oc_norm, _, _         = normalize(occupancy)

    features = []
    for i, row in enumerate(rows):
        hour, day, holiday, peak = row[4], row[5], row[6], row[7]
        time_enc = encode_time(hour, day)
        feat = [
            float(sp_norm[i]),
            float(de_norm[i]),
            float(oc_norm[i]),
            float(vc_norm[i]),
        ] + time_enc + [float(holiday), float(peak)]
        features.append(feat)

    return np.array(features, dtype=np.float32), sp_mn, sp_mx

def make_sequences(features: np.ndarray, targets: np.ndarray,
                   seq_len: int, pred_steps: int):
    """滑动窗口切分序列"""
    X, y = [], []
    for i in range(len(features) - seq_len - pred_steps + 1):
        X.append(features[i:i + seq_len])
        y.append(targets[i + seq_len:i + seq_len + pred_steps])
    return np.array(X), np.array(y)

# ── 保存预处理结果 ────────────────────────────────────

def save_preprocessed(section_id: str, X: np.ndarray, y: np.ndarray,
                       sp_mn: float, sp_mx: float, stats: dict):
    import decimal
    class _Encoder(json.JSONEncoder):
        def default(self, o):
            if isinstance(o, decimal.Decimal):
                return float(o)
            return super().default(o)

    os.makedirs(MODEL_DIR, exist_ok=True)
    safe_id = section_id.replace("/", "_").replace("-", "_")
    np.save(os.path.join(MODEL_DIR, f"X_{safe_id}.npy"), X)
    np.save(os.path.join(MODEL_DIR, f"y_{safe_id}.npy"), y)
    meta = {"section_id": section_id, "sp_min": sp_mn, "sp_max": sp_mx,
            "seq_len": SEQ_LEN, "pred_steps": PRED_STEPS,
            "n_features": X.shape[2] if len(X.shape) == 3 else 0,
            "n_samples": len(X), "stats": stats}
    with open(os.path.join(MODEL_DIR, f"meta_{safe_id}.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=2, cls=_Encoder)
    logger.info("  保存：X%s y%s  样本数：%d", X.shape, y.shape, len(X))

# ── 主流程 ────────────────────────────────────────────

import math

def run(section_filter: str = None, stats_only: bool = False):
    sections = load_all_sections()
    if not sections:
        logger.error("traffic_history 表无数据，请先运行 generate_history.py")
        return

    if section_filter:
        sections = [(s, n) for s, n in sections if section_filter in s]

    all_stats = {}
    for sec_id, sec_name in sections:
        logger.info("处理路段：%s (%s)", sec_name, sec_id)
        rows = load_section_history(sec_id)
        if len(rows) < SEQ_LEN + PRED_STEPS + 10:
            logger.warning("  数据不足，跳过")
            continue

        stats = compute_stats(rows, sec_name)
        all_stats[sec_id] = stats

        logger.info("  均速:%.1f  拥堵率:%.1f%%  高峰均速:%.1f  平峰均速:%.1f",
                    stats["avg_speed"], stats["congestion_rate"],
                    stats["peak_avg_speed"], stats["offpeak_avg_speed"])

        if not stats_only:
            features, sp_mn, sp_mx = build_features(rows)
            # 目标：归一化后的均速序列
            speeds_norm = features[:, 0]
            X, y = make_sequences(features, speeds_norm.reshape(-1, 1), SEQ_LEN, PRED_STEPS)
            save_preprocessed(sec_id, X, y, sp_mn, sp_mx, stats)

    # 保存汇总统计
    os.makedirs(MODEL_DIR, exist_ok=True)
    import decimal
    class _Encoder(json.JSONEncoder):
        def default(self, o):
            if isinstance(o, decimal.Decimal):
                return float(o)
            return super().default(o)

    with open(os.path.join(MODEL_DIR, "traffic_stats.json"), "w", encoding="utf-8") as f:
        json.dump(all_stats, f, ensure_ascii=False, indent=2, cls=_Encoder)

    logger.info("═" * 50)
    logger.info("特征提取完成，共处理 %d 个路段", len(all_stats))
    if all_stats:
        all_cong = [v["congestion_rate"] for v in all_stats.values()]
        logger.info("全网平均拥堵率：%.2f%%", np.mean(all_cong))

if __name__ == "__main__":
    args = sys.argv[1:]
    stats_only = "--stats" in args
    section_filter = None
    if "--section" in args:
        idx = args.index("--section")
        section_filter = args[idx + 1] if idx + 1 < len(args) else None
    run(section_filter=section_filter, stats_only=stats_only)
