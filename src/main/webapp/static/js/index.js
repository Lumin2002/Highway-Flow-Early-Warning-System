/* ══ 交管端 JS ══ */

/* ── 地图初始化 ── */
var GZ_CENTER = [113.264385, 23.129112];
var map = new AMap.Map('map-container', {
    center: GZ_CENTER, zoom: 12,
    mapStyle: 'amap://styles/dark',
    resizeEnable: true
});

var trafficLayer = new AMap.TileLayer.Traffic({ zIndex: 10, zooms: [7, 22], opacity: 0.9 });
trafficLayer.setMap(map);
var trafficVisible = true;

function toggleTraffic() {
    if (trafficVisible) {
        trafficLayer.hide();
        document.getElementById('btnTraffic').classList.remove('active');
        document.getElementById('btnTraffic').textContent = '⚫ 实时路况图层';
    } else {
        trafficLayer.show();
        document.getElementById('btnTraffic').classList.add('active');
        document.getElementById('btnTraffic').textContent = '🟢 实时路况图层';
    }
    trafficVisible = !trafficVisible;
}

function resetView() { map.setCenter(GZ_CENTER); map.setZoom(12); }

/* ── 预测图层开关 ── */
var predLayerVisible = true;
function togglePredLayer() {
    predLayerVisible = !predLayerVisible;
    predMarkers.forEach(function(m) {
        if (predLayerVisible) m.show(); else m.hide();
    });
    var btn = document.getElementById('btnPred');
    btn.classList.toggle('active', predLayerVisible);
    btn.textContent = predLayerVisible ? '🔷 预测图层' : '◻ 预测图层';
}

/* ── 昼夜主题 ── */
var isDark = true;
function toggleTheme() {
    isDark = !isDark;
    map.setMapStyle(isDark ? 'amap://styles/dark' : 'amap://styles/normal');
    document.body.classList.toggle('light', !isDark);
    var btn = document.getElementById('btnTheme');
    btn.textContent = isDark ? '☀️ 切换白天模式' : '🌙 切换夜间模式';
    btn.classList.toggle('active', !isDark);
}

/* ── 时钟 ── */
function updateClock() { document.getElementById('clock').textContent = new Date().toLocaleString('zh-CN'); }
updateClock();
setInterval(updateClock, 1000);

/* ── 路况弹窗 ── */
var STATUS_MAP = { '0':'未知','1':'畅通','2':'缓行','3':'拥堵' };
var STATUS_CLASS = { '0':'status-0','1':'status-1','2':'status-2','3':'status-3' };

function showPopup(road, x, y) {
    var popup = document.getElementById('roadPopup');
    document.getElementById('popRoadName').textContent = road.name || '--';
    var s = road.status || '0';
    document.getElementById('popStatus').innerHTML = '<span class="' + STATUS_CLASS[s] + '">' + STATUS_MAP[s] + '</span>';
    document.getElementById('popDir').textContent = road.direction || '--';
    document.getElementById('popSpeed').textContent = road.speed ? road.speed + ' km/h' : '--';
    popup.style.left = Math.min(x + 10, window.innerWidth - 210) + 'px';
    popup.style.top  = Math.min(y + 10, window.innerHeight - 130) + 'px';
    popup.style.display = 'block';
}
function closePopup() { document.getElementById('roadPopup').style.display = 'none'; }
map.on('click', closePopup);

/* ── 路段拥堵标注 ── */
var CONGESTION_COLOR = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000', HIGH:'#8b0000' };
var sectionPolylines = [];
var predMarkers = [];  // 预测标注

function clearSectionPolylines() {
    sectionPolylines.forEach(function(p) { p.setMap(null); });
    sectionPolylines = [];
}

function clearPredMarkers() {
    predMarkers.forEach(function(m) { m.setMap(null); });
    predMarkers = [];
}

function loadSectionMarkers() {
    fetch(CTX_PATH + '/api/alert/stats/realtime-sections')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code !== 200 || !result.data) return;
            clearSectionPolylines();
            result.data.forEach(function(d) {
                if (!d.lng || !d.lat) return;
                var color = CONGESTION_COLOR[d.status] || '#888';
                var circle = new AMap.CircleMarker({
                    center: [d.lng, d.lat], radius: 8,
                    strokeColor: color, strokeWeight: 2,
                    fillColor: color, fillOpacity: 0.7,
                    zIndex: 20, cursor: 'pointer', extData: d
                });
                circle.on('click', function(e) {
                    var data = e.target.getExtData();
                    var statusLabel = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };
                    var c = CONGESTION_COLOR[data.status] || '#888';
                    var content = '<div style="padding:10px 12px;font-size:13px;min-width:200px;">'
                        + '<b style="font-size:14px;">' + (data.sectionName || '--') + '</b>'
                        + '<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">'
                        + '<span>路况：<span style="color:' + c + ';font-weight:bold;">' + (statusLabel[data.status] || data.status) + '</span></span>'
                        + '<span>平均速度：' + (data.avgSpeed || '--') + ' km/h</span>'
                        + '<span>车流量：' + (data.vehicleCount || '--') + ' 辆</span>'
                        + '<span>车道占有率：' + (data.laneOccupancy || '--') + '%</span>'
                        + '<span style="color:#789;font-size:11px;">采集时间：' + (data.collectTime ? new Date(data.collectTime).toLocaleString('zh-CN') : '--') + '</span>'
                        + '</div></div>';
                    new AMap.InfoWindow({ content: content, offset: new AMap.Pixel(0, -10) }).open(map, [data.lng, data.lat]);
                });
                circle.setMap(map);
                sectionPolylines.push(circle);
            });
        }).catch(function() {});
}

/* ── LSTM 预测地图标注 ── */
var PRED_COLOR = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000' };

