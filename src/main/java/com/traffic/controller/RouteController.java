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
@RequestMapping("/api/route")
public class RouteController {

    @Autowired
    private SystemConfigMapper systemConfigMapper;

    private static final String GEO_URL     = "https://restapi.amap.com/v3/geocode/geo";
    private static final String SUGGEST_URL = "https://restapi.amap.com/v3/assistant/inputtips";
    private static final String DRIVE_URL   = "https://restapi.amap.com/v5/direction/driving";
    private static final String WALK_URL    = "https://restapi.amap.com/v5/direction/walking";
    private static final String TRANSIT_URL = "https://restapi.amap.com/v5/direction/transit/integrated";

    private String getWsKey() {
        String key = systemConfigMapper.selectValue("amap_ws_key");
        return (key != null && !key.isEmpty()) ? key : "";
    }

    @GetMapping("/suggest")
    public void suggest(@RequestParam String keywords, HttpServletResponse response) throws IOException {
        String key = getWsKey();
        if (key.isEmpty()) { writeJson(response, noKey()); return; }
        try {
            writeJson(response, httpGet(SUGGEST_URL + "?key=" + key
                    + "&keywords=" + enc(keywords) + "&city=广州&citylimit=false&output=JSON"));
        } catch (Exception e) { writeJson(response, err(e)); }
    }

    @GetMapping("/geo")
    public void geo(@RequestParam String address, HttpServletResponse response) throws IOException {
        String key = getWsKey();
        if (key.isEmpty()) { writeJson(response, noKey()); return; }
        try {
            writeJson(response, httpGet(GEO_URL + "?key=" + key
                    + "&address=" + enc(address) + "&city=广州&output=JSON"));
        } catch (Exception e) { writeJson(response, err(e)); }
    }

    @GetMapping("/driving")
    public void driving(@RequestParam String origin, @RequestParam String destination,
                        HttpServletResponse response) throws IOException {
        String key = getWsKey();
        if (key.isEmpty()) { writeJson(response, noKey()); return; }
        try {
            writeJson(response, httpGet(DRIVE_URL + "?key=" + key
                    + "&origin=" + enc(origin) + "&destination=" + enc(destination)
                    + "&show_fields=cost,polyline&output=JSON"));
        } catch (Exception e) { writeJson(response, err(e)); }
    }

    @GetMapping("/walking")
    public void walking(@RequestParam String origin, @RequestParam String destination,
                        HttpServletResponse response) throws IOException {
        String key = getWsKey();
        if (key.isEmpty()) { writeJson(response, noKey()); return; }
        try {
            writeJson(response, httpGet(WALK_URL + "?key=" + key
                    + "&origin=" + enc(origin) + "&destination=" + enc(destination)
                    + "&show_fields=cost,polyline&output=JSON"));
        } catch (Exception e) { writeJson(response, err(e)); }
    }

    @GetMapping("/transit")
    public void transit(@RequestParam String origin, @RequestParam String destination,
                        HttpServletResponse response) throws IOException {
        String key = getWsKey();
        if (key.isEmpty()) { writeJson(response, noKey()); return; }
        try {
            writeJson(response, httpGet(TRANSIT_URL + "?key=" + key
                    + "&origin=" + enc(origin) + "&destination=" + enc(destination)
                    + "&city1=020&city2=020&show_fields=cost,polyline&output=JSON"));
        } catch (Exception e) { writeJson(response, err(e)); }
    }

    private void writeJson(HttpServletResponse response, String json) throws IOException {
        response.setContentType("application/json;charset=UTF-8");
        response.setCharacterEncoding("UTF-8");
        response.getWriter().write(json);
    }

    private String httpGet(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        HttpsURLConnection conn = (HttpsURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(10000);
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("User-Agent", "Mozilla/5.0");
        InputStream is = conn.getResponseCode() == 200 ? conn.getInputStream() : conn.getErrorStream();
        if (is == null) return "{\"status\":\"0\",\"info\":\"empty response\"}";
        BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
        StringBuilder sb = new StringBuilder();
        String line;
        while ((line = br.readLine()) != null) sb.append(line);
        br.close();
        return sb.toString();
    }

    private String enc(String s) throws UnsupportedEncodingException {
        return URLEncoder.encode(s, StandardCharsets.UTF_8.name());
    }

    private String noKey() { return "{\"status\":\"0\",\"info\":\"Web服务Key未配置\"}"; }

    private String err(Exception e) {
        return "{\"status\":\"0\",\"info\":\"" + e.getMessage().replace("\"", "'") + "\"}";
    }
}
