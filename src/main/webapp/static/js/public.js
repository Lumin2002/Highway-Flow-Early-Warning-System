/* ══ 公众端 JS ══ */

/* ── 昼夜主题切换 ── */
var pubIsDark = false;
function togglePubTheme() {
    pubIsDark = !pubIsDark;
    document.body.classList.toggle('dark-mode', pubIsDark);
    pubMap.setMapStyle(pubIsDark ? 'amap://styles/dark' : 'amap://styles/normal');
    var btn = document.getElementById('themeBtn');
    btn.textContent = pubIsDark ? '☀️ 白天' : '🌙 夜间';
}

/* ── 时钟 ── */
function updateClock() {
    var el = document.getElementById('pubClock');
    if (el) el.textContent = new Date().toLocaleString('zh-CN');
}
updateClock();
setInterval(updateClock, 1000);

/* ── 地图初始化 ── */
var GZ_CENTER = [113.264385, 23.129112];
var pubMap = new AMap.Map('pub-map', {
    center: GZ_CENTER, zoom: 11,
    mapStyle: 'amap://styles/normal',
    resizeEnable: true
});

var trafficLayer = new AMap.TileLayer.Traffic({ zIndex: 10, zooms: [7, 22], opacity: 0.85 });
trafficLayer.setMap(pubMap);

/* ── 预警标注 ── */
var pubAlertMarkers = [];
var pubAlertData    = [];   // 供路线规划路况分析使用
var notifyEnabled   = false;
var lastCongIds     = new Set();
var congestionData  = [];

var CONG_STATUS = {
    CONGESTION: { label: '拥堵', color: '#e00000', icon: '🔴', bg: '#fff0f0' },
    WARNING:    { label: '缓行', color: '#e65100', icon: '🟡', bg: '#fff8f0' },
    NORMAL:     { label: '畅通', color: '#00b050', icon: '🟢', bg: '#f0fff4' }
};

/* ── 拥堵标注 ── */
function clearPubMarkers() {
    pubAlertMarkers.forEach(function(m) { m.setMap(null); });
    pubAlertMarkers = [];
}

function loadCongestion() {
    var kw = (document.getElementById('searchInput').value || '').trim();
    var url = CTX_PATH + '/api/traffic/congestion' + (kw ? '?keyword=' + encodeURIComponent(kw) : '');
    fetch(url)
        .then(function(r) { return r.json(); })
        .then(function(result) {
            congestionData = (result.code === 200) ? (result.data || []) : [];
            renderCongestion();
            renderCongestionMarkers();
            checkNewCongestion();
        })
        .catch(function() {
            document.getElementById('congestionList').innerHTML = '<p class="pub-no-data">加载失败</p>';
        });
}

function renderCongestion() {
    var st = document.getElementById('filterStatus').value;
    var filtered = congestionData.filter(function(d) { return !st || d.status === st; });
    var el = document.getElementById('congestionList');
    if (!filtered.length) {
        el.innerHTML = '<p class="pub-no-data">暂无拥堵数据</p>';
        return;
    }
    el.innerHTML = filtered.map(function(d) {
        var s = CONG_STATUS[d.status] || CONG_STATUS.NORMAL;
        var speed = d.avgSpeed > 0 ? d.avgSpeed.toFixed(0) + ' km/h' : '--';
        var time  = d.collectTime ? new Date(d.collectTime).toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit'}) : '--';
        return '<div class="cong-item" style="border-left-color:' + s.color + ';background:' + s.bg + ';" '
            + 'onclick="showCongDetail(' + d.id + ')">'
            + '<div class="cong-header">'
            + '<span class="cong-name">' + (d.sectionName || '--') + '</span>'
            + '<span class="cong-badge" style="background:' + s.color + '">' + s.icon + ' ' + s.label + '</span>'
            + '</div>'
            + '<div class="cong-meta">'
            + '<span>🚗 ' + speed + '</span>'
            + '<span>📊 占有率 ' + (d.laneOccupancy || 0) + '%</span>'
            + '<span>🕐 ' + time + '</span>'
            + '</div>'
            + '</div>';
    }).join('');
}

