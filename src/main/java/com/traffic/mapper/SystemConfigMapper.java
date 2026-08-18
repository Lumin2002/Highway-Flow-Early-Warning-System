package com.traffic.mapper;

import org.apache.ibatis.annotations.Param;

public interface SystemConfigMapper {

    String selectValue(@Param("key") String key);

    int upsertValue(@Param("key") String key, @Param("value") String value);
}
