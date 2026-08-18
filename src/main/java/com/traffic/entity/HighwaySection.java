package com.traffic.entity;

import java.util.Date;

/**
 * 高速路段信息实体类
 */
public class HighwaySection {
    private Long id;
    private String sectionId;
    private String sectionName;
    private String highway;
    private Double startMileage;
    private Double endMileage;
    private Integer laneCount;
    private Integer speedLimit;
    private String status;
    private Date createTime;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getSectionId() { return sectionId; }
    public void setSectionId(String sectionId) { this.sectionId = sectionId; }
    public String getSectionName() { return sectionName; }
    public void setSectionName(String sectionName) { this.sectionName = sectionName; }
    public String getHighway() { return highway; }
    public void setHighway(String highway) { this.highway = highway; }
    public Double getStartMileage() { return startMileage; }
    public void setStartMileage(Double startMileage) { this.startMileage = startMileage; }
    public Double getEndMileage() { return endMileage; }
    public void setEndMileage(Double endMileage) { this.endMileage = endMileage; }
    public Integer getLaneCount() { return laneCount; }
    public void setLaneCount(Integer laneCount) { this.laneCount = laneCount; }
    public Integer getSpeedLimit() { return speedLimit; }
    public void setSpeedLimit(Integer speedLimit) { this.speedLimit = speedLimit; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Date getCreateTime() { return createTime; }
    public void setCreateTime(Date createTime) { this.createTime = createTime; }
}