function renderCongestionMarkers() {
    clearPubMarkers();
    congestionData.forEach(function(d) {
        if (!d.lng || !d.lat) return;
        var s = CONG_STATUS[d.status] || CONG_STATUS.NORMAL;
        var marker = new AMap.CircleMarker({
            center: [d.lng, d.lat], radius: 8,
            strokeColor: s.color, strokeWeight: 2,
            fillColor: s.color, fillOpacity: 0.7,
            zIndex: 30, cursor: 'pointer', extData: d
        });
        marker.on('click', function(e) { showCongDetail(e.target.getExtData().id); });
        marker.setMap(pubMap);
        pubAlertMarkers.push(marker);
    });
}

/* ── 拥堵推送 ── */
function toggleNotify() {
    notifyEnabled = !notifyEnabled;
    var btn = document.getElementById('notifyBtn');
    btn.classList.toggle('active', notifyEnabled);
    btn.textContent = notifyEnabled ? '🔔 推送已开启' : '🔔 预警推送';
}

function checkNewCongestion() {
    if (!notifyEnabled) return;
    var newCong = congestionData.filter(function(d) {
        return d.status === 'CONGESTION' && !lastCongIds.has(d.id);
    });
    if (newCong.length) {
        var banner = document.getElementById('alertBanner');
        banner.style.display = 'block';
        banner.innerHTML = '🚨 新增拥堵路段：' + newCong.slice(0, 3).map(function(d) {
            return '<b>' + d.sectionName + '</b>（' + (d.avgSpeed > 0 ? d.avgSpeed.toFixed(0) + 'km/h' : '严重拥堵') + '）';
        }).join('　|　')
        + '　<a href="#" onclick="document.getElementById(\'alertBanner\').style.display=\'none\';return false;" style="color:#ffcdd2;margin-left:12px;">✕</a>';
        setTimeout(function() { banner.style.display = 'none'; }, 8000);
    }
    congestionData.forEach(function(d) { lastCongIds.add(d.id); });
}

/* ── 拥堵详情弹窗 ── */
var modalNavLng, modalNavLat, modalNavName;

function showCongDetail(id) {
    var d = congestionData.find(function(x) { return x.id === id; });
    if (!d) return;
    var s = CONG_STATUS[d.status] || CONG_STATUS.NORMAL;
    document.getElementById('pubModalTitle').textContent = '🚧 ' + (d.sectionName || '路段详情');
    document.getElementById('pubModalBody').innerHTML =
        '<table style="width:100%;border-collapse:collapse;">'
        + row('路段', d.sectionName)
        + row('状态', '<span style="color:' + s.color + ';font-weight:bold;">' + s.icon + ' ' + s.label + '</span>')
        + row('速度', d.avgSpeed > 0 ? '<b>' + d.avgSpeed.toFixed(1) + '</b> km/h' : '--')
        + row('密度', d.density > 0 ? d.density.toFixed(1) + ' 辆/km' : '--')
        + row('占有率', (d.laneOccupancy || 0) + '%')
        + row('车流量', d.vehicleCount > 0 ? d.vehicleCount + ' 辆' : '--')
        + row('采集时间', d.collectTime ? new Date(d.collectTime).toLocaleString('zh-CN') : '--')
        + (d.lng ? row('建议', s.label === '拥堵' ? '⚠ 建议绕行或等待' : s.label === '缓行' ? '请保持车距，减速慢行' : '路况良好，正常通行') : '')
        + '</table>';
    var navBtn = document.getElementById('pubModalNavBtn');
    if (d.lng && d.lat) {
        modalNavLng = d.lng; modalNavLat = d.lat; modalNavName = d.sectionName;
        navBtn.style.display = '';
    } else {
        navBtn.style.display = 'none';
    }
    document.getElementById('pubAlertModal').classList.add('show');
    if (d.lng && d.lat) pubMap.setZoomAndCenter(14, [d.lng, d.lat]);
}

function row(label, val) {
    return '<tr><td style="color:#5a7090;padding:4px 8px 4px 0;width:60px;vertical-align:top;">' + label + '</td>'
         + '<td style="padding:4px 0;">' + (val || '--') + '</td></tr>';
}

function closePubModal() {
    document.getElementById('pubAlertModal').classList.remove('show');
}

function navFromModal() {
    var url = 'https://uri.amap.com/navigation?to=' + modalNavLng + ',' + modalNavLat
            + ',' + encodeURIComponent(modalNavName || '拥堵路段')
            + '&mode=car&callnative=1';
    window.open(url, '_blank');
}

/* ── 搜索 ── */
var searchTimer;
function onSearchInput(val) {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function() { loadCongestion(); }, 400);
}
function doSearch() { loadCongestion(); }

