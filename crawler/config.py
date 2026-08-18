# 高德 Web 服务 API Key
AMAP_KEY = "28b1c266522a50727c4d3e2aa3402db1"

# 广州市行政区划编码
GUANGZHOU_ADCODE = "440100"

# 高德交通态势 - 路名查询接口
TRAFFIC_ROAD_URL = "https://restapi.amap.com/v3/traffic/status/road"

# 高德交通态势 - 矩形区域接口（备用，用于补充抓取）
TRAFFIC_RECTANGLE_URL = "https://restapi.amap.com/v3/traffic/status/rectangle"

# 道路等级过滤：1=高速公路（只保留高速）
ROAD_LEVEL = 1

# 广州市主要高速公路路名列表
# 注意：路名需与高德地图数据库中的实际名称一致（已通过接口验证）
GUANGZHOU_HIGHWAYS = [
    # 国家高速（需带编号前缀）
    "S81广州环城高速",   # 广州环城高速
    "G4京港澳高速",      # 京港澳高速（广深段）
    "S3广深沿江高速",    # 广深沿江高速
    "G4W广澳高速",       # 广澳高速
    "广清高速",          # 广清高速（无需前缀）
    # 城市快速路
    "华南快速干线",
    "内环路",            # 广州内环路
    "新光快速",
    "南沙港快速",
    "南沙大道",
]

# 请求间隔（秒）
REQUEST_INTERVAL = 0.6

# 输出目录
OUTPUT_DIR = "output"