function loadPredMarkers() {
    fetch(CTX_PATH + '/api/prediction/latest')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code !== 200 || !result.data) return;
            clearPredMarkers();
            result.data.forEach(function(d) {
                if (!d.lng || !d.lat) return;
                var color = PRED_COLOR[d.predStatus] || '#888';
                // 用菱形标注区别于实时圆点
                var marker = new AMap.Marker({
                    position: [d.lng, d.lat],
                    content: '<div style="width:12px;height:12px;background:' + color +
                             ';transform:rotate(45deg);border:2px solid #fff;' +
                             'box-shadow:0 0 6px ' + color + ';opacity:0.85;"></div>',
                    offset: new AMap.Pixel(-6, -6),
                    zIndex: 15,
                    extData: d
                });
                marker.on('click', function(e) {
                    var data = e.target.getExtData();
                    var statusLabel = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };
                    var c = PRED_COLOR[data.predStatus] || '#888';
                    var content = '<div style="padding:10px 12px;font-size:13px;min-width:200px;">'
                        + '<b style="font-size:14px;">🤖 ' + (data.sectionName || '--') + '</b>'
                        + (data.direction ? '<div style="color:#789;font-size:11px;">' + data.direction + '</div>' : '')
                        + '<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">'
                        + '<span>预测路况：<span style="color:' + c + ';font-weight:bold;">' + (statusLabel[data.predStatus] || data.predStatus) + '</span></span>'
                        + '<span>预测均速：' + (data.predSpeed || '--') + ' km/h</span>'
                        + '<span>置信度：' + (data.confidence ? (data.confidence * 100).toFixed(0) + '%' : '--') + '</span>'
                        + '<span style="color:#789;font-size:11px;">预测时间：' + (data.predictTime || '--') + '</span>'
                        + '</div></div>';
                    new AMap.InfoWindow({ content: content, offset: new AMap.Pixel(0, -10) }).open(map, [d.lng, d.lat]);
                });
                marker.setMap(map);
                predMarkers.push(marker);
            });
        }).catch(function() {});
}

/* ── 预警详情弹窗 ── */
function showAlertDetail(alert) {
    var levelLabel = { HIGH:'高危', MEDIUM:'中危', LOW:'低危' };
    var typeLabel  = { CONGESTION:'拥堵预警', SPEED:'超速预警', ACCIDENT:'事故预警' };
    document.getElementById('alertDetailTitle').textContent = '⚠ ' + (alert.sectionName || '预警详情');
    document.getElementById('alertDetailContent').innerHTML =
        '<div style="display:grid;grid-template-columns:80px 1fr;gap:6px 12px;">'
        + '<span style="color:#789;">路段</span><span>' + (alert.sectionName || '--') + '</span>'
        + '<span style="color:#789;">类型</span><span>' + (typeLabel[alert.alertType] || alert.alertType || '--') + '</span>'
        + '<span style="color:#789;">级别</span><span><span class="badge badge-' + alert.alertLevel + '">' + (levelLabel[alert.alertLevel] || alert.alertLevel) + '</span></span>'
        + '<span style="color:#789;">描述</span><span>' + (alert.description || '--') + '</span>'
        + '<span style="color:#789;">时间</span><span>' + new Date(alert.alertTime).toLocaleString('zh-CN') + '</span>'
        + (alert.lng ? '<span style="color:#789;">坐标</span><span>' + alert.lng.toFixed(4) + ', ' + alert.lat.toFixed(4) + '</span>' : '')
        + '</div>';
    document.getElementById('alertWeatherContent').textContent = '加载中...';
    openModal('alertDetailModal');
    fetch(CTX_PATH + '/api/weather/live')
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (data.status === '1' && data.lives && data.lives[0]) {
                var w = data.lives[0];
                document.getElementById('alertWeatherContent').innerHTML =
                    '天气：' + w.weather + '　温度：' + w.temperature + '°C　'
                    + '风向：' + w.winddirection + '　风力：' + w.windpower + '级　湿度：' + w.humidity + '%';
            } else {
                document.getElementById('alertWeatherContent').textContent = '气象数据暂不可用';
            }
        }).catch(function() { document.getElementById('alertWeatherContent').textContent = '气象数据暂不可用'; });
}

/* ── 地图预警标注 ── */
var alertMarkers = [];
function clearAlertMarkers() { alertMarkers.forEach(function(m) { m.setMap(null); }); alertMarkers = []; }

function flyToAlert(lng, lat, name, level, desc) {
    if (!lng || !lat) return;
    map.setZoomAndCenter(15, [lng, lat]);
    clearAlertMarkers();
    var colorMap = { HIGH:'#f44336', MEDIUM:'#ff9800', LOW:'#4caf50' };
    var color = colorMap[level] || '#999';
    var marker = new AMap.Marker({
        position: [lng, lat], title: name,
        content: '<div style="width:14px;height:14px;border-radius:50%;background:' + color +
                 ';border:2px solid #fff;box-shadow:0 0 8px ' + color + ';animation:blink 1s infinite"></div>',
        offset: new AMap.Pixel(-7, -7)
    });
    marker.setMap(map);
    alertMarkers.push(marker);
    new AMap.InfoWindow({
        content: '<div style="padding:8px 10px;font-size:13px;min-width:160px;"><b>' + name + '</b><br>' + desc + '</div>',
        offset: new AMap.Pixel(0, -20)
    }).open(map, [lng, lat]);
}

