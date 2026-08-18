package com.traffic.service;

import com.traffic.entity.TrafficData;
import com.traffic.entity.Alert;
import java.util.Date;
import java.util.List;

/**
 * 交通监控服务接口
 */
public interface TrafficMonitorService {
    
    /**
     * 保存交通流量数据
     */
    void saveTrafficData(TrafficData trafficData);
    
    /**
     * 分析交通数据并生成预警
     */
    Alert analyzeAndAlert(TrafficData trafficData);
    
    /**
     * 获取实时交通数据
     */
    List<TrafficData> getRealtimeData(int limit);
    
    /**
     * 根据路段ID查询交通数据
     */
    List<TrafficData> getDataBySectionId(String sectionId);
    
    /**
     * 根据时间范围查询交通数据
     */
    List<TrafficData> getDataByTimeRange(Date startTime, Date endTime);

    /**
     * 获取不重复的监控路段数量
     */
    int countDistinctSections();

    /**
     * 路况状态分布统计
     */
    List<java.util.Map<String, Object>> countByStatus();

    /**
     * 获取每个路段最新一条数据
     */
    List<TrafficData> getLatestPerSection();
}
