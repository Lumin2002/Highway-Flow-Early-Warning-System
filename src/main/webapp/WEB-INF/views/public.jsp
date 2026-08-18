<%@ page contentType="text/html;charset=UTF-8" language="java" %>
<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0">
    <title>广州高速路况 — 公众出行服务</title>
    <link rel="stylesheet" href="${pageContext.request.contextPath}/static/css/public.css">
</head>
<body>
<div id="app">

    <!-- 顶部栏 -->
    <header class="pub-header">
        <div class="pub-header-inner">
            <div class="pub-logo">🚦 <span>广州高速</span>出行服务</div>
            <div class="pub-header-right">
                <span class="pub-clock" id="pubClock">--</span>
                <button onclick="openAdminLogin()"
                   style="padding:5px 12px;font-size:12px;border-radius:5px;border:1px solid rgba(100,160,255,0.3);
                          background:rgba(0,60,120,0.3);color:#7af;cursor:pointer;margin-right:6px;white-space:nowrap;">
                   🛡 交管端
                </button>
                <button class="pub-notify-btn" id="notifyBtn" onclick="toggleNotify()">🔔 预警推送</button>
                <button class="pub-notify-btn" id="themeBtn" onclick="togglePubTheme()">🌙 夜间</button>
            </div>
        </div>
    </header>

    <!-- 预警推送横幅 -->
    <div class="alert-banner" id="alertBanner" style="display:none;"></div>

    <!-- 主体 -->
    <main class="pub-main">

        <!-- 左栏：地图 + 搜索 -->
        <section class="pub-map-col">
            <div class="pub-search-bar">
                <input type="text" id="searchInput" class="pub-search-input"
                       placeholder="🔍 搜索路段名称（如：环城高速）"
                       oninput="onSearchInput(this.value)">
                <button class="pub-search-btn" onclick="doSearch()">查询</button>
                <button class="pub-loc-btn" onclick="locateMe()" title="定位到我的位置">📍</button>
            </div>
            <div id="pub-map" class="pub-map"></div>
            <!-- 图例 -->
            <div class="pub-legend">
                <span class="leg-item"><i style="background:#00b050"></i>畅通</span>
                <span class="leg-item"><i style="background:#ffbf00"></i>缓行</span>
                <span class="leg-item"><i style="background:#e00000"></i>拥堵</span>
                <span class="leg-item"><i style="background:#8b0000"></i>严重</span>
            </div>
        </section>

        <!-- 右栏：天气 + 预警列表 + 路线规划 -->
        <section class="pub-right-col">

            <!-- 天气卡片 -->
            <div class="pub-card weather-card">
                <div class="pub-card-title">
                    <span>🌤 广州天气</span>
                    <button class="pub-btn-sm" onclick="loadWeather()">刷新</button>
                </div>
                <!-- 区域切换 -->
                <div class="weather-district-tabs" id="weatherDistrictTabs"></div>
                <!-- 实况 -->
                <div id="weatherLive" class="weather-live">加载中...</div>
                <!-- 2小时内预测 -->
                <div class="weather-2h-title">⏱ 近2小时趋势</div>
                <div id="weather2h" class="weather-2h"></div>
                <!-- 4天预报 -->
                <div id="weatherForecast" class="weather-forecast"></div>
            </div>

            <!-- 拥堵预警列表 -->
            <div class="pub-card">
                <div class="pub-card-title">
                    <span>🚧 拥堵预警</span>
                    <div style="display:flex;gap:6px;">
                        <select id="filterStatus" class="pub-select" onchange="renderCongestion()">
                            <option value="">全部状态</option>
                            <option value="CONGESTION">拥堵</option>
                            <option value="WARNING">缓行</option>
                            <option value="NORMAL">畅通</option>
                        </select>
                        <button class="pub-btn-sm" onclick="loadCongestion()">刷新</button>
                    </div>
                </div>
                <div id="congestionList" class="pub-alert-list">
                    <p class="pub-no-data">加载中...</p>
                </div>
            </div>

            <!-- 路线规划 -->
            <div class="pub-card">
                <div class="pub-card-title">🧭 路线规划</div>
                <div class="pub-route-form">
                    <div class="route-input-wrap">
                        <input type="text" id="routeOrigin" class="pub-input" placeholder="起点（如：天河区）"
                               autocomplete="off" oninput="onAddrInput('origin')">
                    </div>
                    <div class="route-input-wrap">
                        <input type="text" id="routeDest" class="pub-input" placeholder="终点（如：番禺区）"
                               autocomplete="off" oninput="onAddrInput('dest')">
                    </div>
                    <div style="display:flex;gap:8px;">
                        <select id="routeMode" class="pub-select" style="flex:1;">
                            <option value="driving">🚗 驾车</option>
                            <option value="walking">🚶 步行</option>
                            <option value="transit">🚌 公交</option>
                        </select>
                        <button class="pub-btn" onclick="doRoutePlan()">规划</button>
                    </div>
                </div>
                <div id="routeResult" class="pub-route-result">输入起终点后点击规划</div>
                <!-- 路况提示 -->
                <div id="routeTrafficHint" style="display:none;" class="route-traffic-hint"></div>
                <div id="route-panel" class="pub-route-panel"></div>
                <div id="routeActions" style="display:none;margin-top:8px;">
                    <button class="pub-btn pub-btn-nav" onclick="openAmapNav()">📱 一键导航（高德）</button>
                    <button class="pub-btn" style="background:#f5f9ff;color:#1565c0;border:1px solid #c5d8f5;" onclick="clearRoute()">✕ 清除路线</button>
                </div>
            </div>

            <!-- 绕行建议 -->
            <div class="pub-card" id="detourCard" style="display:none;">
                <div class="pub-card-title">🔄 绕行建议</div>
                <div id="detourContent" class="pub-route-result"></div>
            </div>

        </section>
    </main>

    <!-- 预警详情弹窗 -->
    <div class="pub-modal-mask" id="pubAlertModal">
        <div class="pub-modal">
            <div class="pub-modal-title" id="pubModalTitle">预警详情</div>
            <div class="pub-modal-body" id="pubModalBody"></div>
            <div class="pub-modal-footer">
                <button class="pub-btn" onclick="closePubModal()">关闭</button>
                <button class="pub-btn pub-btn-nav" id="pubModalNavBtn" style="display:none;" onclick="navFromModal()">📱 导航前往</button>
            </div>
        </div>
    </div>

    <!-- 交管端登录弹窗 -->
    <div class="pub-modal-mask" id="adminLoginModal">
        <div class="pub-modal" style="max-width:340px;">
            <div class="pub-modal-title">🛡 交管端登录</div>
            <div class="pub-modal-body">
                <div style="margin-bottom:12px;">
                    <label style="display:block;font-size:12px;color:#5a7090;margin-bottom:4px;">账号</label>
                    <input type="text" id="pubAdminUsername" class="pub-admin-input"
                           placeholder="请输入账号" value="admin" autocomplete="username">
                </div>
                <div style="margin-bottom:12px;">
                    <label style="display:block;font-size:12px;color:#5a7090;margin-bottom:4px;">密码</label>
                    <input type="password" id="pubAdminPassword" class="pub-admin-input"
                           placeholder="请输入密码" autocomplete="current-password"
                           onkeydown="if(event.key==='Enter')doAdminLogin()">
                </div>
                <div id="pubAdminLoginError" style="font-size:12px;color:#e53935;min-height:18px;"></div>
            </div>
            <div class="pub-modal-footer">
                <button class="pub-btn" style="background:#e8f0fe;color:#1565c0;border:1px solid #c5d8f5;"
                        onclick="closeAdminLogin()">取消</button>
                <button class="pub-btn" id="pubAdminLoginBtn" onclick="doAdminLogin()">登录</button>
            </div>
        </div>
    </div>

</div>

<!-- 高德地图 -->
<script>window._AMapSecurityConfig = { securityJsCode: '${amapSecCode}' };</script>
<script src="https://webapi.amap.com/maps?v=2.0&key=${amapKey}&plugin=AMap.TileLayer.Traffic,AMap.Driving,AMap.Walking,AMap.Transfer,AMap.Geolocation,AMap.AutoComplete,AMap.Geocoder"></script>
<!-- Vue 3 CDN -->
<script src="https://cdn.jsdelivr.net/npm/vue@3/dist/vue.global.prod.js"></script>
<script>
    var CTX_PATH = '${pageContext.request.contextPath}';
</script>
<script src="${pageContext.request.contextPath}/static/js/public.js"></script>
</body>
</html>
