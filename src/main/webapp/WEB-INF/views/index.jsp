<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="initial-scale=1.0, user-scalable=no, width=device-width">
    <title>高速交通流量实时检测预警系统 — 交管端</title>
    <link rel="stylesheet" href="${pageContext.request.contextPath}/static/css/index.css">
</head>
<body>

<!-- 顶部标题栏 + 导航 -->
<div class="top-bar">
    <div class="top-bar-title">
        <div class="title">🚦 <span>高速交通流量</span>实时检测预警系统</div>
        <div class="right-info">
            <span id="adminUserLabel">广州市全域监控</span>
            <span class="clock" id="clock">--</span>
        </div>
    </div>
    <div class="nav-bar">
        <div class="nav-tab active" id="tab-map"      onclick="switchTab('map')">🗺 地图监控</div>
        <div class="nav-tab"        id="tab-alerts"   onclick="switchTab('alerts')">⚠ 预警处置</div>
        <div class="nav-tab"        id="tab-sections" onclick="switchTab('sections')">🛣 路段管理</div>
        <div class="nav-tab"        id="tab-stats"    onclick="switchTab('stats')">📊 统计分析</div>
        <div class="nav-tab"        id="tab-settings" onclick="switchTab('settings')">⚙ 系统设置</div>
        <div class="nav-bar-right">
            <a href="${pageContext.request.contextPath}/public" target="_blank"
               style="padding:5px 14px;font-size:12px;border-radius:5px;border:1px solid rgba(100,200,100,0.4);
                      background:rgba(0,120,60,0.3);color:#4d4;text-decoration:none;margin-right:8px;white-space:nowrap;">
               🌐 公众端
            </a>
            <button class="logout-btn" onclick="doLogout()" title="退出登录">
                <span class="logout-icon">⏻</span>
                <span class="logout-text">退出登录</span>
            </button>
        </div>
    </div>
</div>

<!-- 地图容器 -->
<div id="map-container"></div>

<!-- 左侧控制面板 -->
<div class="side-panel">
    <div class="panel-title">▣ 图层控制</div>
    <div class="btn-group">
        <button class="ctrl-btn active" id="btnTraffic" onclick="toggleTraffic()">🟢 实时路况图层</button>
        <button class="ctrl-btn" id="btnPred" onclick="togglePredLayer()">🔷 预测图层</button>
        <button class="ctrl-btn" id="btnTheme" onclick="toggleTheme()">☀️ 切换白天模式</button>
    </div>
    <div class="panel-title">◎ 视角</div>
    <div class="btn-group">
        <button class="ctrl-btn" onclick="map.setZoom(map.getZoom()+1)">＋ 放大</button>
        <button class="ctrl-btn" onclick="map.setZoom(map.getZoom()-1)">－ 缩小</button>
        <button class="ctrl-btn" onclick="resetView()">⌂ 回到广州</button>
    </div>
    <div class="panel-title">↺ 数据</div>
    <div class="btn-group">
        <button class="ctrl-btn" onclick="loadAlerts()">刷新预警列表</button>
    </div>
</div>

<!-- 路况图例 -->
<div class="legend">
    <div class="panel-title">路况图例</div>
    <div class="legend-item"><div class="legend-dot" style="background:#00b050"></div>畅通</div>
    <div class="legend-item"><div class="legend-dot" style="background:#ffbf00"></div>缓行</div>
    <div class="legend-item"><div class="legend-dot" style="background:#e00000"></div>拥堵</div>
    <div class="legend-item"><div class="legend-dot" style="background:#888"></div>未知</div>
    <div style="margin-top:8px;padding-top:6px;border-top:1px solid rgba(100,160,255,0.15);font-size:11px;color:#789;">🔷 菱形 = LSTM预测</div>
</div>

<!-- 右侧预警面板（地图模式） -->
<div class="alert-panel">
    <div class="panel-title">🚧 拥堵预警 &nbsp;<span class="alert-count" id="alertCount">0</span></div>
    <div id="alertList"><p class="no-data">加载中...</p></div>
