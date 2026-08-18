package com.traffic.controller;

import com.traffic.mapper.SystemConfigMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import javax.net.ssl.HttpsURLConnection;
import javax.servlet.http.HttpServletResponse;
import java.io.*;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

@Controller
@RequestMapping("/api/weather")
public class WeatherController {

    @Autowired
    private SystemConfigMapper systemConfigMapper;

    private static final String WEATHER_URL = "https://restapi.amap.com/v3/weather/weatherInfo";
    private static final String GZ_ADCODE   = "440100";
    private static final String FALLBACK_KEY = "28b1c266522a50727c4d3e2aa3402db1";

    private String getKey() {
        String key = systemConfigMapper.selectValue("amap_ws_key");
        return (key != null && !key.trim().isEmpty()) ? key.trim() : FALLBACK_KEY;
    }

    @GetMapping("/live")
    public void live(@RequestParam(defaultValue = GZ_ADCODE) String city,
                     HttpServletResponse response) throws IOException {
        writeJson(response, fetch(city, "base"));
    }

    @GetMapping("/forecast")
    public void forecast(@RequestParam(defaultValue = GZ_ADCODE) String city,
                         HttpServletResponse response) throws IOException {
        writeJson(response, fetch(city, "all"));
    }

    private void writeJson(HttpServletResponse response, String json) throws IOException {
        response.setContentType("application/json;charset=UTF-8");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(json);
    }

    private String fetch(String city, String extensions) {
        try {
            String url = WEATHER_URL
                    + "?key="        + getKey()
                    + "&city="       + URLEncoder.encode(city, StandardCharsets.UTF_8.name())
                    + "&extensions=" + extensions
                    + "&output=JSON";
            return httpGet(url);
        } catch (Exception e) {
            return "{\"status\":\"0\",\"info\":\"" + e.getMessage().replace("\"", "'") + "\"}";
        }
    }

    private String httpGet(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(8000);
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("User-Agent", "Mozilla/5.0");
        InputStream is = conn.getResponseCode() == 200
                ? conn.getInputStream() : conn.getErrorStream();
        if (is == null) return "{\"status\":\"0\",\"info\":\"empty\"}";
        BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = br.readLine()) != null) sb.append(line);
        br.close();
        return sb.toString();
    }
}
