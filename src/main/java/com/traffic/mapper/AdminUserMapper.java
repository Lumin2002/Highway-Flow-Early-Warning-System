package com.traffic.mapper;

import com.traffic.entity.AdminUser;
import org.apache.ibatis.annotations.Param;

public interface AdminUserMapper {

    AdminUser selectByUsername(@Param("username") String username);

    int updatePassword(@Param("username") String username, @Param("newPassword") String newPassword);
}
