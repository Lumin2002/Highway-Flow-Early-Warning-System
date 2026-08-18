package com.traffic.service.impl;

import com.traffic.entity.Alert;
import com.traffic.mapper.AlertMapper;
import com.traffic.service.AlertService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Date;
import java.util.List;

/**
 * 预警服务实现类
 *
 * <p>管理预警记录的完整生命周期：创建 → 活跃 → 解除/删除。
 * 每次查询活跃预警时，自动将超过 7 天的旧预警标记为已解除，
 * 保证预警列表的时效性。
 */
@Service
@Transactional
public class AlertServiceImpl implements AlertService {

    @Autowired
    private AlertMapper alertMapper;

    /**
     * 创建新预警记录，自动设置创建时间
     *
     * @param alert 预警实体（由 TrafficMonitorServiceImpl.analyzeAndAlert 构建）
     */
    @Override
    public void createAlert(Alert alert) {
        alert.setCreateTime(new Date());
        alertMapper.insert(alert);
    }

    /**
     * 获取当前活跃预警列表（7 天内）
     * 查询前自动执行过期清理：将 alert_time 超过 7 天的 ACTIVE 预警批量改为 RESOLVED
     */
    @Override
    public List<Alert> getActiveAlerts() {
        // 先清理过期预警，再查询，保证返回数据的时效性
        alertMapper.expireOldAlerts();
        return alertMapper.selectActiveAlerts();
    }

    /**
     * 根据路段 ID 查询该路段的所有预警历史（含已解除）
     */
    @Override
    public List<Alert> getAlertsBySectionId(String sectionId) {
        return alertMapper.selectBySectionId(sectionId);
    }

    /**
     * 根据预警级别查询预警列表
     *
     * @param alertLevel HIGH / MEDIUM / LOW
     */
    @Override
    public List<Alert> getAlertsByLevel(String alertLevel) {
        return alertMapper.selectByAlertLevel(alertLevel);
    }

    /**
     * 人工解除预警：将状态改为 RESOLVED，记录解除时间
     *
     * @param alertId 预警 ID
     */
    @Override
    public void resolveAlert(Long alertId) {
        alertMapper.resolveAlert(alertId);
    }

    /**
     * 更新预警状态（通用方法，支持任意状态变更）
     *
     * @param alertId 预警 ID
     * @param status  目标状态（ACTIVE/RESOLVED）
     */
    @Override
    public void updateAlertStatus(Long alertId, String status) {
        alertMapper.updateStatus(alertId, status);
    }

    /**
     * 物理删除预警记录（不可恢复）
     *
     * @param alertId 预警 ID
     */
    @Override
    public void deleteAlert(Long alertId) {
        alertMapper.deleteById(alertId);
    }
}