/* ── 右侧预警面板（地图模式） ── */
function loadAlerts() {
    fetch(CTX_PATH + '/api/traffic/congestion')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code !== 200) return;
            var data = (result.data || []).filter(function(d) {
                return d.status === 'CONGESTION' || d.status === 'WARNING';
            });
            document.getElementById('alertCount').textContent = data.length;
            document.getElementById('statAlert').textContent = data.length;
            if (!data.length) {
                document.getElementById('alertList').innerHTML = '<p class="no-data">暂无拥堵路段</p>';
                return;
            }
            var statusLabel = { CONGESTION: '拥堵', WARNING: '缓行' };
            var statusClass = { CONGESTION: 'alert-HIGH', WARNING: 'alert-MEDIUM' };
            var html = '';
            data.slice(0, 15).forEach(function(d) {
                var sc = statusClass[d.status] || 'alert-LOW';
                var sl = statusLabel[d.status] || d.status;
                var speed = d.avgSpeed > 0 ? d.avgSpeed.toFixed(0) + ' km/h' : '--';
                var ct = d.collectTime ? new Date(d.collectTime).toLocaleTimeString('zh-CN', {hour:'2-digit', minute:'2-digit'}) : '--';
                html += '<div class="alert-item ' + sc + '" style="cursor:pointer;" '
                    + 'onclick="flyToSection(' + d.lng + ',' + d.lat + ',\'' + (d.sectionName||'').replace(/'/g,"\\'") + '\')">'
                    + '<div class="a-name">' + (d.sectionName || '--')
                    + (d.lng && d.lat ? ' <span style="color:#5af;font-size:11px">📍</span>' : '') + '</div>'
                    + '<div style="font-size:11px;color:#aaa;">🚗 ' + speed + '　占有率 ' + (d.laneOccupancy||0) + '%　' + sl + '</div>'
                    + '<div class="a-time">🕐 ' + ct + '</div>'
                    + '</div>';
            });
            document.getElementById('alertList').innerHTML = html;
        }).catch(function() { document.getElementById('alertList').innerHTML = '<p class="no-data">暂无数据</p>'; });
}

function flyToSection(lng, lat, name) {
    if (!lng || !lat) return;
    map.setZoomAndCenter(14, [lng, lat]);
}

function loadSectionCount() {
    fetch(CTX_PATH + '/api/alert/sections')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code === 200) {
                var active = (result.data || []).filter(function(s) { return s.status === 'ACTIVE'; }).length;
                document.getElementById('statSection').textContent = active;
            }
        }).catch(function() {});
}

/* ── 初始化地图数据 ── */
loadAlerts();
loadSectionCount();
loadSectionMarkers();
loadPredMarkers();
setInterval(loadAlerts, 30000);
setInterval(loadSectionCount, 60000);
setInterval(loadSectionMarkers, 60000);

/* ── Tab 切换 ── */
var MAP_ELEMENTS = ['.side-panel', '.legend', '.alert-panel'];
var currentTab = 'map';

function switchTab(tab) {
    currentTab = tab;
    ['map','alerts','sections','stats','settings'].forEach(function(t) {
        var el = document.getElementById('tab-' + t);
        if (el) el.classList.toggle('active', t === tab);
    });
    var showMap = (tab === 'map');
    MAP_ELEMENTS.forEach(function(sel) {
        var el = document.querySelector(sel);
        if (el) el.style.display = showMap ? '' : 'none';
    });
    ['alerts','sections','stats','settings'].forEach(function(p) {
        var el = document.getElementById('panel-' + p);
        if (el) el.classList.toggle('active', p === tab);
    });
    if (tab === 'alerts')   loadAlertTable();
    if (tab === 'sections') loadAdminSections();
    if (tab === 'stats')    { loadStatsSections(); refreshCharts(); }
    if (tab === 'settings') loadSettingsKeys();
}

/* ── 弹窗工具 ── */
function openModal(id)  { document.getElementById(id).classList.add('show'); }
function closeModal(id) {
    document.getElementById(id).classList.remove('show');
    var err = document.getElementById(id).querySelector('.modal-error');
    if (err) err.textContent = '';
}

/* ── 退出登录 ── */
function doLogout() {
    if (!confirm('确认退出登录？')) return;
    fetch(CTX_PATH + '/api/admin/logout', { method: 'POST' })
        .finally(function() { window.location.href = CTX_PATH + '/public'; });
}

/* ── 检查登录状态（页面加载时） ── */
fetch(CTX_PATH + '/api/admin/check')
    .then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            var label = document.getElementById('adminUserLabel');
            if (label) label.textContent = '👤 ' + result.data + ' | 广州市全域监控';
        } else {
            window.location.href = CTX_PATH + '/public?needLogin=1';
        }
    })
    .catch(function() { window.location.href = CTX_PATH + '/public?needLogin=1'; });

/* ══ 预警处置面板 ══ */
var allAlertData = [];
var resolvedTodayCount = 0;

function loadAlertTable() {
    fetch(CTX_PATH + '/api/alert/active')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            allAlertData = (result.code === 200) ? (result.data || []) : [];
            var high = allAlertData.filter(function(a) { return a.alertLevel === 'HIGH'; }).length;
            document.getElementById('adm-total-alert').textContent = allAlertData.length;
            document.getElementById('adm-high-alert').textContent = high;
            document.getElementById('adm-resolved-today').textContent = resolvedTodayCount;
            renderAlertTable();
        }).catch(function() {
            document.getElementById('alertTableBody').innerHTML =
                '<tr><td colspan="7" class="no-data" style="text-align:center;padding:20px;">加载失败</td></tr>';
        });
}

