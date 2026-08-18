package com.traffic.mapper;

import com.traffic.entity.Alert;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.util.Map;

/**
 * 预警信息 Mapper 接口
 *
 * <p>对应数据库表：alert
 * 预警状态流转：ACTIVE（活跃）→ RESOLVED（已解除）
 * 超过 7 天未处置的 ACTIVE 预警由 expireOldAlerts 自动标记为 RESOLVED。
 */
public interface AlertMapper {

    /**
     * 插入新预警记录
     */
    int insert(Alert alert);

    /**
     * 根据主键查询预警
     */
    Alert selectById(Long id);

    /**
     * 查询 7 天内的活跃预警列表（按预警时间倒序）
     * SQL 中包含 alert_time >= DATE_SUB(NOW(), INTERVAL 7 DAY) 过滤
     */
    List<Alert> selectActiveAlerts();

    /**
     * 根据路段 ID 查询该路段所有预警历史（含已解除）
     */
    List<Alert> selectBySectionId(@Param("sectionId") String sectionId);

    /**
     * 根据预警级别查询预警列表
     *
     * @param alertLevel HIGH / MEDIUM / LOW
     */
    List<Alert> selectByAlertLevel(@Param("alertLevel") String alertLevel);

    /**
     * 更新预警状态
     *
     * @param id     预警 ID
     * @param status 目标状态
     */
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    /**
     * 人工解除预警：status 改为 RESOLVED，resolve_time 设为当前时间
     */
    int resolveAlert(@Param("id") Long id);

    /**
     * 批量过期清理：将 alert_time 超过 7 天的 ACTIVE 预警改为 RESOLVED
     * 由 AlertServiceImpl.getActiveAlerts() 在每次查询前自动调用
     */
    int expireOldAlerts();

    /**
     * 物理删除预警记录
     */
    int deleteById(@Param("id") Long id);

    /**
     * 公众端模糊搜索：按路段名称关键词查询预警（最多 50 条）
     */
    List<Alert> selectByKeyword(@Param("keyword") String keyword);

    /**
     * 统计当前活跃预警各级别数量（用于统计分析饼图）
     * 返回格式：[{level: "HIGH", cnt: 3}, {level: "MEDIUM", cnt: 5}, ...]
     */
    List<Map<String, Object>> countByLevel();

    /**
     * 统计最近 N 小时内每小时的预警数量（用于时段分布柱状图）
     *
     * @param hours 统计时间范围（小时）
     */
    List<Map<String, Object>> countByHour(@Param("hours") int hours);

    /**
     * 统计近 24 小时内各路段预警频次，取前 N 名（用于 Top10 柱状图）
     *
     * @param topN 返回条数
     */
    List<Map<String, Object>> countBySectionTop(@Param("topN") int topN);
}
