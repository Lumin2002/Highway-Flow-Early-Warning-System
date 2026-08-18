package com.traffic.mapper;

import com.traffic.entity.HighwaySection;
import org.apache.ibatis.annotations.Param;
import java.util.List;

/**
 * 高速路段信息 Mapper 接口
 *
 * <p>对应数据库表：highway_section
 * 该表存储广州市主要高速及快速路的基础配置信息，
 * 包括路段编号、所属高速、车道数、限速等。
 * 采集脚本从该表读取路名列表，交管端支持动态增删路段。
 */
public interface HighwaySectionMapper {

    /**
     * 插入新路段记录
     */
    int insert(HighwaySection section);

    /**
     * 根据主键查询路段
     */
    HighwaySection selectById(Long id);

    /**
     * 根据路段唯一标识（section_id）查询
     * 用于预警分析时获取该路段的限速配置
     */
    HighwaySection selectBySectionId(@Param("sectionId") String sectionId);

    /**
     * 查询所有路段（交管端路段管理列表使用）
     */
    List<HighwaySection> selectAll();

    /**
     * 根据所属高速名称查询路段列表
     *
     * @param highway 高速公路名称，如"G4京港澳高速"
     */
    List<HighwaySection> selectByHighway(@Param("highway") String highway);

    /**
     * 更新路段信息
     */
    int update(HighwaySection section);

    /**
     * 根据主键删除路段（物理删除）
     */
    int deleteById(@Param("id") Long id);
}