function renderAlertTable() {
    var lvl = document.getElementById('filterLevel').value;
    var sts = document.getElementById('filterStatus').value;
    var filtered = allAlertData.filter(function(a) {
        return (!lvl || a.alertLevel === lvl) && (!sts || a.status === sts);
    });
    document.getElementById('tableTotal').textContent = filtered.length;
    if (!filtered.length) {
        document.getElementById('alertTableBody').innerHTML =
            '<tr><td colspan="7" class="no-data" style="text-align:center;padding:20px;">暂无数据</td></tr>';
        return;
    }
    var typeMap = { CONGESTION:'拥堵预警', SPEED:'超速预警', ACCIDENT:'事故预警' };
    document.getElementById('alertTableBody').innerHTML = filtered.map(function(a) {
        var locBtn = (a.lng && a.lat)
            ? '<button class="loc-btn" onclick="locateAlert(' + a.lng + ',' + a.lat + ',\'' + (a.sectionName||'').replace(/'/g,"\\'") + '\')">定位</button> '
            : '';
        return '<tr id="adm-row-' + a.id + '">'
            + '<td>' + (a.sectionName || '--') + '</td>'
            + '<td>' + (typeMap[a.alertType] || a.alertType || '--') + '</td>'
            + '<td><span class="badge badge-' + a.alertLevel + '">' + a.alertLevel + '</span></td>'
            + '<td><span class="badge badge-' + a.status + '">' + (a.status === 'ACTIVE' ? '活跃' : '已解除') + '</span></td>'
            + '<td style="max-width:260px;word-break:break-all;">' + (a.description || '--') + '</td>'
            + '<td style="white-space:nowrap;">' + new Date(a.alertTime).toLocaleString('zh-CN') + '</td>'
            + '<td style="white-space:nowrap;">' + locBtn
            + '<button class="resolve-btn" id="rbtn-' + a.id + '" onclick="resolveAlert(' + a.id + ')">解除</button> '
            + '<button class="delete-btn" id="dbtn-' + a.id + '" onclick="deleteAdminAlert(' + a.id + ')">删除</button>'
            + '</td></tr>';
    }).join('');
}

function locateAlert(lng, lat, name) {
    switchTab('map');
    setTimeout(function() { map.setZoomAndCenter(15, [lng, lat]); }, 100);
}

function resolveAlert(alertId) {
    var btn = document.getElementById('rbtn-' + alertId);
    if (btn) { btn.disabled = true; btn.textContent = '处理中...'; }
    fetch(CTX_PATH + '/api/alert/resolve/' + alertId, { method: 'PUT' })
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code === 200) {
                resolvedTodayCount++;
                var row = document.getElementById('adm-row-' + alertId);
                if (row) row.remove();
                document.getElementById('adm-resolved-today').textContent = resolvedTodayCount;
                var total = parseInt(document.getElementById('adm-total-alert').textContent) - 1;
                document.getElementById('adm-total-alert').textContent = Math.max(0, total);
                loadAlerts();
            } else {
                if (btn) { btn.disabled = false; btn.textContent = '解除'; }
            }
        }).catch(function() { if (btn) { btn.disabled = false; btn.textContent = '解除'; } });
}

function deleteAdminAlert(alertId) {
    if (!confirm('确认删除该预警记录？此操作不可恢复。')) return;
    var btn = document.getElementById('dbtn-' + alertId);
    if (btn) { btn.disabled = true; btn.textContent = '删除中...'; }
    fetch(CTX_PATH + '/api/alert/' + alertId, { method: 'DELETE' })
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code === 200) {
                var row = document.getElementById('adm-row-' + alertId);
                if (row) row.remove();
                var total = parseInt(document.getElementById('adm-total-alert').textContent) - 1;
                document.getElementById('adm-total-alert').textContent = Math.max(0, total);
                loadAlerts();
            } else {
                if (btn) { btn.disabled = false; btn.textContent = '删除'; }
            }
        }).catch(function() { if (btn) { btn.disabled = false; btn.textContent = '删除'; } });
}

/* ══ 路段管理面板 ══ */
function loadAdminSections() {
    fetch(CTX_PATH + '/api/alert/sections')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var sections = (result.code === 200) ? (result.data || []) : [];
            document.getElementById('sec-total-count').textContent = sections.length;
            document.getElementById('adm-section-count').textContent = sections.length;

            // 获取实时路况统计
            fetch(CTX_PATH + '/api/alert/stats/realtime-sections')
                .then(function(r2) { return r2.json(); })
                .then(function(r2) {
                    var rtData = (r2.code === 200) ? (r2.data || []) : [];
                    var rtMap = {};
                    // 用路名（sectionName）做匹配键，对应 highway_section.highway
                    rtData.forEach(function(d) {
                        rtMap[d.sectionName] = d;
                        // 同一路名可能有多条（正反向），保留最差路况
                        var existing = rtMap[d.sectionName];
                        var order = { CONGESTION:3, WARNING:2, NORMAL:1 };
                        if (!existing || (order[d.status]||0) >= (order[existing.status]||0)) {
                            rtMap[d.sectionName] = d;
                        }
                    });
                    var congCount = 0, warnCount = 0, activeCount = 0;
                    rtData.forEach(function(d) {
                        if (d.status === 'CONGESTION') congCount++;
                        else if (d.status === 'WARNING') warnCount++;
                        activeCount++;
                    });
                    document.getElementById('sec-active-count').textContent = sections.filter(function(s) { return s.status === 'ACTIVE'; }).length;
                    document.getElementById('sec-cong-count').textContent = congCount;
                    document.getElementById('sec-warn-count').textContent = warnCount;

                    if (!sections.length) {
                        document.getElementById('adminSectionBody').innerHTML =
                            '<tr><td colspan="8" class="no-data" style="text-align:center;padding:16px;">暂无路段数据</td></tr>';
                        return;
                    }
                    var statusLabel = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };
                    var statusColor = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000' };
                    document.getElementById('adminSectionBody').innerHTML = sections.map(function(s) {
                        // 用 highway 字段匹配 traffic_data 的 sectionName
                        var rt = rtMap[s.highway] || rtMap[s.sectionName];
                        var rtHtml = rt
                            ? '<span style="color:' + (statusColor[rt.status] || '#888') + ';font-weight:bold;">'
                              + (statusLabel[rt.status] || rt.status) + '</span>'
                              + (rt.avgSpeed > 0 ? ' <span style="color:#789;font-size:11px;">' + rt.avgSpeed.toFixed(0) + 'km/h</span>' : '')
                            : '<span style="color:#567;">--</span>';
                        var statusBadge = s.status === 'ACTIVE'
                            ? '<span class="badge badge-RESOLVED">正常</span>'
                            : '<span class="badge badge-ACTIVE">停用</span>';
                        return '<tr id="sec-row-' + s.id + '">'
                            + '<td>' + (s.sectionId || '--') + '</td>'
                            + '<td>' + (s.sectionName || '--') + '</td>'
                            + '<td>' + (s.highway || '--') + '</td>'
                            + '<td>' + (s.laneCount != null ? s.laneCount : '--') + '</td>'
                            + '<td>' + (s.speedLimit != null ? s.speedLimit : '--') + '</td>'
                            + '<td>' + rtHtml + '</td>'
                            + '<td>' + statusBadge + '</td>'
                            + '<td><button class="delete-btn" onclick="deleteSectionRow(' + s.id + ')">删除</button></td>'
                            + '</tr>';
                    }).join('');
                }).catch(function() {
                    document.getElementById('sec-active-count').textContent = sections.filter(function(s) { return s.status === 'ACTIVE'; }).length;
                    document.getElementById('sec-cong-count').textContent = '--';
                    document.getElementById('sec-warn-count').textContent = '--';
                });
        }).catch(function() {
            document.getElementById('adminSectionBody').innerHTML =
                '<tr><td colspan="8" class="no-data" style="text-align:center;padding:16px;">加载失败</td></tr>';
        });
}