</div>

<!-- 底部状态栏 -->
<div class="stat-bar">
    <div class="s-item"><div class="s-dot"></div>实时监控中</div>
    <div class="s-item">拥堵路段 <span class="s-val" id="statAlert">-</span></div>
    <div class="s-item">监控路段 <span class="s-val" id="statSection">-</span></div>
    <div class="s-item">刷新间隔 <span class="s-val">30s</span></div>
</div>

<!-- 路况信息弹窗 -->
<div class="road-popup" id="roadPopup">
    <span class="rp-close" onclick="closePopup()">✕</span>
    <div class="rp-name" id="popRoadName">--</div>
    <div class="rp-row"><span>路况状态</span><span id="popStatus">--</span></div>
    <div class="rp-row"><span>行驶方向</span><span id="popDir">--</span></div>
    <div class="rp-row"><span>平均速度</span><span id="popSpeed">--</span></div>
</div>

<!-- ══ 预警处置面板 ══ -->
<div class="page-panel" id="panel-alerts">
    <div class="pp-title" style="display:flex;justify-content:space-between;align-items:center;">
        <span>⚠ 预警处置</span>
        <div style="display:flex;gap:10px;align-items:center;">
            <select id="filterLevel" onchange="renderAlertTable()" class="filter-select">
                <option value="">全部级别</option>
                <option value="HIGH">高危</option>
                <option value="MEDIUM">中危</option>
                <option value="LOW">低危</option>
            </select>
            <select id="filterStatus" onchange="renderAlertTable()" class="filter-select">
                <option value="">全部状态</option>
                <option value="ACTIVE">活跃</option>
                <option value="RESOLVED">已解除</option>
            </select>
            <button class="filter-btn" onclick="loadAlertTable()">刷新</button>
            <span style="font-size:12px;color:#789;">共 <span id="tableTotal">0</span> 条</span>
        </div>
    </div>

    <!-- 统计概览 -->
    <div class="admin-stat-row">
        <div class="admin-stat-card"><div class="asv" id="adm-total-alert">-</div><div class="asl">活跃预警</div></div>
        <div class="admin-stat-card"><div class="asv" id="adm-high-alert">-</div><div class="asl">高危预警</div></div>
        <div class="admin-stat-card"><div class="asv" id="adm-section-count">-</div><div class="asl">监控路段</div></div>
        <div class="admin-stat-card"><div class="asv" id="adm-resolved-today">-</div><div class="asl">今日已处置</div></div>
    </div>

    <table class="alert-table">
        <thead>
            <tr>
                <th>路段名称</th>
                <th>预警类型</th>
                <th>级别</th>
                <th>状态</th>
                <th>描述</th>
                <th>预警时间</th>
                <th style="width:140px;">操作</th>
            </tr>
        </thead>
        <tbody id="alertTableBody">
            <tr><td colspan="7" class="no-data" style="text-align:center;padding:20px;">加载中...</td></tr>
        </tbody>
    </table>
</div>

<!-- ══ 路段管理面板 ══ -->
<div class="page-panel" id="panel-sections">
    <div class="pp-title" style="display:flex;justify-content:space-between;align-items:center;">
        <span>🛣 路段管理</span>
        <div style="display:flex;gap:8px;">
            <button class="filter-btn" onclick="openModal('addSectionModal')">＋ 新增路段</button>
            <button class="filter-btn" onclick="loadAdminSections()">刷新</button>
        </div>
    </div>
    <div class="admin-stat-row">
        <div class="admin-stat-card"><div class="asv" id="sec-total-count">-</div><div class="asl">路段总数</div></div>
        <div class="admin-stat-card"><div class="asv" id="sec-active-count">-</div><div class="asl">正常运营</div></div>
        <div class="admin-stat-card"><div class="asv" id="sec-cong-count">-</div><div class="asl">当前拥堵</div></div>
        <div class="admin-stat-card"><div class="asv" id="sec-warn-count">-</div><div class="asl">当前缓行</div></div>
    </div>
    <table class="alert-table">
        <thead>
            <tr>
                <th>路段编号</th>
                <th>路段名称</th>
                <th>所属高速</th>
                <th>车道数</th>
                <th>限速(km/h)</th>
                <th>当前路况</th>
                <th>状态</th>
                <th style="width:80px;">操作</th>
            </tr>
        </thead>
        <tbody id="adminSectionBody">
            <tr><td colspan="8" class="no-data" style="text-align:center;padding:16px;">加载中...</td></tr>
        </tbody>
    </table>