/* ── 定位到当前位置 ── */
function locateMe() {
    if (!navigator.geolocation) { alert('浏览器不支持定位'); return; }
    navigator.geolocation.getCurrentPosition(function(pos) {
        var lng = pos.coords.longitude, lat = pos.coords.latitude;
        pubMap.setZoomAndCenter(13, [lng, lat]);
        new AMap.Marker({ position: [lng, lat], title: '我的位置',
            content: '<div style="width:12px;height:12px;border-radius:50%;background:#1565c0;border:2px solid #fff;box-shadow:0 0 6px #1565c0;"></div>',
            offset: new AMap.Pixel(-6, -6) }).setMap(pubMap);
    }, function() { alert('定位失败，请检查浏览器权限'); });
}

/* ── 路线规划（JS API 2.0 原生插件） ── */
var currentRouter = null;
var routeOriginCoord = null, routeDestCoord = null;
var selectedCoord = { origin: null, dest: null };

/* ── AutoComplete 地址搜索建议 ── */
var acOrigin = null, acDest = null;

function initAutoComplete() {
    AMap.plugin('AMap.AutoComplete', function() {
        acOrigin = new AMap.AutoComplete({ city: '广州', citylimit: false, input: 'routeOrigin' });
        acDest   = new AMap.AutoComplete({ city: '广州', citylimit: false, input: 'routeDest' });

        acOrigin.on('select', function(e) {
            selectedCoord.origin = e.poi && e.poi.location
                ? [e.poi.location.getLng(), e.poi.location.getLat()] : null;
            document.getElementById('routeOrigin').value = e.poi.name;
        });
        acDest.on('select', function(e) {
            selectedCoord.dest = e.poi && e.poi.location
                ? [e.poi.location.getLng(), e.poi.location.getLat()] : null;
            document.getElementById('routeDest').value = e.poi.name;
        });
    });
}

function onAddrInput(field) {
    selectedCoord[field] = null; // 手动输入时清除已选坐标
}

function doRoutePlan() {
    var originVal = document.getElementById('routeOrigin').value.trim();
    var destVal   = document.getElementById('routeDest').value.trim();
    var mode      = document.getElementById('routeMode').value;
    var resEl     = document.getElementById('routeResult');
    var actEl     = document.getElementById('routeActions');
    if (!originVal || !destVal) { resEl.textContent = '请填写起点和终点'; return; }

    resEl.textContent = '规划中...';
    actEl.style.display = 'none';
    document.getElementById('route-panel').innerHTML = '';

    // 清除上一次路线
    if (currentRouter) { try { currentRouter.clear(); } catch(e) {} currentRouter = null; }

    AMap.plugin(['AMap.Driving', 'AMap.Walking', 'AMap.Transfer'], function() {
        var opts = { map: pubMap, panel: 'route-panel', hideMarkers: false };

        if (mode === 'driving') {
            currentRouter = new AMap.Driving(opts);
        } else if (mode === 'walking') {
            currentRouter = new AMap.Walking(opts);
        } else {
            currentRouter = new AMap.Transfer(Object.assign({}, opts, { city: '广州市' }));
        }

        var origin = selectedCoord.origin
            ? new AMap.LngLat(selectedCoord.origin[0], selectedCoord.origin[1])
            : { keyword: originVal, city: '广州' };
        var dest = selectedCoord.dest
            ? new AMap.LngLat(selectedCoord.dest[0], selectedCoord.dest[1])
            : { keyword: destVal, city: '广州' };

        currentRouter.search(origin, dest, function(status, result) {
            if (status === 'complete') {
                resEl.innerHTML = '';
                // 提取距离和时间
                var route = null;
                if (mode === 'transit') {
                    route = result.plans && result.plans[0];
                } else {
                    route = result.routes && result.routes[0];
                }
                if (route) {
                    var dist = route.distance >= 1000
                        ? (route.distance / 1000).toFixed(1) + ' km' : route.distance + ' m';
                    var mins = Math.round((route.time || 0) / 60);
                    var modeLabel = { driving: '🚗 驾车', walking: '🚶 步行', transit: '🚌 公交' };
                    resEl.innerHTML = '<b>' + originVal + '</b> → <b>' + destVal + '</b>　'
                        + modeLabel[mode] + '：<b>' + dist + '</b>，约 <b>' + mins + ' 分钟</b>';
                    // 记录坐标用于导航
                    try {
                        var s = route.steps || (route.segments && route.segments[0] && route.segments[0].walking && route.segments[0].walking.steps);
                        if (s && s[0] && s[0].start_location) {
                            var sl = s[0].start_location;
                            routeOriginCoord = [sl.getLng ? sl.getLng() : sl.lng, sl.getLat ? sl.getLat() : sl.lat];
                        }
                    } catch(e) {}
                }
                checkDetour();
                analyzeRouteTraffic(route, mode);
                actEl.style.display = '';
            } else {
                resEl.textContent = '规划失败（' + status + '），请检查起终点';
            }
        });
    });
}

