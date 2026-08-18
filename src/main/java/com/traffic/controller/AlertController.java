package com.traffic.controller;

import com.traffic.entity.Alert;
import com.traffic.entity.HighwaySection;
import com.traffic.mapper.AlertMapper;
import com.traffic.mapper.HighwaySectionMapper;
import com.traffic.mapper.TrafficDataMapper;
import com.traffic.service.AlertService;
import com.traffic.util.Result;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

/**
 * 预警控制器
 */
@RestController
@RequestMapping("/api/alert")
public class AlertController {
    
    @Autowired
    private AlertService alertService;

    @Autowired
    private HighwaySectionMapper highwaySectionMapper;

    @Autowired
    private AlertMapper alertMapper;

    @Autowired
    private TrafficDataMapper trafficDataMapper;
    
    /**
     * 获取活跃预警
     */
    @GetMapping("/active")
    public Result<List<Alert>> getActiveAlerts() {
        try {
            List<Alert> alerts = alertService.getActiveAlerts();
            return Result.success(alerts);
        } catch (Exception e) {
            return Result.error("获取预警失败：" + e.getMessage());
        }
    }
    
    /**
     * 根据路段ID获取预警
     */
    @GetMapping("/section/{sectionId}")
    public Result<List<Alert>> getAlertsBySectionId(@PathVariable String sectionId) {
        try {
            List<Alert> alerts = alertService.getAlertsBySectionId(sectionId);
            return Result.success(alerts);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }
    
    /**
     * 根据预警级别获取预警
     */
    @GetMapping("/level/{level}")
    public Result<List<Alert>> getAlertsByLevel(@PathVariable String level) {
        try {
            List<Alert> alerts = alertService.getAlertsByLevel(level);
            return Result.success(alerts);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }
    
    /**
     * 解决预警
     */
    @PutMapping("/resolve/{alertId}")
    public Result<Void> resolveAlert(@PathVariable Long alertId,
                                     javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        try {
            alertService.resolveAlert(alertId);
            return Result.success();
        } catch (Exception e) {
            return Result.error("操作失败：" + e.getMessage());
        }
    }
    
    /**
     * 更新预警状态
     */
    @PutMapping("/status/{alertId}")
    public Result<Void> updateAlertStatus(@PathVariable Long alertId, @RequestParam String status,
                                          javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        try {
            alertService.updateAlertStatus(alertId, status);
            return Result.success();
        } catch (Exception e) {
            return Result.error("操作失败：" + e.getMessage());
        }
    }

    /**
     * 获取所有路段列表（交管模式使用）
     */
    @GetMapping("/sections")
    public Result<List<HighwaySection>> getAllSections() {
        try {
            List<HighwaySection> sections = highwaySectionMapper.selectAll();
            return Result.success(sections);
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /**
     * 新增路段
     */
    @PostMapping("/sections")
    public Result<Void> addSection(@RequestBody HighwaySection section,
                                   javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        try {
            section.setStatus("ACTIVE");
            section.setCreateTime(new java.util.Date());
            highwaySectionMapper.insert(section);
            return Result.success();
        } catch (Exception e) {
            return Result.error("新增失败：" + e.getMessage());
        }
    }

    /**
     * 删除路段
     */
    @DeleteMapping("/sections/{id}")
    public Result<Void> deleteSection(@PathVariable Long id,
                                      javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        try {
            highwaySectionMapper.deleteById(id);
            return Result.success();
        } catch (Exception e) {
            return Result.error("删除失败：" + e.getMessage());
        }
    }

    /**
     * 删除预警（交管模式使用）
     */
    @DeleteMapping("/{alertId}")
    public Result<Void> deleteAlert(@PathVariable Long alertId,
                                    javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        try {
            alertService.deleteAlert(alertId);
            return Result.success();
        } catch (Exception e) {
            return Result.error("删除失败：" + e.getMessage());
        }
    }

    /** 预警级别统计（ECharts 饼图） */
    @GetMapping("/stats/level")
    public Result<List<Map<String, Object>>> statsByLevel() {
        try { return Result.success(alertMapper.countByLevel()); }
        catch (Exception e) { return Result.error(e.getMessage()); }
    }

    /** 预警时段统计（ECharts 折线图） */
    @GetMapping("/stats/hour")
    public Result<List<Map<String, Object>>> statsByHour(
            @RequestParam(defaultValue = "24") int hours) {
        try { return Result.success(alertMapper.countByHour(hours)); }
        catch (Exception e) { return Result.error(e.getMessage()); }
    }

    /** 路段预警频次 Top10（ECharts 柱状图） */
    @GetMapping("/stats/section")
    public Result<List<Map<String, Object>>> statsBySection(
            @RequestParam(defaultValue = "10") int topN) {
        try { return Result.success(alertMapper.countBySectionTop(topN)); }
        catch (Exception e) { return Result.error(e.getMessage()); }
    }

    /** 车流趋势（ECharts 折线图） */
    @GetMapping("/stats/traffic")
    public Result<List<Map<String, Object>>> trafficTrend(
            @RequestParam(defaultValue = "24") int hours,
            @RequestParam(defaultValue = "") String sectionId) {
        try { return Result.success(trafficDataMapper.avgSpeedByHour(hours, sectionId.isEmpty() ? null : sectionId)); }
        catch (Exception e) { return Result.error(e.getMessage()); }
    }

    /** 各路段最新路况（地图标注用） */
    @GetMapping("/stats/realtime-sections")
    public Result<List<?>> realtimeSections() {
        try { return Result.success(trafficDataMapper.selectLatestPerSection()); }
        catch (Exception e) { return Result.error(e.getMessage()); }
    }

    /** 公众端：模糊搜索预警 */
    @GetMapping("/public")
    public Result<List<Alert>> publicSearch(
            @RequestParam(defaultValue = "") String keyword) {
        try {
            List<Alert> list = keyword.isEmpty()
                    ? alertService.getActiveAlerts()
                    : alertMapper.selectByKeyword(keyword);
            return Result.success(list);
        } catch (Exception e) { return Result.error(e.getMessage()); }
    }
}