function deleteSectionRow(id) {
    if (!confirm('确认删除该路段？此操作不可恢复。')) return;
    fetch(CTX_PATH + '/api/alert/sections/' + id, { method: 'DELETE' })
        .then(function(r) { return r.json(); })
        .then(function(result) {
            if (result.code === 200) {
                var row = document.getElementById('sec-row-' + id);
                if (row) row.remove();
                var cnt = parseInt(document.getElementById('sec-total-count').textContent);
                document.getElementById('sec-total-count').textContent = Math.max(0, cnt - 1);
            } else { alert(result.msg || '删除失败'); }
        }).catch(function() { alert('网络错误，请重试'); });
}

function doAddSection() {
    var sectionId    = document.getElementById('sec-sectionId').value.trim();
    var sectionName  = document.getElementById('sec-sectionName').value.trim();
    var highway      = document.getElementById('sec-highway').value.trim();
    var startMileage = parseFloat(document.getElementById('sec-startMileage').value);
    var endMileage   = parseFloat(document.getElementById('sec-endMileage').value);
    var laneCount    = parseInt(document.getElementById('sec-laneCount').value);
    var speedLimit   = parseInt(document.getElementById('sec-speedLimit').value);
    var errEl = document.getElementById('secError');
    if (!sectionId || !sectionName || !highway) { errEl.textContent = '路段编号、名称、所属高速为必填项'; return; }
    if (isNaN(startMileage) || isNaN(endMileage)) { errEl.textContent = '请填写有效的里程数'; return; }
    if (endMileage <= startMileage) { errEl.textContent = '结束里程必须大于起始里程'; return; }
    if (isNaN(laneCount) || laneCount < 1) { errEl.textContent = '请填写有效的车道数'; return; }
    if (isNaN(speedLimit) || speedLimit < 20) { errEl.textContent = '请填写有效的限速值'; return; }
    fetch(CTX_PATH + '/api/alert/sections', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sectionId, sectionName, highway, startMileage, endMileage, laneCount, speedLimit })
    }).then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            closeModal('addSectionModal');
            ['sec-sectionId','sec-sectionName','sec-highway','sec-startMileage','sec-endMileage','sec-laneCount','sec-speedLimit']
                .forEach(function(id) { document.getElementById(id).value = ''; });
            loadAdminSections();
        } else { errEl.textContent = result.msg || '新增失败'; }
    }).catch(function() { errEl.textContent = '网络错误，请重试'; });
}

/* ══ 统计分析 ECharts ══ */
var chartSpeed, chartAlertHour, chartAlertLevel, chartSectionTop, chartStatusPie;

function initCharts() {
    chartSpeed      = echarts.init(document.getElementById('chartSpeed'),      'dark');
    chartStatusPie  = echarts.init(document.getElementById('chartStatusPie'),  'dark');
    chartAlertHour  = echarts.init(document.getElementById('chartAlertHour'),  'dark');
    chartAlertLevel = echarts.init(document.getElementById('chartAlertLevel'), 'dark');
    chartSectionTop = echarts.init(document.getElementById('chartSectionTop'), 'dark');
    [chartSpeed, chartStatusPie, chartAlertHour, chartAlertLevel, chartSectionTop].forEach(function(c) {
        c.setOption({ backgroundColor: 'transparent' });
    });
}

function loadStatsSections() {
    fetch(CTX_PATH + '/api/alert/sections')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var sel = document.getElementById('statsSection');
            var cur = sel.value;
            while (sel.options.length > 1) sel.remove(1);
            if (result.code === 200) {
                (result.data || []).forEach(function(s) {
                    var opt = document.createElement('option');
                    opt.value = s.sectionId;
                    opt.textContent = s.sectionName;
                    sel.appendChild(opt);
                });
            }
            sel.value = cur;
        }).catch(function() {});
}

function loadStatsOverview() {
    // 路况状态分布
    fetch(CTX_PATH + '/api/traffic/stats/status')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            var map = {};
            data.forEach(function(d) { map[d.status] = d.cnt; });
            document.getElementById('stat-normal').textContent     = map['NORMAL']     || 0;
            document.getElementById('stat-warning').textContent    = map['WARNING']    || 0;
            document.getElementById('stat-congestion').textContent = map['CONGESTION'] || 0;
        }).catch(function() {});

    // 活跃预警数
    fetch(CTX_PATH + '/api/alert/active')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            document.getElementById('stat-alert-active').textContent = (result.data || []).length;
        }).catch(function() {});

    // 近24h均速 + 采集记录数
    fetch(CTX_PATH + '/api/alert/stats/traffic?hours=24&sectionId=')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            document.getElementById('stat-data-count').textContent = data.length;
            if (data.length) {
                var sum = data.reduce(function(acc, d) { return acc + (parseFloat(d.avgSpeed) || 0); }, 0);
                document.getElementById('stat-avg-speed').textContent = (sum / data.length).toFixed(1);
            } else {
                document.getElementById('stat-avg-speed').textContent = '--';
            }
        }).catch(function() {});
}

