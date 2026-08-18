package com.traffic.util;

/**
 * 统一 REST API 响应结果封装类
 *
 * <p>所有 Controller 接口均返回此类型，前端通过 code 字段判断请求是否成功：
 * <ul>
 *   <li>200 - 操作成功</li>
 *   <li>500 - 操作失败（message 中包含错误原因）</li>
 * </ul>
 *
 * @param <T> 响应数据的泛型类型
 */
public class Result<T> {

    /** HTTP 业务状态码，200 表示成功，500 表示失败 */
    private Integer code;

    /** 响应消息，成功时为"操作成功"，失败时为具体错误描述 */
    private String message;

    /** 响应数据，查询类接口返回实体或列表，操作类接口为 null */
    private T data;

    public Integer getCode() { return code; }
    public void setCode(Integer code) { this.code = code; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public T getData() { return data; }
    public void setData(T data) { this.data = data; }

    /**
     * 构建无数据的成功响应（适用于增删改操作）
     */
    public static <T> Result<T> success() {
        Result<T> result = new Result<>();
        result.setCode(200);
        result.setMessage("操作成功");
        return result;
    }

    /**
     * 构建带数据的成功响应（适用于查询操作）
     *
     * @param data 响应数据
     */
    public static <T> Result<T> success(T data) {
        Result<T> result = new Result<>();
        result.setCode(200);
        result.setMessage("操作成功");
        result.setData(data);
        return result;
    }

    /**
     * 构建失败响应
     *
     * @param message 错误描述信息
     */
    public static <T> Result<T> error(String message) {
        Result<T> result = new Result<>();
        result.setCode(500);
        result.setMessage(message);
        return result;
    }
}
