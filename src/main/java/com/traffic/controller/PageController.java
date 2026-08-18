package com.traffic.controller;

import com.traffic.mapper.SystemConfigMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.GetMapping;

/**
 * 页面跳转控制器
 *
 * <p>负责渲染 JSP 视图页面，将高德地图 API Key 等配置注入模板变量。
 * Key 优先从数据库 system_config 表读取，未配置时使用代码内置默认值。
 */
@Controller
public class PageController {

    @Autowired
    private SystemConfigMapper systemConfigMapper;

    /** 高德 JS API Key 默认值（数据库未配置时使用） */
    private static final String DEFAULT_KEY      = "22592a7d657cae6794d7fa97f27ee905";

    /** 高德 JS API 安全密钥默认值 */
    private static final String DEFAULT_SEC_CODE = "b2b7561a61805e616461d8426c6620fd";

    /**
     * 从数据库读取高德 JS API Key，未配置则返回默认值
     */
    private String getKey() {
        String k = systemConfigMapper.selectValue("amap_api_key");
        return (k != null && !k.isEmpty()) ? k : DEFAULT_KEY;
    }

    /**
     * 从数据库读取高德 JS API 安全密钥，未配置则返回默认值
     */
    private String getSecCode() {
        String s = systemConfigMapper.selectValue("amap_security_code");
        return (s != null && !s.isEmpty()) ? s : DEFAULT_SEC_CODE;
    }

    /**
     * 根路径重定向到公众端
     */
    @GetMapping("/")
    public String root() {
        return "redirect:/public";
    }

    /**
     * 公众端页面（无需登录）
     * 将高德 Key 注入模板，供前端地图初始化使用
     */
    @GetMapping({"/public", "/index"})
    public String publicPage(Model model) {
        model.addAttribute("amapKey",     getKey());
        model.addAttribute("amapSecCode", getSecCode());
        return "public";
    }

    /**
     * 交管端页面（需要登录）
     * 检查 Session 中是否存在 adminUser，未登录则重定向到公众端并携带 needLogin=1 参数触发登录弹窗
     */
    @GetMapping("/admin")
    public String index(Model model, javax.servlet.http.HttpSession session) {
        if (session.getAttribute("adminUser") == null) {
            return "redirect:/public?needLogin=1";
        }
        model.addAttribute("amapKey",     getKey());
        model.addAttribute("amapSecCode", getSecCode());
        return "index";
    }
}
