package com.traffic.controller;

import com.traffic.entity.TrafficData;
import com.traffic.service.TrafficMonitorService;
import com.traffic.util.Result;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.*;

import java.util.Date;
import java.util.List;
import java.util.stream.Collectors;

/**
 * 交通流量监控控制器
 *
 * <p>提供交通流量数据的查询与统计接口，供公众端拥堵列表、
 * 交管端地图标注及统计分析图表调用。
 * 接口路径前缀：/api/traffic
 */
@RestController
@RequestMapping("/api/traffic")
public class TrafficMonitorController {

    @Autowired
    private TrafficMonitorService trafficMonitorService;

    /**
     * 接收外部提交的交通流量数据（预留接口，当前主要由 Python 采集脚本直接写库）
     * 写入时自动触发路况状态判断和预警分析
     *
     * @param trafficData 交通流量数据实体（JSON 请求体）
     */
    @PostMapping("/data")
    public Result<Void> submitTrafficData(@RequestBody TrafficData trafficData) {
        try {
            trafficData.setCollectTime(new Date());
            trafficMonitorService.saveTrafficData(trafficData);
            return Result.success();
        } catch (Exception e) {
            return Result.error("提交数据失败：" + e.getMessage());
        }
    }

    /**
     * 获取最新的实时交通数据列表（按采集时间倒序）
     *
     * @param limit 返回条数，默认 50
     */
    @GetMapping("/realtime")
    public Result<List<TrafficData>> getRealtimeData(@RequestParam(defaultValue = "50") int limit) {
        try {
            List<TrafficData> data = trafficMonitorService.getRealtimeData(limit);
            return Result.success(data);
        } catch (Exception e) {
            return Result.error("获取实时数据失败：" + e.getMessage());
        }
    }

    /**
     * 根据路段 ID 查询该路段的历史交通数据（最近 100 条）
     *
     * @param sectionId 路段唯一标识
     */
    @GetMapping("/section/{sectionId}")
    public Result<List<TrafficData>> getDataBySectionId(@PathVariable String sectionId) {
        try {
            List<TrafficData> data = trafficMonitorService.getDataBySectionId(sectionId);
            return Result.success(data);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 根据时间范围查询交通数据
     *
     * @param startTime 开始时间，格式 yyyy-MM-dd HH:mm:ss
     * @param endTime   结束时间，格式 yyyy-MM-dd HH:mm:ss
     */
    @GetMapping("/range")
    public Result<List<TrafficData>> getDataByTimeRange(
            @RequestParam @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") Date startTime,
            @RequestParam @DateTimeFormat(pattern = "yyyy-MM-dd HH:mm:ss") Date endTime) {
        try {
            List<TrafficData> data = trafficMonitorService.getDataByTimeRange(startTime, endTime);
            return Result.success(data);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 统计当前各路况状态的路段数量（取每路段最新一条记录）
     * 返回格式：[{status: "NORMAL", cnt: 20}, {status: "WARNING", cnt: 5}, ...]
     * 供统计分析面板路况状态分布饼图使用
     */
    @GetMapping("/stats/status")
    public Result<List<java.util.Map<String, Object>>> statsStatus() {
        try {
            return Result.success(trafficMonitorService.countByStatus());
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 获取 traffic_data 表中不重复的路段数量（已废弃，改用 highway_section 表统计）
     */
    @GetMapping("/sections/count")
    public Result<Integer> getSectionCount() {
        try {
            return Result.success(trafficMonitorService.countDistinctSections());
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 公众端拥堵列表接口：获取每个路段最新一条路况数据
     * 支持按路况状态过滤和路段名称关键词搜索
     * 结果按拥堵程度降序排列（CONGESTION > WARNING > NORMAL）
     *
     * @param status  路况状态过滤（NORMAL/WARNING/CONGESTION），空字符串表示不过滤
     * @param keyword 路段名称关键词，空字符串表示不过滤
     */
    @GetMapping("/congestion")
    public Result<List<TrafficData>> getCongestion(
            @RequestParam(defaultValue = "") String status,
            @RequestParam(defaultValue = "") String keyword) {
        try {
            List<TrafficData> all = trafficMonitorService.getLatestPerSection();
            // 按状态过滤
            if (!status.isEmpty()) {
                all = all.stream()
                        .filter(d -> status.equals(d.getStatus()))
                        .collect(java.util.stream.Collectors.toList());
            }
            // 按路段名称关键词过滤（不区分大小写）
            if (!keyword.isEmpty()) {
                String kw = keyword.toLowerCase();
                all = all.stream()
                        .filter(d -> d.getSectionName() != null
                                && d.getSectionName().toLowerCase().contains(kw))
                        .collect(java.util.stream.Collectors.toList());
            }
            // 按拥堵程度降序排列
            all.sort((a, b) -> statusOrder(b.getStatus()) - statusOrder(a.getStatus()));
            return Result.success(all);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 路况状态排序权重：CONGESTION=3 > WARNING=2 > NORMAL=1
     */
    private int statusOrder(String s) {
        if ("CONGESTION".equals(s)) return 3;
        if ("WARNING".equals(s))    return 2;
        return 1;
    }
}
