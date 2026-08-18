package com.traffic.controller;

import com.traffic.entity.AdminUser;
import com.traffic.mapper.AdminUserMapper;
import com.traffic.mapper.SystemConfigMapper;
import com.traffic.util.Result;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpSession;
import java.util.Map;

/**
 * 交管后台管理控制器
 *
 * <p>提供交管端的账号认证和系统配置管理接口：
 * <ul>
 *   <li>登录/退出：基于 HttpSession 实现无状态鉴权</li>
 *   <li>密码修改：需验证原密码后才允许更新</li>
 *   <li>高德 API Key 管理：JS Key、安全密钥、Web 服务 Key 均存储于数据库，支持热更新</li>
 * </ul>
 * 接口路径前缀：/api/admin
 * 除登录接口外，所有写操作均需检查 Session 中的 adminUser 属性。
 */
@RestController
@RequestMapping("/api/admin")
public class AdminController {

    @Autowired
    private AdminUserMapper adminUserMapper;

    @Autowired
    private SystemConfigMapper systemConfigMapper;

    /** system_config 表中高德 JS API Key 的配置键 */
    private static final String AMAP_KEY      = "amap_api_key";

    /** system_config 表中高德 JS API 安全密钥的配置键 */
    private static final String AMAP_SEC_CODE = "amap_security_code";

    /** system_config 表中高德 Web 服务 Key 的配置键 */
    private static final String AMAP_WS_KEY   = "amap_ws_key";

    /**
     * 管理员登录
     * 验证用户名和密码（当前为明文比对），成功后将用户名写入 Session
     *
     * @param body    包含 username 和 password 的 JSON 请求体
     * @param session HTTP Session，登录成功后存入 adminUser 属性
     */
    @PostMapping("/login")
    public Result<Void> login(@RequestBody Map<String, String> body, HttpSession session) {
        String username = body.get("username");
        String password = body.get("password");
        if (username == null || password == null) {
            return Result.error("账号或密码不能为空");
        }
        AdminUser user = adminUserMapper.selectByUsername(username);
        if (user == null || !user.getPassword().equals(password)) {
            return Result.error("账号或密码错误");
        }
        // 登录成功，将用户名存入 Session
        session.setAttribute("adminUser", username);
        return Result.success();
    }

    /**
     * 退出登录，清除 Session 中的 adminUser 属性
     */
    @PostMapping("/logout")
    public Result<Void> logout(HttpSession session) {
        session.removeAttribute("adminUser");
        return Result.success();
    }

    /**
     * 修改密码（需已登录）
     * 验证原密码正确后更新为新密码，修改成功后前端会自动退出重新登录
     *
     * @param body 包含 oldPassword 和 newPassword 的 JSON 请求体
     */
    @PostMapping("/password")
    public Result<Void> changePassword(@RequestBody Map<String, String> body, HttpSession session) {
        String adminUser = (String) session.getAttribute("adminUser");
        if (adminUser == null) {
            return Result.error("未登录");
        }
        String oldPassword = body.get("oldPassword");
        String newPassword = body.get("newPassword");
        if (oldPassword == null || newPassword == null || newPassword.trim().isEmpty()) {
            return Result.error("参数不完整");
        }
        AdminUser user = adminUserMapper.selectByUsername(adminUser);
        if (user == null || !user.getPassword().equals(oldPassword)) {
            return Result.error("原密码错误");
        }
        adminUserMapper.updatePassword(adminUser, newPassword);
        return Result.success();
    }

    /**
     * 检查当前登录状态
     * 前端页面加载时调用，未登录则跳转到公众端
     *
     * @return 已登录时返回当前用户名，未登录返回 500 错误
     */
    @GetMapping("/check")
    public Result<String> check(HttpSession session) {
        String adminUser = (String) session.getAttribute("adminUser");
        if (adminUser == null) {
            return Result.error("未登录");
        }
        return Result.success(adminUser);
    }

    /**
     * 获取当前高德 JS API Key（需已登录）
     */
    @GetMapping("/amap-key")
    public Result<String> getAmapKey(HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String key = systemConfigMapper.selectValue(AMAP_KEY);
        return Result.success(key != null ? key : "");
    }

    /**
     * 更新高德 JS API Key（需已登录）
     * 修改后需刷新页面才能生效（Key 在页面加载时注入模板）
     */
    @PostMapping("/amap-key")
    public Result<Void> updateAmapKey(@RequestBody Map<String, String> body, HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String key = body.get("key");
        if (key == null || key.trim().isEmpty()) return Result.error("Key 不能为空");
        systemConfigMapper.upsertValue(AMAP_KEY, key.trim());
        return Result.success();
    }

    /**
     * 获取当前高德 Web 服务 Key（需已登录）
     * Web 服务 Key 用于路线规划和地理编码接口
     */
    @GetMapping("/ws-key")
    public Result<String> getWsKey(HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String key = systemConfigMapper.selectValue(AMAP_WS_KEY);
        return Result.success(key != null ? key : "");
    }

    /**
     * 更新高德 Web 服务 Key（需已登录）
     */
    @PostMapping("/ws-key")
    public Result<Void> updateWsKey(@RequestBody Map<String, String> body, HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String key = body.get("key");
        if (key == null || key.trim().isEmpty()) return Result.error("Key 不能为空");
        systemConfigMapper.upsertValue(AMAP_WS_KEY, key.trim());
        return Result.success();
    }

    /**
     * 获取当前高德 JS API 安全密钥（需已登录）
     */
    @GetMapping("/sec-code")
    public Result<String> getSecCode(HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String code = systemConfigMapper.selectValue(AMAP_SEC_CODE);
        return Result.success(code != null ? code : "");
    }

    /**
     * 更新高德 JS API 安全密钥（需已登录）
     * 修改后需刷新页面才能生效
     */
    @PostMapping("/sec-code")
    public Result<Void> updateSecCode(@RequestBody Map<String, String> body, HttpSession session) {
        if (session.getAttribute("adminUser") == null) return Result.error("未登录");
        String code = body.get("key");
        if (code == null || code.trim().isEmpty()) return Result.error("安全密钥不能为空");
        systemConfigMapper.upsertValue(AMAP_SEC_CODE, code.trim());
        return Result.success();
    }
}
