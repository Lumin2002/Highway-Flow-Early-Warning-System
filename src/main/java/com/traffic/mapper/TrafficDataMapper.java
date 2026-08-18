package com.traffic.mapper;

import com.traffic.entity.TrafficData;
import org.apache.ibatis.annotations.Param;
import java.util.Date;
import java.util.List;

/**
 * 交通流量数据 Mapper 接口
 *
 * <p>对应数据库表：traffic_data
 * 该表采用 section_id 唯一索引 + ON DUPLICATE KEY UPDATE 策略，
 * 每条路段只保留最新一条记录，避免数据无限增长。
 */
public interface TrafficDataMapper {

    /**
     * 插入一条交通流量数据
     * 实际写入时使用 upsert 策略（见 XML 中的 ON DUPLICATE KEY UPDATE）
     */
    int insert(TrafficData trafficData);

    /**
     * 根据主键查询
     */
    TrafficData selectById(Long id);

    /**
     * 根据路段 ID 查询历史数据（按采集时间倒序，最多 100 条）
     */
    List<TrafficData> selectBySectionId(@Param("sectionId") String sectionId);

    /**
     * 根据时间范围查询交通数据
     *
     * @param startTime 开始时间
     * @param endTime   结束时间
     */
    List<TrafficData> selectByTimeRange(@Param("startTime") Date startTime,
                                        @Param("endTime") Date endTime);

    /**
     * 查询最新的 N 条交通数据（按采集时间倒序）
     *
     * @param limit 返回条数
     */
    List<TrafficData> selectLatestData(@Param("limit") int limit);

    /**
     * 根据路况状态查询数据
     *
     * @param status NORMAL / WARNING / CONGESTION
     */
    List<TrafficData> selectByStatus(@Param("status") String status);

    /**
     * 更新指定记录的路况状态
     */
    int updateStatus(@Param("id") Long id, @Param("status") String status);

    /**
     * 统计 traffic_data 表中不重复的路段数量
     */
    int countDistinctSections();

    /**
     * 统计当前各路况状态的路段数量（取每路段最新一条记录）
     * 返回格式：[{status: "NORMAL", cnt: 20}, ...]
     */
    List<java.util.Map<String, Object>> countByStatus();

    /**
     * 按小时统计平均车速和车流量趋势（用于统计分析折线图）
     *
     * @param hours     统计最近 N 小时的数据
     * @param sectionId 路段 ID，null 表示统计全部路段
     */
    List<java.util.Map<String, Object>> avgSpeedByHour(@Param("hours") int hours,
                                                        @Param("sectionId") String sectionId);

    /**
     * 查询每个路段最新一条数据（用于地图标注和路段路况汇总表）
     * 通过子查询取每个 section_id 的最大 collect_time 对应记录
     */
    List<TrafficData> selectLatestPerSection();
}
