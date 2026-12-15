# 出站 HTTP：推送、幂等与日志

> 一句话：**先定「推什么、凭什么算推过」，再写 HTTP 调用**。

## 一、方向与实时性先判

- **出站**（本系统 → 外部）走 `cl_http_client`；**入站**（外部 → 本系统）走 ICF 服务。两者不共用代码，别混在一段里。
- 能等对方回包 ⇒ 同步调用；不能等 ⇒ 先落库，再由后台作业分批推 —— 不在对话进程里等外部系统。

## 二、调用的三个硬约束

- ⚠️ **HTTP 方法用字面量** `'POST'` / `'GET'`：`if_http_request` 上没有 `c_post` 这类常量，写 `if_http_request=>c_post` 编译报 `Field "C_POST" is unknown`。
- ⚠️ **`close( )` 每条路径都要走**（成功、失败、超时），否则连接池被占住。
- **成功只看状态码**：2xx 才算对方收下；`send` / `receive` 返回 `sy-subrc = 0` 只说明传输层通了。

## 三、幂等：业务键 + 落地记录

- **业务键**：能唯一标识一条记录的字段组合（如 `BUKRS + BELNR + GJAHR`），拼成一个字符串当幂等键。
- **落地记录**二选一：
  - **应用日志**：`BAL_LOG_CREATE` 的 `extnumber` 存业务键；推之前查
    `SELECT SINGLE extnumber FROM balhdr WHERE object = … AND subobject = … AND extnumber = …`，查到就跳过；
  - **自建日志表**：主键 = 业务键，另加状态位与时间戳。
- **顺序固定**：先推 → 拿到 2xx → 再写记录。反过来会把失败记成「已推过」。

## 四、`BAL_*` 是函数模块，不是方法

```abap
CALL FUNCTION 'BAL_LOG_CREATE'
  EXPORTING  i_s_log      = ls_head
  IMPORTING  e_log_handle = lv_log
  EXCEPTIONS OTHERS       = 1.
```

- ⚠️ 写成 `BAL_LOG_CREATE( EXPORTING … )` 编译不过，报「method specification 是 `objref->method` 或 `class=>method`」—— 它们是 FM，只能用 `CALL FUNCTION`。
- `BAL_DB_SAVE` 之后 `COMMIT WORK`，日志才落库，`extnumber` 才查得到。

## 五、重试与未验

- 传输失败或非 2xx ⇒ **不写记录**，下一轮重跑就自然重试；这就是重试机制，不需要额外的重试表。
- 对方接口不可达时，本篇只能证明**代码路径正确**；真推一次是**未验项**，答复里必须写明。