function clearRoute() {
    if (currentRouter) { try { currentRouter.clear(); } catch(e) {} currentRouter = null; }
    document.getElementById('routeResult').textContent = '输入起终点后点击规划';
    document.getElementById('route-panel').innerHTML = '';
    document.getElementById('routeActions').style.display = 'none';
    document.getElementById('routeOrigin').value = '';
    document.getElementById('routeDest').value = '';
    selectedCoord = { origin: null, dest: null };
    routeOriginCoord = null; routeDestCoord = null;
}

function checkDetour() {
    var highAlerts = pubAlertData.filter(function(a) { return a.alertLevel === 'HIGH' && a.lng && a.lat; });
    if (!highAlerts.length) { document.getElementById('detourCard').style.display = 'none'; return; }
    document.getElementById('detourCard').style.display = '';
    document.getElementById('detourContent').innerHTML = '⚠ 当前存在 <b>' + highAlerts.length + '</b> 处高危预警路段，建议：<br>'
        + highAlerts.slice(0, 3).map(function(a) {
            return '• <b>' + a.sectionName + '</b>：' + a.description;
        }).join('<br>')
        + '<br><span style="color:#e65100;">建议绕行或降速慢行，注意行车安全。</span>';
}

/* ── 路线路况分析 ── */
// 高德 TMC 状态码：1=畅通 2=缓行 3=拥堵 4=严重拥堵
var TMC_STATUS = { '1': { label: '畅通', color: '#00b050', icon: '🟢' },
                   '2': { label: '缓行', color: '#ffbf00', icon: '🟡' },
                   '3': { label: '拥堵', color: '#e00000', icon: '🔴' },
                   '4': { label: '严重拥堵', color: '#8b0000', icon: '⛔' } };

