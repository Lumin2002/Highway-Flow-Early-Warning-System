package com.traffic.service;

import com.traffic.entity.Alert;
import java.util.List;

/**
 * 预警服务接口
 */
public interface AlertService {
    
    /**
     * 创建预警
     */
    void createAlert(Alert alert);
    
    /**
     * 获取活跃预警
     */
    List<Alert> getActiveAlerts();
    
    /**
     * 根据路段ID获取预警
     */
    List<Alert> getAlertsBySectionId(String sectionId);
    
    /**
     * 根据预警级别获取预警
     */
    List<Alert> getAlertsByLevel(String alertLevel);
    
    /**
     * 解决预警
     */
    void resolveAlert(Long alertId);
    
    /**
     * 更新预警状态
     */
    void updateAlertStatus(Long alertId, String status);

    /**
     * 删除预警
     */
    void deleteAlert(Long alertId);
}
