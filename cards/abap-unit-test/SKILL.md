---
name: abap-unit-test
description: 给 ABAP 代码写单元测试，或用测试证明一段逻辑对。用户说「加个单测」「怎么证明这段逻辑对」「跑一下测试」「覆盖率多少」时用。含测试类怎么建、测试关系怎么挂、结果怎么读。只查数据对错用 abap-verify-data。
block: abap
---

# 单元测试：先能建，再能跑，再看懂结果

## 1. 触发

- 要给一段逻辑加自动化验证，或要回答「这段代码对不对」。
- 不适用：只想看一条数据的值 → `abap-verify-data`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **被测对象** | 类 / 方法 / 程序 | 不知道测什么，测试就成了摆设 |
| **测试放哪** | 目标类带 `testclasses` include，还是独立测试类 | 类建的时候没开 include ⇒ 以后加不了 |
| **能跑的风险级别** | `adt_quality unit_run` 的 `riskLevels` | 只选 harmless 时，`RISK LEVEL CRITICAL` 的测试一条都不跑，看起来像「没有测试」 |

## 3. 步骤（变更/交付按序，不跳步）

> 质量门：ABAP Unit 与 ATC / where-used / 授权 / 传输的衔接见 `knowledge/verify/quality-gates.md`。

1. **确认 include**：先看目标类有没有测试 include。
   - 没有 ⇒ 创建时没带测试类开关，**补不了**。
   - 处理：改用**独立测试类**，用测试关系挂上去。
2. **写测试**（只动测试 include，不改主源码）：
   - 用 `cl_abap_unit_assert=>assert_equals` 等断言，别用 `IF` + `MESSAGE`。
   - 每个测试只验一个行为；准备数据用本地构造，不打真实业务表。
   - **写完是草稿**：先激活再跑。不激活时跑出来“没有测试”，与“测试没写”长得一模一样。
3. **挂测试关系**（独立测试类）：在被测对象上写 ABAP Doc 注释 `"! @testing <被测对象>`。
4. **跑**：可一次跑多个对象，风险级别默认三档都给。
5. **读结果**：看清跑了多少 / 过多少 / 败多少，以及失败断言里的 **expected / actual / 行号**。
6. **要覆盖率**：跑一次覆盖率，读它给出的 measurement。
   - （有 abap-atlas 时：`adt_object_read` · `adt_object_write` · `adt_object_activate` · `adt_quality`）

## 4. 产物

- 测试方法清单（名字 · 验的行为）。
- 一次运行结果：跑了几个、过几个、失败的具体断言。
- 覆盖率（如果用户要）。

## 5. 完成判据

- 测试**真的跑了**（`ran > 0`），不是「对象里没有测试」。
- 失败的断言能指到 expected / actual / 行号。
- 测试不依赖真实业务数据或当前时间。
- 生产代码里没有为测试留的后门（`IF sy-tcode = ...` 这类）。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `ran: 0` | 没有测试方法 / 风险级别被过滤 / 测试类没挂上 / 测试 include 还是草稿 | 核 `FOR TESTING`、`riskLevels`、测试关系；草稿就 `adt_object_activate` 后再跑 |
| 测试里读不到数据 | 用了真实业务表，环境没有数据 | 改成本地构造数据 |
| 断言失败但看不出差在哪 | 用了 `IF` + `MESSAGE` | 换成 `cl_abap_unit_assert` |
| 跑测试很慢 | 打了真实表 / 起了大循环 | 缩小数据面，必要时用测试替身 |
| `empty: true` / 回包带 alert / 执行被系统禁止 | 该 client 关掉了 ABAP Unit（7.50 实测就这样答，不是包没挂上） | 先读 `alerts`；环境限制，不是测试没写；结论写「未验：本 client 禁止执行」 |

## 7. 只读这几册

**必读**：`knowledge/verify/unit-test.md` · `knowledge/verify/atlas-evidence.md`（证据与「跑了」的区别）· `knowledge/verify/quality-gates.md`（ATC / where-used / 授权 / 传输）。