function analyzeRouteTraffic(route, mode) {
    var hintEl = document.getElementById('routeTrafficHint');
    if (!hintEl) return;

    // 步行/公交不分析路况
    if (mode !== 'driving') { hintEl.style.display = 'none'; return; }
    if (!route || !route.steps) { hintEl.style.display = 'none'; return; }

    // 从 steps 的 tmcs 收集拥堵信息
    var congested = [], slow = [], totalDist = 0, congDist = 0;
    route.steps.forEach(function(step) {
        var tmcs = step.tmcs || [];
        tmcs.forEach(function(tmc) {
            var status = String(tmc.status);
            var dist   = tmc.distance || 0;
            totalDist += dist;
            if (status === '3' || status === '4') {
                congDist += dist;
                congested.push({ road: step.road || step.instruction || '未知路段', dist: dist, status: status });
            } else if (status === '2') {
                slow.push({ road: step.road || step.instruction || '未知路段', dist: dist });
            }
        });
    });

    // 同时检查本系统拥堵数据是否与路线相交（简单距离判断）
    var routeAlerts = [];
    if (route.steps) {
        route.steps.forEach(function(step) {
            var pts = step.path || [];
            congestionData.forEach(function(a) {
                if (!a.lng || !a.lat) return;
                if (a.status === 'NORMAL') return; // 只关注拥堵/缓行
                for (var i = 0; i < pts.length; i++) {
                    var pt = pts[i];
                    var dlng = (pt.getLng ? pt.getLng() : pt.lng) - a.lng;
                    var dlat = (pt.getLat ? pt.getLat() : pt.lat) - a.lat;
                    var dist = Math.sqrt(dlng * dlng + dlat * dlat) * 111000;
                    if (dist < 500) {
                        routeAlerts.push(a);
                        return;
                    }
                }
            });
        });
        routeAlerts = routeAlerts.filter(function(a, i, arr) {
            return arr.findIndex(function(b) { return b.id === a.id; }) === i;
        });
    }

    // 构建提示内容
    var items = [];

    // 整体路况评级
    var congRatio = totalDist > 0 ? congDist / totalDist : 0;
    var overallStatus, overallIcon, overallColor;
    if (congRatio > 0.3) {
        overallStatus = '路况较差'; overallIcon = '🔴'; overallColor = '#e00000';
    } else if (congRatio > 0.1 || slow.length > 0) {
        overallStatus = '路况一般'; overallIcon = '🟡'; overallColor = '#e65100';
    } else {
        overallStatus = '路况良好'; overallIcon = '🟢'; overallColor = '#00b050';
    }

    var html = '<div class="rth-header">'
        + '<span class="rth-overall" style="color:' + overallColor + '">' + overallIcon + ' ' + overallStatus + '</span>';
    if (congDist > 0) {
        html += '<span class="rth-congdist">拥堵 ' + (congDist >= 1000 ? (congDist/1000).toFixed(1)+'km' : congDist+'m') + '</span>';
    }
    html += '</div>';

    // 拥堵路段列表（最多3条）
    if (congested.length > 0) {
        html += '<div class="rth-section-title">🚧 拥堵路段</div>';
        html += congested.slice(0, 3).map(function(c) {
            var s = TMC_STATUS[c.status] || TMC_STATUS['3'];
            return '<div class="rth-item rth-cong">'
                + '<span class="rth-dot" style="background:' + s.color + '"></span>'
                + '<span class="rth-road">' + c.road + '</span>'
                + '<span class="rth-tag" style="color:' + s.color + '">' + s.label + '</span>'
                + '<span class="rth-dist">' + (c.dist >= 1000 ? (c.dist/1000).toFixed(1)+'km' : c.dist+'m') + '</span>'
                + '</div>';
        }).join('');
        if (congested.length > 3) {
            html += '<div class="rth-more">还有 ' + (congested.length - 3) + ' 处拥堵...</div>';
        }
    }

    // 缓行路段（最多2条）
    if (slow.length > 0 && congested.length === 0) {
        html += '<div class="rth-section-title">🟡 缓行路段</div>';
        html += slow.slice(0, 2).map(function(c) {
            return '<div class="rth-item">'
                + '<span class="rth-dot" style="background:#ffbf00"></span>'
                + '<span class="rth-road">' + c.road + '</span>'
                + '<span class="rth-tag" style="color:#e65100;">缓行</span>'
                + '<span class="rth-dist">' + (c.dist >= 1000 ? (c.dist/1000).toFixed(1)+'km' : c.dist+'m') + '</span>'
                + '</div>';
        }).join('');
    }

    // 沿途拥堵路段
    if (routeAlerts.length > 0) {
        html += '<div class="rth-section-title">🚧 沿途拥堵（' + routeAlerts.length + '处）</div>';
        html += routeAlerts.slice(0, 3).map(function(a) {
            var s = CONG_STATUS[a.status] || CONG_STATUS.NORMAL;
            return '<div class="rth-item rth-alert" onclick="showCongDetail(' + a.id + ')">'
                + '<span class="rth-dot" style="background:' + s.color + '"></span>'
                + '<span class="rth-road">' + a.sectionName + '</span>'
                + '<span class="rth-tag" style="color:' + s.color + '">' + s.label + '</span>'
                + (a.avgSpeed > 0 ? '<span class="rth-dist">' + a.avgSpeed.toFixed(0) + 'km/h</span>' : '')
                + '</div>';
        }).join('');
    }

    // 无任何问题
    if (congested.length === 0 && slow.length === 0 && routeAlerts.length === 0) {
        html += '<div class="rth-ok">✅ 沿途路况畅通，无预警信息</div>';
    }

    hintEl.innerHTML = html;
    hintEl.style.display = '';
}

/* ── 自动定位并填入起点 ── */
function initMyLocation() {
    AMap.plugin('AMap.Geolocation', function() {
        var geo = new AMap.Geolocation({
            enableHighAccuracy: true,
            timeout: 8000,
            GeoLocationFirst: true
        });
        geo.getCurrentPosition(function(status, result) {
            if (status === 'complete' && result.position) {
                var lng = result.position.getLng();
                var lat = result.position.getLat();
                selectedCoord.origin = [lng, lat];
                // 用逆地理编码取地址名
                AMap.plugin('AMap.Geocoder', function() {
                    var geocoder = new AMap.Geocoder({ radius: 100 });
                    geocoder.getAddress([lng, lat], function(s, r) {
                        var addr = (s === 'complete' && r.regeocode)
                            ? (r.regeocode.formattedAddress || '我的位置')
                            : '我的位置';
                        document.getElementById('routeOrigin').value = addr;
                    });
                });
                // 地图定位到当前位置
                pubMap.setZoomAndCenter(13, [lng, lat]);
            }
            // 定位失败静默处理，不弹窗
        });
    });
}