function loadStatsRoadTable() {
    fetch(CTX_PATH + '/api/alert/stats/realtime-sections')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            if (!data.length) {
                document.getElementById('statsRoadBody').innerHTML =
                    '<tr><td colspan="6" class="no-data" style="text-align:center;padding:16px;">暂无数据</td></tr>';
                return;
            }
            var statusLabel = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };
            var statusColor = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000' };
            // 按路况排序：拥堵 > 缓行 > 畅通
            data.sort(function(a, b) {
                var order = { CONGESTION:3, WARNING:2, NORMAL:1 };
                return (order[b.status] || 0) - (order[a.status] || 0);
            });
            document.getElementById('statsRoadBody').innerHTML = data.map(function(d) {
                var color = statusColor[d.status] || '#888';
                var label = statusLabel[d.status] || d.status || '--';
                var ct = d.collectTime ? new Date(d.collectTime).toLocaleString('zh-CN') : '--';
                return '<tr>'
                    + '<td>' + (d.sectionName || '--') + '</td>'
                    + '<td><span style="color:' + color + ';font-weight:bold;">' + label + '</span></td>'
                    + '<td>' + (d.avgSpeed != null ? d.avgSpeed.toFixed(1) : '--') + '</td>'
                    + '<td>' + (d.vehicleCount != null ? d.vehicleCount : '--') + '</td>'
                    + '<td>' + (d.laneOccupancy != null ? d.laneOccupancy + '%' : '--') + '</td>'
                    + '<td style="color:#789;font-size:11px;">' + ct + '</td>'
                    + '</tr>';
            }).join('');
        }).catch(function() {
            document.getElementById('statsRoadBody').innerHTML =
                '<tr><td colspan="6" class="no-data" style="text-align:center;padding:16px;">加载失败</td></tr>';
        });
}

