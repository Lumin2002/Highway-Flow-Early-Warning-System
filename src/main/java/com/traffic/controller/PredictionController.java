package com.traffic.controller;

import com.traffic.mapper.TrafficPredictionMapper;
import com.traffic.util.Result;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/prediction")
public class PredictionController {

    @Autowired
    private TrafficPredictionMapper predictionMapper;

    /** 查询指定路段未来预测 */
    @GetMapping("/section/{sectionId}")
    public Result<List<Map<String, Object>>> getBySection(@PathVariable String sectionId) {
        try {
            return Result.success(predictionMapper.selectBySectionId(sectionId));
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }

    /** 所有路段最近一次预测（地图/列表展示） */
    @GetMapping("/latest")
    public Result<List<Map<String, Object>>> getLatestAll() {
        try {
            return Result.success(predictionMapper.selectLatestAll());
        } catch (Exception e) {
            return Result.error("查询失败：" + e.getMessage());
        }
    }
}