</div>

<!-- ══ 统计分析面板 ══ -->
<div class="page-panel" id="panel-stats">
    <div class="pp-title" style="display:flex;justify-content:space-between;align-items:center;">
        <span>📊 统计分析</span>
        <div style="display:flex;gap:8px;align-items:center;">
            <select id="statsSection" class="filter-select" onchange="refreshCharts()" style="min-width:140px;">
                <option value="">全部路段</option>
            </select>
            <select id="statsHours" class="filter-select" onchange="refreshCharts()">
                <option value="6">近6小时</option>
                <option value="12">近12小时</option>
                <option value="24" selected>近24小时</option>
                <option value="48">近48小时</option>
            </select>
            <button class="filter-btn" onclick="refreshCharts()">刷新</button>
        </div>
    </div>

    <!-- 概览卡片 -->
    <div class="admin-stat-row" style="margin-bottom:16px;">
        <div class="admin-stat-card">
            <div class="asv" id="stat-normal" style="color:#00b050;">-</div>
            <div class="asl">畅通路段</div>
        </div>
        <div class="admin-stat-card">
            <div class="asv" id="stat-warning" style="color:#ffbf00;">-</div>
            <div class="asl">缓行路段</div>
        </div>
        <div class="admin-stat-card">
            <div class="asv" id="stat-congestion" style="color:#e00000;">-</div>
            <div class="asl">拥堵路段</div>
        </div>
        <div class="admin-stat-card">
            <div class="asv" id="stat-alert-active">-</div>
            <div class="asl">活跃预警</div>
        </div>
        <div class="admin-stat-card">
            <div class="asv" id="stat-avg-speed">-</div>
            <div class="asl">全网均速(km/h)</div>
        </div>
        <div class="admin-stat-card">
            <div class="asv" id="stat-data-count">-</div>
            <div class="asl">采集记录(近24h)</div>
        </div>
    </div>

    <!-- 图表区 -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;">
        <div class="admin-card">
            <div class="ac-title">🚗 车流速度趋势</div>
            <div id="chartSpeed" style="height:240px;"></div>
        </div>
        <div class="admin-card">
            <div class="ac-title">🔴 路况状态分布</div>
            <div id="chartStatusPie" style="height:240px;"></div>
        </div>
        <div class="admin-card">
            <div class="ac-title">⚠ 预警时段分布</div>
            <div id="chartAlertHour" style="height:240px;"></div>
        </div>
        <div class="admin-card">
            <div class="ac-title">🏆 预警级别占比</div>
            <div id="chartAlertLevel" style="height:240px;"></div>
        </div>
        <div class="admin-card" style="grid-column:1/-1;">
            <div class="ac-title">📍 路段预警频次 Top10</div>
            <div id="chartSectionTop" style="height:220px;"></div>
        </div>
    </div>

    <!-- 路段路况汇总表 -->
    <div class="admin-card" style="margin-top:16px;">
        <div class="ac-title" style="display:flex;justify-content:space-between;">
            <span>📋 路段路况汇总</span>
            <span style="font-size:11px;color:#789;font-weight:normal;">最新采集数据</span>
        </div>
        <table class="alert-table" id="statsRoadTable">
            <thead>
                <tr>
                    <th>路段名称</th>
                    <th>路况</th>
                    <th>均速(km/h)</th>
                    <th>车流量(辆)</th>
                    <th>车道占有率</th>
                    <th>采集时间</th>
                </tr>
            </thead>
            <tbody id="statsRoadBody">
                <tr><td colspan="6" class="no-data" style="text-align:center;padding:16px;">加载中...</td></tr>
            </tbody>
        </table>
    </div>

    <!-- LSTM 预测结果 -->
    <div class="admin-card" style="margin-top:16px;">
        <div class="ac-title" style="display:flex;justify-content:space-between;align-items:center;">
            <span>🤖 LSTM 短时流量预测</span>
            <div style="display:flex;gap:8px;align-items:center;">
                <select id="predSection" class="filter-select" onchange="loadPrediction()" style="min-width:140px;">
                    <option value="">选择路段</option>
                </select>
                <span style="font-size:11px;color:#789;">预测未来 3 个时间步（约9小时）</span>
            </div>
        </div>
        <div id="chartPrediction" style="height:220px;"></div>
        <div id="predTable" style="margin-top:8px;font-size:12px;"></div>
    </div>