function refreshCharts() {
    if (!chartSpeed) initCharts();
    var hours     = document.getElementById('statsHours').value || 24;
    var sectionId = document.getElementById('statsSection').value || '';

    loadStatsOverview();
    loadStatsRoadTable();
    loadPredictionSections();

    // 车流速度趋势
    fetch(CTX_PATH + '/api/alert/stats/traffic?hours=' + hours + '&sectionId=' + encodeURIComponent(sectionId))
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            if (!data.length) {
                chartSpeed.setOption({ title: { text: '暂无数据', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                return;
            }
            chartSpeed.setOption({
                title: null,
                tooltip: { trigger: 'axis' },
                legend: { data: ['均速(km/h)', '车流量(辆)'], textStyle: { color: '#9bb' } },
                xAxis: { type: 'category', data: data.map(function(d) { return d.hour; }), axisLabel: { color: '#789', rotate: 30 } },
                yAxis: [
                    { type: 'value', name: 'km/h', nameTextStyle: { color: '#789' }, axisLabel: { color: '#789' } },
                    { type: 'value', name: '辆',   nameTextStyle: { color: '#789' }, axisLabel: { color: '#789' } }
                ],
                series: [
                    { name: '均速(km/h)', type: 'line', smooth: true, data: data.map(function(d) { return d.avgSpeed; }),
                      lineStyle: { color: '#5af' }, itemStyle: { color: '#5af' }, areaStyle: { color: 'rgba(90,170,255,0.1)' } },
                    { name: '车流量(辆)', type: 'bar', yAxisIndex: 1, data: data.map(function(d) { return d.avgCount; }),
                      itemStyle: { color: 'rgba(100,200,100,0.5)' } }
                ]
            });
        }).catch(function() {});

    // 路况状态分布饼图
    fetch(CTX_PATH + '/api/traffic/stats/status')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            var colorMap = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000' };
            var labelMap = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };
            if (!data.length) {
                chartStatusPie.setOption({ title: { text: '暂无数据', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                return;
            }
            chartStatusPie.setOption({
                tooltip: { trigger: 'item', formatter: '{b}: {c} 条 ({d}%)' },
                legend: { orient: 'vertical', right: 10, textStyle: { color: '#9bb' } },
                series: [{ type: 'pie', radius: ['40%','70%'], center: ['40%','50%'],
                    data: data.map(function(d) { return {
                        name: labelMap[d.status] || d.status,
                        value: d.cnt,
                        itemStyle: { color: colorMap[d.status] || '#888' }
                    }; }),
                    label: { color: '#9bb', formatter: '{b}\n{d}%' },
                    emphasis: { itemStyle: { shadowBlur: 10, shadowOffsetX: 0, shadowColor: 'rgba(0,0,0,0.5)' } }
                }]
            });
        }).catch(function() {});

    // 预警时段分布
    fetch(CTX_PATH + '/api/alert/stats/hour?hours=' + hours)
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            if (!data.length) {
                chartAlertHour.setOption({ title: { text: '暂无数据', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                return;
            }
            chartAlertHour.setOption({
                title: null,
                tooltip: { trigger: 'axis' },
                xAxis: { type: 'category', data: data.map(function(d) { return d.hour; }), axisLabel: { color: '#789', rotate: 30 } },
                yAxis: { type: 'value', axisLabel: { color: '#789' }, minInterval: 1 },
                series: [{ type: 'bar', data: data.map(function(d) { return d.cnt; }),
                    itemStyle: { color: function(p) { return p.value > 5 ? '#f44336' : p.value > 2 ? '#ff9800' : '#4caf50'; } },
                    label: { show: true, position: 'top', color: '#9bb', fontSize: 11 }
                }]
            });
        }).catch(function() {});

    // 预警级别占比
    fetch(CTX_PATH + '/api/alert/stats/level')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            var colorMap = { HIGH:'#f44336', MEDIUM:'#ff9800', LOW:'#4caf50' };
            var labelMap = { HIGH:'高危', MEDIUM:'中危', LOW:'低危' };
            if (!data.length) {
                chartAlertLevel.setOption({ title: { text: '暂无预警', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                return;
            }
            chartAlertLevel.setOption({
                title: null,
                tooltip: { trigger: 'item', formatter: '{b}: {c} ({d}%)' },
                legend: { orient: 'vertical', right: 10, textStyle: { color: '#9bb' } },
                series: [{ type: 'pie', radius: ['40%','70%'], center: ['40%','50%'],
                    data: data.map(function(d) { return { name: labelMap[d.level]||d.level, value: d.cnt, itemStyle: { color: colorMap[d.level]||'#888' } }; }),
                    label: { color: '#9bb', formatter: '{b}\n{d}%' }
                }]
            });
        }).catch(function() {});

    // 路段预警频次 Top10
    fetch(CTX_PATH + '/api/alert/stats/section?topN=10')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = (result.data || []).reverse();
            if (!data.length) {
                chartSectionTop.setOption({ title: { text: '暂无数据', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                return;
            }
            chartSectionTop.setOption({
                title: null,
                tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
                grid: { left: '3%', right: '8%', containLabel: true },
                xAxis: { type: 'value', axisLabel: { color: '#789' }, minInterval: 1 },
                yAxis: { type: 'category', data: data.map(function(d) { return d.sectionName; }), axisLabel: { color: '#9bb', fontSize: 11 } },
                series: [{ type: 'bar', data: data.map(function(d) { return d.cnt; }),
                    itemStyle: { color: function(p) { return p.value >= 5 ? '#f44336' : '#5af'; } },
                    label: { show: true, position: 'right', color: '#9bb' }
                }]
            });
        }).catch(function() {});
}

window.addEventListener('resize', function() {
    [chartSpeed, chartStatusPie, chartAlertHour, chartAlertLevel, chartSectionTop].forEach(function(c) { if (c) c.resize(); });
    if (chartPrediction) chartPrediction.resize();
});

/* ══ LSTM 预测图表 ══ */
var chartPrediction = null;

function loadPredictionSections() {
    fetch(CTX_PATH + '/api/prediction/latest')
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var sel = document.getElementById('predSection');
            var cur = sel.value;
            while (sel.options.length > 1) sel.remove(1);
            var seen = {};
            (result.data || []).forEach(function(s) {
                var key = s.sectionId + '|' + (s.direction || '');
                if (seen[key]) return;
                seen[key] = true;
                var opt = document.createElement('option');
                opt.value = s.sectionId;
                var label = s.sectionName;
                if (s.direction) label += '（' + s.direction + '）';
                opt.textContent = label;
                sel.appendChild(opt);
            });
            if (cur) sel.value = cur;
            if (!sel.value && sel.options.length > 1) {
                sel.selectedIndex = 1;
                loadPrediction();
            }
        }).catch(function() {});
}

function loadPrediction() {
    var sectionId = document.getElementById('predSection').value;
    if (!sectionId) return;

    if (!chartPrediction) {
        chartPrediction = echarts.init(document.getElementById('chartPrediction'), 'dark');
        chartPrediction.setOption({ backgroundColor: 'transparent' });
    }

    fetch(CTX_PATH + '/api/prediction/section/' + encodeURIComponent(sectionId))
        .then(function(r) { return r.json(); })
        .then(function(result) {
            var data = result.data || [];
            if (!data.length) {
                chartPrediction.setOption({ title: { text: '暂无预测数据（请先运行采集脚本）', left: 'center', top: 'middle', textStyle: { color: '#567', fontSize: 13 } } });
                document.getElementById('predTable').innerHTML = '';
                return;
            }

            var statusColor = { NORMAL:'#00b050', WARNING:'#ffbf00', CONGESTION:'#e00000' };
            var statusLabel = { NORMAL:'畅通', WARNING:'缓行', CONGESTION:'拥堵' };

            var times  = data.map(function(d) { return d.predictTime ? new Date(d.predictTime).toLocaleString('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}) : '--'; });
            var speeds = data.map(function(d) { return parseFloat(d.predSpeed) || 0; });
            var colors = data.map(function(d) { return statusColor[d.predStatus] || '#5af'; });

            chartPrediction.setOption({
                title: { text: '' },
                tooltip: { trigger: 'axis', formatter: function(p) {
                    var d = data[p[0].dataIndex];
                    return p[0].name + '<br>预测均速：<b>' + p[0].value + ' km/h</b>'
                        + '<br>路况：<span style="color:' + (statusColor[d.predStatus]||'#888') + '">' + (statusLabel[d.predStatus]||d.predStatus) + '</span>'
                        + '<br>置信度：' + (d.confidence ? (d.confidence * 100).toFixed(0) + '%' : '--');
                }},
                xAxis: { type: 'category', data: times, axisLabel: { color: '#789', fontSize: 11 } },
                yAxis: { type: 'value', name: 'km/h', min: 0, max: 130, nameTextStyle: { color: '#789' }, axisLabel: { color: '#789' } },
                series: [{
                    type: 'bar',
                    data: speeds.map(function(s, i) { return { value: s, itemStyle: { color: colors[i] } }; }),
                    label: { show: true, position: 'top', color: '#9bb', formatter: function(p) { return p.value.toFixed(0); } }
                }]
            });

            // 预测结果表格
            document.getElementById('predTable').innerHTML =
                '<table class="alert-table"><thead><tr><th>预测时间</th><th>预测均速</th><th>预测路况</th><th>置信度</th></tr></thead><tbody>'
                + data.map(function(d) {
                    var c = statusColor[d.predStatus] || '#888';
                    var l = statusLabel[d.predStatus] || d.predStatus;
                    var conf = d.confidence ? (d.confidence * 100).toFixed(0) + '%' : '--';
                    var pt = d.predictTime ? new Date(d.predictTime).toLocaleString('zh-CN') : '--';
                    return '<tr><td>' + pt + '</td>'
                        + '<td><b>' + (parseFloat(d.predSpeed)||0).toFixed(1) + '</b> km/h</td>'
                        + '<td><span style="color:' + c + ';font-weight:bold;">' + l + '</span></td>'
                        + '<td>' + conf + '</td></tr>';
                }).join('')
                + '</tbody></table>';
        }).catch(function() {
            chartPrediction.setOption({ title: { text: '加载失败', left: 'center', top: 'middle', textStyle: { color: '#f66', fontSize: 13 } } });
        });
}

/* ══ 系统设置面板 ══ */
function loadSettingsKeys() {
    document.getElementById('currentAmapKey').value = '加载中...';
    document.getElementById('currentSecCode').value = '加载中...';
    document.getElementById('currentWsKey').value   = '加载中...';
    fetch(CTX_PATH + '/api/admin/amap-key').then(function(r) { return r.json(); })
        .then(function(r) { document.getElementById('currentAmapKey').value = r.code === 200 ? (r.data || '') : '获取失败'; })
        .catch(function() { document.getElementById('currentAmapKey').value = '获取失败'; });
    fetch(CTX_PATH + '/api/admin/sec-code').then(function(r) { return r.json(); })
        .then(function(r) { document.getElementById('currentSecCode').value = r.code === 200 ? (r.data || '') : '获取失败'; })
        .catch(function() { document.getElementById('currentSecCode').value = '获取失败'; });
    fetch(CTX_PATH + '/api/admin/ws-key').then(function(r) { return r.json(); })
        .then(function(r) { document.getElementById('currentWsKey').value = r.code === 200 ? (r.data || '') : '获取失败'; })
        .catch(function() { document.getElementById('currentWsKey').value = '获取失败'; });
}

/* ── 修改密码 ── */
function doChangePassword() {
    var oldPwd  = document.getElementById('oldPassword').value;
    var newPwd  = document.getElementById('newPassword').value;
    var confPwd = document.getElementById('confirmPassword').value;
    var errEl   = document.getElementById('pwdError');
    if (!oldPwd || !newPwd || !confPwd) { errEl.textContent = '请填写所有字段'; return; }
    if (newPwd !== confPwd) { errEl.textContent = '两次输入的新密码不一致'; return; }
    if (newPwd.length < 4)  { errEl.textContent = '新密码长度不能少于4位'; return; }
    fetch(CTX_PATH + '/api/admin/password', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldPassword: oldPwd, newPassword: newPwd })
    }).then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            errEl.style.color = '#4caf50';
            errEl.textContent = '密码修改成功，即将退出重新登录...';
            document.getElementById('oldPassword').value = '';
            document.getElementById('newPassword').value = '';
            document.getElementById('confirmPassword').value = '';
            setTimeout(function() {
                fetch(CTX_PATH + '/api/admin/logout', { method: 'POST' })
                    .finally(function() { window.location.href = CTX_PATH + '/public?needLogin=1'; });
            }, 1500);
        } else {
            errEl.style.color = '#f66';
            errEl.textContent = result.msg || '修改失败';
        }
    }).catch(function() { errEl.style.color = '#f66'; errEl.textContent = '网络错误，请重试'; });
}

