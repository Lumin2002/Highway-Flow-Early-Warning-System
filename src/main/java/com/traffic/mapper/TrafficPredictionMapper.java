package com.traffic.mapper;

import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.util.Map;

public interface TrafficPredictionMapper {

    /** 查询指定路段未来预测结果 */
    List<Map<String, Object>> selectBySectionId(@Param("sectionId") String sectionId);

    /** 查询所有路段最近一次预测（用于地图展示） */
    List<Map<String, Object>> selectLatestAll();
}