function openAmapNav() {
    var origin = document.getElementById('routeOrigin').value.trim();
    var dest   = document.getElementById('routeDest').value.trim();
    if (!origin || !dest) return;
    var url = 'https://uri.amap.com/navigation'
        + (routeOriginCoord ? '?from=' + routeOriginCoord[0] + ',' + routeOriginCoord[1] + ',' + encodeURIComponent(origin) : '?from=,,,' + encodeURIComponent(origin))
        + (routeDestCoord   ? '&to='   + routeDestCoord[0]   + ',' + routeDestCoord[1]   + ',' + encodeURIComponent(dest)   : '&to=,,,'   + encodeURIComponent(dest))
        + '&mode=car&callnative=1';
    window.open(url, '_blank');
}

/* ── 天气查询 ── */

// 广州各区 adcode
var GZ_DISTRICTS = [
    { name: '全市', code: '440100' },
    { name: '天河', code: '440106' },
    { name: '越秀', code: '440104' },
    { name: '海珠', code: '440105' },
    { name: '荔湾', code: '440103' },
    { name: '白云', code: '440111' },
    { name: '黄埔', code: '440112' },
    { name: '番禺', code: '440113' },
    { name: '花都', code: '440114' },
    { name: '南沙', code: '440115' },
    { name: '从化', code: '440117' },
    { name: '增城', code: '440118' }
];
var currentDistrictCode = '440100';

var WEATHER_ICON = {
    '晴': '☀️', '少云': '🌤', '晴间多云': '⛅', '多云': '☁️',
    '阴': '🌥', '有风': '🌬', '微风': '🍃', '和风': '🌬',
    '强风': '💨', '大风': '🌪', '飓风': '🌀', '热带风暴': '🌀',
    '阵雨': '🌦', '雷阵雨': '⛈', '小雨': '🌧', '中雨': '🌧',
    '大雨': '🌧', '暴雨': '🌧', '毛毛雨': '🌦', '雨': '🌧',
    '雪': '❄️', '小雪': '🌨', '中雪': '🌨', '大雪': '❄️',
    '暴雪': '❄️', '雨夹雪': '🌨', '冻雨': '🌨',
    '沙尘暴': '🌫', '浮尘': '🌫', '扬沙': '🌫',
    '雾': '🌫', '浓雾': '🌫', '大雾': '🌫',
    '霾': '😷', '中度霾': '😷', '重度霾': '😷', '严重霾': '😷',
    '热': '🔥', '冷': '🥶'
};

function weatherIcon(desc) {
    if (!desc) return '🌡';
    for (var k in WEATHER_ICON) {
        if (desc.indexOf(k) !== -1) return WEATHER_ICON[k];
    }
    return '🌡';
}

