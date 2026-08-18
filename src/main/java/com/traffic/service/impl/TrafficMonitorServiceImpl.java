package com.traffic.service.impl;

import com.traffic.entity.Alert;
import com.traffic.entity.HighwaySection;
import com.traffic.entity.TrafficData;
import com.traffic.mapper.HighwaySectionMapper;
import com.traffic.mapper.TrafficDataMapper;
import com.traffic.service.AlertService;
import com.traffic.service.TrafficMonitorService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;

/**
 * 交通监控服务实现类
 *
 * <p>核心业务逻辑：
 * <ol>
 *   <li>保存交通流量数据，自动判断路况状态（NORMAL/WARNING/CONGESTION）</li>
 *   <li>基于多指标联合规则触发预警分析，生成 Alert 记录</li>
 *   <li>提供各类查询和统计方法供 Controller 调用</li>
 * </ol>
 */
@Service
@Transactional
public class TrafficMonitorServiceImpl implements TrafficMonitorService {

    @Autowired
    private TrafficDataMapper trafficDataMapper;

    @Autowired
    private HighwaySectionMapper highwaySectionMapper;

    @Autowired
    private AlertService alertService;

    /**
     * 保存交通流量数据并触发预警分析
     * 写入前自动调用 determineStatus 设置路况状态
     */
    @Override
    public void saveTrafficData(TrafficData trafficData) {
        trafficData.setStatus(determineStatus(trafficData));
        trafficData.setCreateTime(new Date());
        trafficDataMapper.insert(trafficData);

        // 分析是否触发预警，有则写入 alert 表
        Alert alert = analyzeAndAlert(trafficData);
        if (alert != null) {
            alertService.createAlert(alert);
        }
    }

    /**
     * 多指标联合预警分析
     *
     * <p>规则优先级（从高到低）：
     * <ol>
     *   <li>严重拥堵：均速 &lt; 40 km/h 且密度 &gt; 50 辆/km → HIGH</li>
     *   <li>车道占有率过高：占有率 &gt; 85% → HIGH</li>
     *   <li>超速：均速 &gt; 限速 × 1.2 → HIGH</li>
     *   <li>中度拥堵：均速 &lt; 60 km/h 且密度 &gt; 35 辆/km → MEDIUM</li>
     * </ol>
     * 限速值优先从 highway_section 表读取，未配置时默认 120 km/h。
     *
     * @return 需要创建的预警对象，无需预警时返回 null
     */
    @Override
    public Alert analyzeAndAlert(TrafficData trafficData) {
        // 从路段配置表获取限速，未配置则使用默认值 120 km/h
        int speedLimit = 120;
        HighwaySection section = highwaySectionMapper.selectBySectionId(trafficData.getSectionId());
        if (section != null) {
            speedLimit = section.getSpeedLimit();
        }

        // 空值保护，避免 NullPointerException
        double speed     = trafficData.getAvgSpeed()      != null ? trafficData.getAvgSpeed()      : 0;
        double density   = trafficData.getDensity()       != null ? trafficData.getDensity()       : 0;
        int    occupancy = trafficData.getLaneOccupancy() != null ? trafficData.getLaneOccupancy() : 0;

        // 规则1：严重拥堵（最高优先级）
        if (speed < 40 && density > 50) {
            return createAlert(trafficData, "CONGESTION", "HIGH",
                    "严重拥堵：平均速度 " + speed + " km/h，密度 " + density + " 辆/km");
        }
        // 规则2：车道占有率过高
        if (occupancy > 85) {
            return createAlert(trafficData, "CONGESTION", "HIGH",
                    "车道占有率过高：" + occupancy + "%");
        }
        // 规则3：超速预警
        if (speed > speedLimit * 1.2) {
            return createAlert(trafficData, "SPEED", "HIGH",
                    "超速预警：平均速度 " + speed + " km/h，限速 " + speedLimit + " km/h");
        }
        // 规则4：中度拥堵
        if (speed < 60 && density > 35) {
            return createAlert(trafficData, "CONGESTION", "MEDIUM",
                    "中度拥堵：平均速度 " + speed + " km/h");
        }
        return null;
    }

    @Override
    public List<TrafficData> getRealtimeData(int limit) {
        return trafficDataMapper.selectLatestData(limit);
    }

    @Override
    public List<TrafficData> getDataBySectionId(String sectionId) {
        return trafficDataMapper.selectBySectionId(sectionId);
    }

    @Override
    public List<TrafficData> getDataByTimeRange(Date startTime, Date endTime) {
        return trafficDataMapper.selectByTimeRange(startTime, endTime);
    }

    @Override
    public int countDistinctSections() {
        return trafficDataMapper.countDistinctSections();
    }

    @Override
    public List<java.util.Map<String, Object>> countByStatus() {
        return trafficDataMapper.countByStatus();
    }

    @Override
    public List<TrafficData> getLatestPerSection() {
        return trafficDataMapper.selectLatestPerSection();
    }

    /**
     * 根据均速、密度、占有率综合判断路况状态
     *
     * <ul>
     *   <li>CONGESTION：(均速 &lt; 40 且密度 &gt; 50) 或 占有率 &gt; 85%</li>
     *   <li>WARNING：均速 &lt; 60 或 密度 &gt; 35 或 占有率 &gt; 70%</li>
     *   <li>NORMAL：其余情况</li>
     * </ul>
     */
    private String determineStatus(TrafficData data) {
        double speed     = data.getAvgSpeed()      != null ? data.getAvgSpeed()      : 0;
        double density   = data.getDensity()       != null ? data.getDensity()       : 0;
        int    occupancy = data.getLaneOccupancy() != null ? data.getLaneOccupancy() : 0;

        if ((speed < 40 && density > 50) || occupancy > 85) {
            return "CONGESTION";
        }
        if (speed < 60 || density > 35 || occupancy > 70) {
            return "WARNING";
        }
        return "NORMAL";
    }

    /**
     * 构建预警对象（内部工具方法）
     *
     * @param data        触发预警的交通数据
     * @param type        预警类型（CONGESTION/SPEED）
     * @param level       预警级别（HIGH/MEDIUM/LOW）
     * @param description 预警描述文本
     */
    private Alert createAlert(TrafficData data, String type, String level, String description) {
        Alert alert = new Alert();
        alert.setSectionId(data.getSectionId());
        alert.setSectionName(data.getSectionName());
        alert.setAlertType(type);
        alert.setAlertLevel(level);
        alert.setDescription(description);
        alert.setStatus("ACTIVE");
        alert.setLng(data.getLng());
        alert.setLat(data.getLat());
        alert.setAlertTime(new Date());
        alert.setCreateTime(new Date());
        return alert;
    }
}