</div>

<!-- ══ 系统设置面板 ══ -->
<div class="page-panel" id="panel-settings">
    <div class="pp-title">⚙ 系统设置</div>
    <div class="settings-grid">
        <!-- 账号安全 -->
        <div class="admin-card">
            <div class="ac-title">🔑 账号安全</div>
            <div class="settings-form">
                <div class="form-row">
                    <label>原密码</label>
                    <input type="password" id="oldPassword" class="modal-input" placeholder="请输入原密码">
                </div>
                <div class="form-row">
                    <label>新密码</label>
                    <input type="password" id="newPassword" class="modal-input" placeholder="请输入新密码（≥4位）">
                </div>
                <div class="form-row">
                    <label>确认密码</label>
                    <input type="password" id="confirmPassword" class="modal-input" placeholder="再次输入新密码">
                </div>
                <div class="modal-error" id="pwdError"></div>
                <div style="text-align:right;">
                    <button class="modal-btn-confirm" onclick="doChangePassword()">修改密码</button>
                </div>
            </div>
        </div>

        <!-- 高德 JS API Key -->
        <div class="admin-card">
            <div class="ac-title">🗺 高德 JS API Key</div>
            <div class="settings-form">
                <p style="font-size:12px;color:#789;margin-bottom:12px;">修改后需刷新页面才能生效。</p>
                <div class="form-row">
                    <label>当前 Key</label>
                    <input type="text" id="currentAmapKey" class="modal-input" readonly
                           style="color:#5af;font-size:11px;letter-spacing:0.5px;">
                </div>
                <div class="form-row">
                    <label>新 Key</label>
                    <input type="text" id="newAmapKey" class="modal-input" placeholder="粘贴新的高德 API Key">
                </div>
                <div class="modal-error" id="amapKeyError"></div>
                <div style="text-align:right;">
                    <button class="modal-btn-confirm" onclick="doUpdateAmapKey()">保存</button>
                </div>
            </div>
        </div>

        <!-- 安全密钥 -->
        <div class="admin-card">
            <div class="ac-title">🔐 JS API 安全密钥</div>
            <div class="settings-form">
                <p style="font-size:12px;color:#789;margin-bottom:12px;">修改后需刷新页面才能生效。</p>
                <div class="form-row">
                    <label>当前密钥</label>
                    <input type="text" id="currentSecCode" class="modal-input" readonly
                           style="color:#5af;font-size:11px;letter-spacing:0.5px;">
                </div>
                <div class="form-row">
                    <label>新密钥</label>
                    <input type="text" id="newSecCode" class="modal-input" placeholder="粘贴新的安全密钥">
                </div>
                <div class="modal-error" id="secCodeError"></div>
                <div style="text-align:right;">
                    <button class="modal-btn-confirm" onclick="doUpdateSecCode()">保存</button>
                </div>
            </div>
        </div>

        <!-- Web 服务 Key -->
        <div class="admin-card">
            <div class="ac-title">🔧 Web 服务 Key</div>
            <div class="settings-form">
                <p style="font-size:12px;color:#789;margin-bottom:12px;">用于路线规划和地理编码，需申请「Web服务」类型 Key。</p>
                <div class="form-row">
                    <label>当前 Key</label>
                    <input type="text" id="currentWsKey" class="modal-input" readonly
                           style="color:#5af;font-size:11px;letter-spacing:0.5px;">
                </div>
                <div class="form-row">
                    <label>新 Key</label>
                    <input type="text" id="newWsKey" class="modal-input" placeholder="粘贴新的 Web 服务 Key">
                </div>
                <div class="modal-error" id="wsKeyError"></div>
                <div style="text-align:right;">
                    <button class="modal-btn-confirm" onclick="doUpdateWsKey()">保存</button>
                </div>
            </div>
        </div>
    </div>