/* ── API Key 管理 ── */
function doUpdateAmapKey() {
    var newKey = document.getElementById('newAmapKey').value.trim();
    var errEl  = document.getElementById('amapKeyError');
    if (!newKey) { errEl.textContent = '请输入新的 API Key'; return; }
    if (newKey.length < 16) { errEl.textContent = 'Key 格式不正确'; return; }
    fetch(CTX_PATH + '/api/admin/amap-key', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: newKey })
    }).then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            document.getElementById('currentAmapKey').value = newKey;
            document.getElementById('newAmapKey').value = '';
            errEl.style.color = '#4caf50';
            errEl.textContent = '保存成功，刷新页面后生效';
            if (confirm('API Key 已保存，需要刷新页面才能生效，是否立即刷新？')) location.reload();
        } else { errEl.style.color = '#f66'; errEl.textContent = result.msg || '保存失败'; }
    }).catch(function() { errEl.style.color = '#f66'; errEl.textContent = '网络错误，请重试'; });
}

function doUpdateSecCode() {
    var newCode = document.getElementById('newSecCode').value.trim();
    var errEl   = document.getElementById('secCodeError');
    if (!newCode) { errEl.textContent = '请输入安全密钥'; return; }
    if (newCode.length < 16) { errEl.textContent = '安全密钥格式不正确'; return; }
    fetch(CTX_PATH + '/api/admin/sec-code', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: newCode })
    }).then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            document.getElementById('currentSecCode').value = newCode;
            document.getElementById('newSecCode').value = '';
            errEl.style.color = '#4caf50';
            errEl.textContent = '保存成功，刷新页面后生效';
            if (confirm('安全密钥已保存，需要刷新页面才能生效，是否立即刷新？')) location.reload();
        } else { errEl.style.color = '#f66'; errEl.textContent = result.msg || '保存失败'; }
    }).catch(function() { errEl.style.color = '#f66'; errEl.textContent = '网络错误，请重试'; });
}

function doUpdateWsKey() {
    var newKey = document.getElementById('newWsKey').value.trim();
    var errEl  = document.getElementById('wsKeyError');
    if (!newKey) { errEl.textContent = '请输入 Key'; return; }
    if (newKey.length < 16) { errEl.textContent = 'Key 格式不正确'; return; }
    fetch(CTX_PATH + '/api/admin/ws-key', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: newKey })
    }).then(function(r) { return r.json(); })
    .then(function(result) {
        if (result.code === 200) {
            document.getElementById('currentWsKey').value = newKey;
            document.getElementById('newWsKey').value = '';
            errEl.style.color = '#4caf50';
            errEl.textContent = 'Web 服务 Key 已保存，路线规划功能即刻生效';
        } else { errEl.style.color = '#f66'; errEl.textContent = result.msg || '保存失败'; }
    }).catch(function() { errEl.style.color = '#f66'; errEl.textContent = '网络错误，请重试'; });
}
