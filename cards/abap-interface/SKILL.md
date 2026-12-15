---
name: abap-interface
description: 做系统间或程序间的接口与批处理 —— 调标准 BAPI 建单改单、对外提供 RFC、SUBMIT 跑别的程序、程序间传值、BDC 批量录屏。用户说「调 BAPI 建个采购订单」「给外部系统提供接口」「跑另一个程序拿结果」「批量导入」「做成后台作业」时用。先判方向与实时性，再选通道。标准程序里加校验用 abap-enhancement；读用户文件做校验用 abap-file-io。
block: abap
---

# 接口与批处理：先判方向，再选通道，最后证明对方收到了

## 1. 触发

- 数据要**跨程序 / 跨系统**流动，或要**批量**产生业务单据。
- 不适用：只是读数据 → `abap-verify-data`；只是增强标准逻辑 → `abap-enhancement`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **方向** | 出（本系统调别人）/ 入（别人调本系统） | 选错通道，白写 |
| **实时性** | 同步 / 异步 / 批量定时 | 同步做批量 ⇒ 超时 |
| **对端有没有标准通道** | 按名搜 BAPI / 函数；关键字语义查系统的关键字文档 | 自造写库通道 = 踩红线 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判开发模型与 released API；接口优先 released API / RAP 服务 / BAPI。

1. **判方向与实时性**，落到通道表：

| 场景 | 通道 |
|---|---|
| 写标准业务数据 | BAPI（+ `BAPI_TRANSACTION_COMMIT`） |
| 对外提供函数 | RFC-enabled 函数模块 |
| 跑另一个程序并拿列表 | `SUBMIT … AND RETURN` + `EXPORTING LIST TO MEMORY` |
| 程序间传内表 | `EXPORT`/`IMPORT` 到 `MEMORY ID`，或共享内存 |
| 批量录屏（无 BAPI） | BDC：`BDCDATA` + `CALL TRANSACTION … USING` |
| 大批量定时 | 后台作业 + 分包 + 提交点 |

2. **写之前取证**：先确认对端接口 / BAPI / 函数存在；`SUBMIT` / `CALL TRANSACTION` 的参数语义查系统的关键字文档（不按记忆写）。
3. **实现**：
   - BAPI：`CALL FUNCTION` → 检查 `BAPIRET2` **每一条** → 成功才 `BAPI_TRANSACTION_COMMIT EXPORTING wait = abap_true`，失败 `BAPI_TRANSACTION_ROLLBACK`。
   - RFC：函数必须勾远程启用；连接参数由用户在 SM59 配，代码里只引用逻辑目标。
   - `SUBMIT`：`WITH` 传选择屏；要列表就 `EXPORTING LIST TO MEMORY` + `LIST_FROM_MEMORY`。
   - BDC：`MODE` 用 `N`（不显示）或 `E`（只在出错时显示）；`UPDATE` 用 `S`（同步）或 `A`（异步）。
4. **批量**：按包大小切、每包一个提交点、错误收集到日志表；**不要一个大 LUW 跑到底**。
5. **检查 → 激活 → 回读**：先检查、再激活，然后读 `active` 版本确认真值。
6. **证明对方收到**：BAPI 用返回的单号回查；RFC 用调用方日志；BDC 用错误日志与目标单据；`SUBMIT` 用拿到的列表行数。
   - （有 abap-atlas 时：`adt_search` · `adt_keyword_doc` · `adt_object_check` · `adt_object_activate` · `adt_object_read`）

## 4. 产物

按这个骨架给：

```text
通道：<BAPI / RFC / SUBMIT / BDC> —— 因为 <方向 + 实时性 + 无标准通道>
提交边界：<每包几次 commit / 失败回滚粒度>
一次真实调用：<单号 / 日志 / 行数>
```

- 通道那一行必须同时给出「为什么不是另外几种」。
- 「一次真实调用」是唯一能算证据的东西，没有它就是未验。

## 5. 完成判据

- 写操作有明确的 commit / rollback，且**检查了返回表**，不是只看 `sy-subrc`。
- 没有对标准表直接 DML（红线 §1）。
- 批量有分包与提交点，单包失败不影响已成功的包。
- 后台可运行（没有前台专属调用）。
- 对端确实收到了（有单号 / 行数 / 日志）。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| BAPI 返回成功但单据不存在 | 没调 `BAPI_TRANSACTION_COMMIT` | 补 commit（带 `wait = abap_true`） |
| `sy-subrc = 0` 但业务报错 | 错误在 `BAPIRET2` 返回表里 | 遍历返回表，遇 `type = 'E'` 即回滚 |
| `SUBMIT` 拿不到列表 | 少了 `EXPORTING LIST TO MEMORY` | 补上，再 `LIST_FROM_MEMORY` |
| RFC 连接失败 | SM59 目标没配 / 用户无权限 | 让用户配；代码里不写死主机 |
| BDC 跑到一半停住 | `MODE` 用了 `A` 且遇到弹屏 | 改 `N`；确需交互才 `E` |
| 批量作业中途 dump | 一个 LUW 太大 / 内存爆 | 分包 + 每包提交 + 释放内表 |
| `CALL TRANSACTION` 无权限 | 缺事务码授权 | 如实报，不改通道绕过 |

## 7. 只读这几册

**必读**：`knowledge/build/bapi-rfc.md` · `knowledge/build/http.md`（出站 REST 推送与幂等）· `knowledge/build/program-call.md` · `knowledge/build/batch-bdc.md` · `knowledge/intake/platform-gate.md`（语言版本 / released API）。

**按需**：标准逻辑不够、要挂增强时再读 `knowledge/build/enhancement.md`。
