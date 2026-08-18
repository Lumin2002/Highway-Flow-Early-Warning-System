package com.traffic.entity;

import java.util.Date;

/**
 * 交通流量数据实体类
 */
public class TrafficData {
    private Long id;
    private String sectionId;
    private String sectionName;
    private Integer vehicleCount;
    private Double avgSpeed;
    private Double density;
    private Integer laneOccupancy;
    private String status;
    private Double lng;          // 道路位置经度
    private Double lat;          // 道路位置纬度
    private Date collectTime;
    private Date createTime;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getSectionId() { return sectionId; }
    public void setSectionId(String sectionId) { this.sectionId = sectionId; }
    public String getSectionName() { return sectionName; }
    public void setSectionName(String sectionName) { this.sectionName = sectionName; }
    public Integer getVehicleCount() { return vehicleCount; }
    public void setVehicleCount(Integer vehicleCount) { this.vehicleCount = vehicleCount; }
    public Double getAvgSpeed() { return avgSpeed; }
    public void setAvgSpeed(Double avgSpeed) { this.avgSpeed = avgSpeed; }
    public Double getDensity() { return density; }
    public void setDensity(Double density) { this.density = density; }
    public Integer getLaneOccupancy() { return laneOccupancy; }
    public void setLaneOccupancy(Integer laneOccupancy) { this.laneOccupancy = laneOccupancy; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Double getLng() { return lng; }
    public void setLng(Double lng) { this.lng = lng; }
    public Double getLat() { return lat; }
    public void setLat(Double lat) { this.lat = lat; }
    public Date getCollectTime() { return collectTime; }
    public void setCollectTime(Date collectTime) { this.collectTime = collectTime; }
    public Date getCreateTime() { return createTime; }
    public void setCreateTime(Date createTime) { this.createTime = createTime; }
}