// 根据当前时间和今日预报推算近2小时天气趋势
function render2hForecast(cast) {
    if (!cast) {
        document.getElementById('weather2h').innerHTML = '<span style="color:#90a8c0;font-size:12px;">暂无数据</span>';
        return;
    }
    var now = new Date();
    var hour = now.getHours();
    // 判断当前是白天(6-18)还是夜间
    var isDay = hour >= 6 && hour < 18;
    var near2hWeather  = isDay ? cast.dayweather  : cast.nightweather;
    var near2hWind     = isDay ? cast.daywind     : cast.nightwind;
    var near2hPower    = isDay ? cast.daypower    : cast.nightpower;
    var near2hTempHigh = cast.daytemp;
    var near2hTempLow  = cast.nighttemp;

    // 生成未来2小时的时间点（每30分钟一格，共5格）
    var slots = [];
    for (var i = 1; i <= 4; i++) {
        var t = new Date(now.getTime() + i * 30 * 60000);
        var h = t.getHours(), m = t.getMinutes();
        var slotIsDay = h >= 6 && h < 18;
        slots.push({
            time: (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m,
            weather: slotIsDay ? cast.dayweather : cast.nightweather,
            temp: slotIsDay ? cast.daytemp : cast.nighttemp
        });
    }

    document.getElementById('weather2h').innerHTML =
        '<div class="w2h-summary">'
        + '<span class="w2h-icon">' + weatherIcon(near2hWeather) + '</span>'
        + '<span class="w2h-text">' + near2hWeather + '，' + near2hWind + '风 ' + near2hPower + '级</span>'
        + '</div>'
        + '<div class="w2h-slots">'
        + slots.map(function(s) {
            return '<div class="w2h-slot">'
                + '<div class="w2h-time">' + s.time + '</div>'
                + '<div class="w2h-sicon">' + weatherIcon(s.weather) + '</div>'
                + '<div class="w2h-stemp">' + s.temp + '°</div>'
                + '</div>';
        }).join('')
        + '</div>';
}

function initWeatherTabs() {
    var tabsEl = document.getElementById('weatherDistrictTabs');
    if (!tabsEl) return;
    tabsEl.innerHTML = GZ_DISTRICTS.map(function(d) {
        return '<button class="wd-tab' + (d.code === currentDistrictCode ? ' active' : '') + '" '
            + 'onclick="switchDistrict(\'' + d.code + '\', this)">' + d.name + '</button>';
    }).join('');
}

function switchDistrict(code, btn) {
    currentDistrictCode = code;
    var tabs = document.querySelectorAll('.wd-tab');
    tabs.forEach(function(t) { t.classList.remove('active'); });
    if (btn) btn.classList.add('active');
    loadWeather();
}

function loadWeather() {
    var liveEl = document.getElementById('weatherLive');
    var fcEl   = document.getElementById('weatherForecast');
    if (!liveEl) return;
    liveEl.innerHTML = '<span style="color:#90a8c0;font-size:12px;">加载中...</span>';

    function parseWeather(r) {
        return r.text().then(function(txt) {
            try {
                var obj = JSON.parse(txt);
                // 防双重序列化：如果解析结果还是字符串，再 parse 一次
                return (typeof obj === 'string') ? JSON.parse(obj) : obj;
            } catch(e) { return { status: '0', info: txt }; }
        });
    }

    Promise.all([
        fetch(CTX_PATH + '/api/weather/live?city=' + currentDistrictCode).then(parseWeather),
        fetch(CTX_PATH + '/api/weather/forecast?city=' + currentDistrictCode).then(parseWeather)
    ]).then(function(results) {
        var liveData = results[0], fcData = results[1];

        // 实况
        if (liveData.status === '1' && liveData.lives && liveData.lives[0]) {
            var l = liveData.lives[0];
            liveEl.innerHTML =
                '<div class="weather-now">'
                + '<span class="weather-icon">' + weatherIcon(l.weather) + '</span>'
                + '<div class="weather-now-info">'
                + '<div class="weather-temp-row"><span class="weather-temp">' + l.temperature + '°C</span>'
                + '<span class="weather-desc">' + l.weather + '</span></div>'
                + '<div class="weather-detail">'
                + '<span>💧 ' + l.humidity + '%</span>'
                + '<span>🌬 ' + l.winddirection + '风 ' + l.windpower + '级</span>'
                + '<span>🕐 ' + l.reporttime.slice(11, 16) + ' 更新</span>'
                + '</div>'
                + '</div>'
                + '</div>';
        } else {
            liveEl.innerHTML = '<span style="color:#e57373;font-size:12px;">天气数据获取失败（' + (liveData.info || '') + '）</span>';
        }

        // 近2小时趋势（用今日预报推算）
        var todayCast = null;
        if (fcData.status === '1' && fcData.forecasts && fcData.forecasts[0]) {
            todayCast = (fcData.forecasts[0].casts || [])[0] || null;
        }
        render2hForecast(todayCast);

        // 4天预报
        if (fcData.status === '1' && fcData.forecasts && fcData.forecasts[0]) {
            var casts = fcData.forecasts[0].casts || [];
            var today = new Date().toISOString().slice(0, 10);
            fcEl.innerHTML = '<div class="weather-fc-row">'
                + casts.slice(0, 4).map(function(c) {
                    var d = new Date(c.date);
                    var label = ['周日','周一','周二','周三','周四','周五','周六'][d.getDay()];
                    if (c.date === today) label = '今天';
                    return '<div class="weather-fc-item">'
                        + '<div class="fc-day">' + label + '</div>'
                        + '<div class="fc-icon">' + weatherIcon(c.dayweather) + '</div>'
                        + '<div class="fc-temp">' + c.nighttemp + '~' + c.daytemp + '°</div>'
                        + '<div class="fc-desc">' + c.dayweather + '</div>'
                        + '</div>';
                }).join('')
                + '</div>';
        } else {
            fcEl.innerHTML = '';
        }
    }).catch(function(err) {
        liveEl.innerHTML = '<span style="color:#e57373;font-size:12px;">天气加载失败</span>';
    });
}

/* ── 地图点击选终点 ── */
var mapClickMarker = null;

pubMap.on('click', function(e) {
    var lng = e.lnglat.getLng(), lat = e.lnglat.getLat();

    // 移除上一个点击标记
    if (mapClickMarker) { mapClickMarker.setMap(null); mapClickMarker = null; }

    // 逆地理编码取地址
    AMap.plugin('AMap.Geocoder', function() {
        var geocoder = new AMap.Geocoder({ radius: 200 });
        geocoder.getAddress([lng, lat], function(status, result) {
            var addr = (status === 'complete' && result.regeocode)
                ? (result.regeocode.formattedAddress || ('(' + lng.toFixed(5) + ',' + lat.toFixed(5) + ')'))
                : ('(' + lng.toFixed(5) + ',' + lat.toFixed(5) + ')');

            // 填入终点输入框
            document.getElementById('routeDest').value = addr;
            selectedCoord.dest = [lng, lat];

            // 在地图上打一个标记
            mapClickMarker = new AMap.Marker({
                position: [lng, lat],
                title: addr,
                content: '<div style="width:14px;height:14px;border-radius:50%;background:#e65100;border:2px solid #fff;box-shadow:0 0 6px rgba(230,81,0,0.6);"></div>',
                offset: new AMap.Pixel(-7, -7)
            });
            mapClickMarker.setMap(pubMap);

            // 小提示气泡
            var info = new AMap.InfoWindow({
                content: '<div style="font-size:12px;padding:4px 8px;max-width:200px;">📍 已设为终点<br><span style="color:#5a7090;">' + addr + '</span></div>',
                offset: new AMap.Pixel(0, -20)
            });
            info.open(pubMap, [lng, lat]);
            setTimeout(function() { info.close(); }, 2500);
        });
    });
});

/* ── 清除路线时也清除点击标记 ── */
var _origClearRoute = clearRoute;
clearRoute = function() {
    _origClearRoute();
    if (mapClickMarker) { mapClickMarker.setMap(null); mapClickMarker = null; }
    var hintEl = document.getElementById('routeTrafficHint');
    if (hintEl) hintEl.style.display = 'none';
};

/* ── 初始化 ── */
loadCongestion();
setInterval(loadCongestion, 30000);
initAutoComplete();
initMyLocation();
initWeatherTabs();
loadWeather();
setInterval(loadWeather, 600000);

/* ── 交管端登录 ── */
function openAdminLogin() {
    document.getElementById('pubAdminPassword').value = '';
    document.getElementById('pubAdminLoginError').textContent = '';
    document.getElementById('adminLoginModal').classList.add('show');
    setTimeout(function() { document.getElementById('pubAdminPassword').focus(); }, 100);
}

function closeAdminLogin() {
    document.getElementById('adminLoginModal').classList.remove('show');
}

function doAdminLogin() {
    var username = document.getElementById('pubAdminUsername').value.trim();
    var password = document.getElementById('pubAdminPassword').value;
    var errEl    = document.getElementById('pubAdminLoginError');
    var btn      = document.getElementById('pubAdminLoginBtn');
    if (!username || !password) { errEl.textContent = '请填写账号和密码'; return; }

    btn.disabled = true;
    btn.textContent = '登录中...';
    errEl.textContent = '';

    fetch(CTX_PATH + '/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
    })
    .then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            closeAdminLogin();
            window.location.href = CTX_PATH + '/admin';
        } else {
            errEl.textContent = result.msg || '账号或密码错误';
            btn.disabled = false;
            btn.textContent = '登录';
        }
    })
    .catch(function() {
        errEl.textContent = '网络错误，请重试';
        btn.disabled = false;
        btn.textContent = '登录';
    });
}

// 如果是从 /admin 未登录重定向过来，自动弹出登录框
(function() {
    var params = new URLSearchParams(window.location.search);
    if (params.get('needLogin') === '1') {
        // 等页面加载完再弹
        window.addEventListener('load', function() { openAdminLogin(); });
    }
})();