</div>

<!-- ══ 预警详情弹窗 ══ -->
<div class="modal-mask" id="alertDetailModal">
    <div class="modal-box" style="width:460px;">
        <div class="modal-title" id="alertDetailTitle">⚠ 预警详情</div>
        <div class="modal-body" style="padding-bottom:4px;">
            <div id="alertDetailContent" style="font-size:13px;color:#cde;line-height:1.8;"></div>
            <div style="margin-top:12px;padding-top:10px;border-top:1px solid rgba(100,160,255,0.15);">
                <div style="font-size:12px;color:#7af;margin-bottom:6px;">🌤 关联气象信息</div>
                <div id="alertWeatherContent" style="font-size:12px;color:#9bb;">加载中...</div>
            </div>
        </div>
        <div class="modal-footer">
            <button class="modal-btn-cancel" onclick="closeModal('alertDetailModal')">关闭</button>
        </div>
    </div>
</div>

<!-- ══ 新增路段弹窗 ══ -->
<div class="modal-mask" id="addSectionModal">
    <div class="modal-box" style="width:400px;">
        <div class="modal-title">🛣 新增路段</div>
        <div class="modal-body">
            <div class="form-row">
                <label>路段编号</label>
                <input type="text" id="sec-sectionId" class="modal-input" placeholder="如：GZ-G4-003">
            </div>
            <div class="form-row">
                <label>路段名称</label>
                <input type="text" id="sec-sectionName" class="modal-input" placeholder="如：机场高速广州段3">
            </div>
            <div class="form-row">
                <label>所属高速</label>
                <input type="text" id="sec-highway" class="modal-input" placeholder="如：G4京港澳高速">
            </div>
            <div class="form-row">
                <label>起始里程</label>
                <input type="number" id="sec-startMileage" class="modal-input" placeholder="km" step="0.1" min="0">
            </div>
            <div class="form-row">
                <label>结束里程</label>
                <input type="number" id="sec-endMileage" class="modal-input" placeholder="km" step="0.1" min="0">
            </div>
            <div class="form-row">
                <label>车道数</label>
                <input type="number" id="sec-laneCount" class="modal-input" placeholder="如：4" min="1" max="12">
            </div>
            <div class="form-row">
                <label>限速(km/h)</label>
                <input type="number" id="sec-speedLimit" class="modal-input" placeholder="如：120" min="20" max="200">
            </div>
            <div class="modal-error" id="secError"></div>
        </div>
        <div class="modal-footer">
            <button class="modal-btn-cancel" onclick="closeModal('addSectionModal')">取消</button>
            <button class="modal-btn-confirm" onclick="doAddSection()">确认新增</button>
        </div>
    </div>
</div>

<!-- 高德地图 JS API v2 -->
<script>window._AMapSecurityConfig = { securityJsCode: '${amapSecCode}' };</script>
<script src="https://webapi.amap.com/maps?v=2.0&key=${amapKey}&plugin=AMap.TileLayer.Traffic"></script>
<!-- ECharts -->
<script src="https://cdn.jsdelivr.net/npm/echarts@5/dist/echarts.min.js"></script>
<script>var CTX_PATH = '${pageContext.request.contextPath}';</script>
<script src="${pageContext.request.contextPath}/static/js/index.js"></script>
</body>
</html>
