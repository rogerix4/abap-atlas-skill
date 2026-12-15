# 平台门禁：开发模型 · 语言版本 · Clean Core 扩展层级

> 一句话：**写代码前先判系统/版本、ABAP 语言版本与 Clean Core 扩展层级；ABAP Cloud 受限语法先改路线，再选卡片。**
> 衔接 → `knowledge/verify/quality-gates.md`（质量门）；证据 → `knowledge/verify/atlas-evidence.md`；平台工具面 → 工具自己的说明。

## 一、四项先查

| 项 | 查法 | 结果怎么用 |
|---|---|---|
| **系统类型与版本** | `adt_system_facts` / `adt_system_capabilities` 现查；不按印象推 | 决定可用资源与发布能力；版本差异以系统回答为准 |
| **ABAP 语言版本** | 对象与系统事实：`Standard ABAP` / `ABAP for Cloud Development` / `ABAP for Key Users` | 决定允许的语法、对象类型与开发工具边界 |
| **Clean Core 扩展层级** | 标准配置 → key user 扩展 → on-stack 开发扩展 → side-by-side 扩展 | 决定实现落在哪一层、能不能改标准对象 |
| **released API / 扩展点** | 查系统能力与对象自身文档；标准 API 以 released 状态为准 | 只用 released 本地/远程 API、BAdI、RAP BO extension point；不直接改标准对象 |

## 二、Clean Core 判定顺序

1. **标准配置能解决** → 走配置，不写代码。
2. **key user 扩展能解决** → 走 key user 扩展（ABAP for Key Users）。
3. **需要开发者扩展** → 走 on-stack 开发扩展（ABAP for Cloud Development 或相应标准 ABAP 语言版本），只用 released API / BAdI / RAP BO extension point。
4. **核心内放不下或升级隔离要求高** → 走 side-by-side（SAP BTP）。
5. 以上都不成立或与系统能力冲突 → 停下来问用户，不自行改成修改标准对象。

## 三、ABAP Cloud 的语法/对象边界

目标为 `ABAP for Cloud Development` 时：

- 不得生成 `TABLES`、Dynpro / Web Dynpro、直接对 SAP 表 `SELECT` 等受限实现。
- 数据建模走 DDIC + CDS；事务行为走 RAP（CDS 层 → 行为 → 服务）；分析走 ABAP analytics。
- 标准业务数据写入走 released API / BAPI / 标准事务。
- 经典报表、选择屏、模块池卡片不适用：先改路线到 CDS / RAP / 分析，或确认目标系统为 Standard ABAP。

## 四、开工前写一行门禁结论

在技术方案或变更任务的开工答复里写清四项（只写结论与来源，不抄卡片的固定格式）：

```text
平台门禁：<系统/版本> · <语言版本> · <扩展层级> · <released API / 扩展点>
```

四项缺一项且无法从系统现查 ⇒ 停下来问用户；不按版本号猜。

## 五、常见场景 → 路线

| 场景 | 首选路线 |
|---|---|
| S/4HANA Cloud Public Edition / BTP ABAP environment | ABAP Cloud：CDS + RAP + released API；无经典 Dynpro/直接 SELECT |
| S/4HANA Cloud Private Edition / S/4HANA 本地 | 确认 object 语言版本；能走 ABAP Cloud 就走 ABAP Cloud，需要经典能力才用 Standard ABAP |
| 标准功能加校验/改行为 | 先查 BAdI / 扩展点 / RAP BO extension point；无可用挂点再问用户 |
| 外部集成 / 批处理 | 先判实时性与方向；优先 released API / RAP 服务 / BAPI；读 `cards/abap-interface/SKILL.md` |
| 只读分析 / 报表 | 先确认是否允许经典报表；ABAP Cloud 下走 CDS 查询/分析视图 |
