"""
LSTM 短时交通流量预测模块

功能：
  - 从 traffic_data 表读取各路段历史均速序列
  - 用 LSTM 模型预测未来 1/2/3 小时的均速和路况
  - 将预测结果写入 traffic_prediction 表

依赖：
  pip install numpy tensorflow pymysql scikit-learn

用法：
  python lstm_predict.py          # 单次预测
  python lstm_predict.py --train  # 强制重新训练模型
"""

import os
import sys
import logging
import numpy as np
import pymysql
from datetime import datetime, timedelta

# ── 配置 ──────────────────────────────────────────────
DB_CONFIG = {
    "host": "localhost", "port": 3306,
    "user": "root", "password": "123456",
    "database": "traffic_monitor", "charset": "utf8mb4"
}

SEQ_LEN      = 8    # 用最近 8 个时间步作为输入
PRED_STEPS   = 3    # 预测未来 3 步（每步 = 采集间隔，约 3h）
MODEL_DIR    = "models"
MIN_SAMPLES  = 10   # 路段历史数据不足时跳过

logging.basicConfig(level=logging.INFO,
                    format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

# ── 工具函数 ──────────────────────────────────────────

def speed_to_status(speed):
    if speed < 40:
        return "CONGESTION"
    elif speed < 60:
        return "WARNING"
    return "NORMAL"

def load_history(section_id, limit=100):
    """从 traffic_history 读取路段历史均速序列，不足时回退到 traffic_data"""
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            # 先取路段名
            cur.execute("SELECT section_name FROM traffic_data WHERE section_id = %s LIMIT 1", (section_id,))
            row = cur.fetchone()
            sec_name = row[0] if row else ""

            # 用路段名模糊匹配历史表（去掉编号前缀后匹配）
            cur.execute("""
                SELECT avg_speed, collect_time FROM traffic_history
                WHERE section_name LIKE %s OR section_name = %s
                ORDER BY collect_time DESC
                LIMIT %s
            """, (f"%{sec_name}%", sec_name, limit))
            rows = cur.fetchall()

            # 历史表不足时回退到实时表
            if len(rows) < 10:
                cur.execute("""
                    SELECT avg_speed, collect_time FROM traffic_data
                    WHERE section_id = %s
                    ORDER BY collect_time DESC
                    LIMIT %s
                """, (section_id, limit))
                rows = cur.fetchall()
        rows = list(reversed(rows))
        speeds = [float(r[0]) for r in rows]
        times  = [r[1] for r in rows]
        return speeds, times
    finally:
        conn.close()

def load_all_sections():
    """读取所有有数据的路段（含方向）"""
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT section_id, section_name, IFNULL(direction, '')
                FROM traffic_data
                GROUP BY section_id, section_name, direction
                ORDER BY section_id
            """)
            return cur.fetchall()
    finally:
        conn.close()

def save_predictions(predictions):
    """批量写入预测结果（先删旧数据再插入，保证时间最新）"""
    if not predictions:
        return
    # 取本批次涉及的所有 section_id
    section_ids = list({p[0] for p in predictions})
    insert_sql = """
        INSERT INTO traffic_prediction
            (section_id, section_name, predict_time, pred_speed, pred_status, confidence, direction, create_time)
        VALUES (%s, %s, %s, %s, %s, %s, %s, NOW())
    """
    conn = pymysql.connect(**DB_CONFIG)
    try:
        with conn.cursor() as cur:
            # 删除这些路段的旧预测
            fmt = ','.join(['%s'] * len(section_ids))
            cur.execute(f"DELETE FROM traffic_prediction WHERE section_id IN ({fmt})", section_ids)
            cur.executemany(insert_sql, predictions)
        conn.commit()
        logger.info("预测结果写入：%d 条", len(predictions))
    except Exception as e:
        conn.rollback()
        logger.error("写入预测失败：%s", e)
    finally:
        conn.close()

# ── LSTM 模型 ─────────────────────────────────────────

def build_model(seq_len, pred_steps):
    from tensorflow.keras.models import Sequential
    from tensorflow.keras.layers import LSTM, Dense, Dropout
    model = Sequential([
        LSTM(64, input_shape=(seq_len, 1), return_sequences=True),
        Dropout(0.2),
        LSTM(32),
        Dropout(0.2),
        Dense(pred_steps)
    ])
    model.compile(optimizer='adam', loss='mse')
    return model

def normalize(arr):
    mn, mx = min(arr), max(arr)
    if mx == mn:
        return [0.5] * len(arr), mn, mx
    return [(x - mn) / (mx - mn) for x in arr], mn, mx

def denormalize(arr, mn, mx):
    return [x * (mx - mn) + mn for x in arr]

def make_sequences(speeds, seq_len, pred_steps):
    X, y = [], []
    for i in range(len(speeds) - seq_len - pred_steps + 1):
        X.append(speeds[i:i + seq_len])
        y.append(speeds[i + seq_len:i + seq_len + pred_steps])
    return np.array(X), np.array(y)

def train_and_predict(section_id, section_name, speeds, last_time, force_train=False, direction=""):
    """训练 LSTM 并预测未来 PRED_STEPS 步，优先使用历史预处理数据"""
    from tensorflow.keras.models import load_model

    os.makedirs(MODEL_DIR, exist_ok=True)
    safe_id    = section_id.replace("/", "_").replace("-", "_")
    model_path = os.path.join(MODEL_DIR, f"lstm_{safe_id}.keras")  # 改用 .keras 格式
    X_path     = os.path.join(MODEL_DIR, f"X_{safe_id}.npy")
    y_path     = os.path.join(MODEL_DIR, f"y_{safe_id}.npy")

    norm_speeds, mn, mx = normalize(speeds)

    # 数据不足时用均值预测
    if len(speeds) < MIN_SAMPLES:
        logger.warning("%s 历史数据不足（%d条），使用均值预测", section_name, len(speeds))
        avg = np.mean(speeds[-3:]) if len(speeds) >= 3 else np.mean(speeds)
        return _build_result(section_id, section_name, [avg] * PRED_STEPS, last_time, confidence=0.5, direction=direction)

    # 优先加载历史预处理数据训练
    if os.path.exists(X_path) and os.path.exists(y_path) and not force_train:
        X_hist = np.load(X_path)
        y_hist = np.load(y_path)
        # 只取速度特征列（第0列）做简化训练
        X_train = X_hist[:, :, 0:1]
        y_train = y_hist
        logger.debug("%s 使用历史数据训练：%d 样本", section_name, len(X_train))
    else:
        # 回退到实时数据
        X_rt, y_rt = make_sequences(norm_speeds, SEQ_LEN, PRED_STEPS)
        if len(X_rt) == 0:
            avg = np.mean(speeds[-SEQ_LEN:])
            return _build_result(section_id, section_name, [avg] * PRED_STEPS, last_time, confidence=0.5, direction=direction)
        X_train = X_rt.reshape(X_rt.shape[0], X_rt.shape[1], 1)
        y_train = y_rt

    # 加载或训练模型
    if os.path.exists(model_path) and not force_train:
        try:
            model = load_model(model_path)
        except Exception:
            logger.warning("模型加载失败，重新训练：%s", model_path)
            os.remove(model_path)
            model = build_model(SEQ_LEN, PRED_STEPS)
            model.fit(X_train, y_train,
                      epochs=50, batch_size=min(32, len(X_train)),
                      verbose=0,
                      validation_split=0.1 if len(X_train) > 20 else 0.0)
            model.save(model_path)
    else:
        model = build_model(SEQ_LEN, PRED_STEPS)
        model.fit(X_train, y_train,
                  epochs=50, batch_size=min(32, len(X_train)),
                  verbose=0,
                  validation_split=0.1 if len(X_train) > 20 else 0.0)
        model.save(model_path)
        logger.info("模型已保存：%s（训练样本：%d）", model_path, len(X_train))

    # 用最新实时序列预测
    last_seq = np.array(norm_speeds[-SEQ_LEN:]).reshape(1, SEQ_LEN, 1)
    pred_norm = model.predict(last_seq, verbose=0)[0]
    pred_speeds = denormalize(pred_norm.tolist(), mn, mx)
    pred_speeds = [max(0.0, min(150.0, s)) for s in pred_speeds]

    # 置信度估算
    val_size = max(1, len(X_train) // 5)
    val_pred = model.predict(X_train[-val_size:], verbose=0)
    mae = float(np.mean(np.abs(val_pred - y_train[-val_size:]))) * (mx - mn)
    confidence = max(0.0, min(1.0, 1.0 - mae / 50.0))

    return _build_result(section_id, section_name, pred_speeds, last_time, confidence, direction=direction)

def _build_result(section_id, section_name, pred_speeds, last_time, confidence, direction=""):
    """构建预测结果行列表，预测时间基于当前时间往后推"""
    rows = []
    interval_minutes = 180
    now = datetime.now()
    for i, speed in enumerate(pred_speeds):
        predict_time = now + timedelta(minutes=interval_minutes * (i + 1))
        rows.append((
            section_id,
            section_name,
            predict_time.strftime("%Y-%m-%d %H:%M:%S"),
            round(speed, 2),
            speed_to_status(speed),
            round(confidence, 3),
            direction
        ))
    return rows

# ── 主流程 ────────────────────────────────────────────

def run_predict(force_train=False):
    logger.info("═" * 50)
    logger.info("开始 LSTM 预测 %s", datetime.now().strftime("%Y-%m-%d %H:%M:%S"))

    sections = load_all_sections()
    if not sections:
        logger.warning("traffic_data 表无数据，跳过预测")
        return

    all_predictions = []
    for section_id, section_name, direction in sections:
        speeds, times = load_history(section_id, limit=200)
        if not speeds:
            continue
        last_time = times[-1] if times else datetime.now()
        try:
            rows = train_and_predict(section_id, section_name, speeds, last_time, force_train, direction)
            all_predictions.extend(rows)
        except Exception as e:
            logger.error("路段 %s 预测失败：%s", section_name, e)

    save_predictions(all_predictions)
    logger.info("预测完成，共 %d 条结果", len(all_predictions))

if __name__ == "__main__":
    force_train = "--train" in sys.argv
    run_predict(force_train)
