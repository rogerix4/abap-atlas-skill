# 块地图 · CDS

> 这个块管**取数语义与视图层**：视图怎么分层、注解怎么写、授权怎么落。
> 只管"暴露成服务"之前的事；暴露走 `rap` 块。

## 卡清单

> 下表由 `node tools/build-routes.mjs` 从卡片 `description` 生成（路由依据是完整触发描述）。

<!-- routes:begin -->
| 卡 | 触发（卡片 description，路由依据） |
|---|---|
| `cds-model` | 新建或修改 CDS 视图（含取数视图、值帮助视图、语义注解、访问控制 DCL、关联）。用户说「建个 CDS」「做个取数视图」「OData 的数据源」「加个值帮助」时用。只建普通视图与授权（含服务数据源），不是 RAP 根视图/投影 —— 后两者走 rap-cds-layer；暴露成服务走 rap-service。 |
<!-- routes:end -->

## 三层视图

| 层 | 只读什么 | 为什么 |
|---|---|---|
| 接口层 | 表 / 基础视图 | 口径唯一来源，别的视图从它投影 |
| 消费层 | 接口层视图 | 直接读表 = 分层倒挂，后面没人能复用 |
| 根实体 | 接口层 / 消费层视图 | 给 RAP 用；行为定义与它同名 |

- 每层用哪个前缀、`_VH` 后缀、长度上限 → `config/defaults.json` 的 `naming.patterns`；本节不抄。
- 消费层直读底层表会被评审拦 —— 这不是风格问题，是复用问题。
- 建成后**不能改名**，只能删了重建 ⇒ 起名前按 `contracts/10-naming.md` §2 的流程走。

## 四个必须给的注解

| 注解 | 给什么 | 漏了会怎样 |
|---|---|---|
| `@AccessControl.authorizationCheck` | `#CHECK` / `#NOT_REQUIRED`（后者要写理由） | 安全缺陷；评审必拦 |
| `@EndUserText.label` | 按登录语言的描述 | 前端 显示成技术名 |
| `@AbapCatalog.sqlViewName` | 经典 `define view` 才要，≤16 字符 | 建不出来 |
| `@ObjectModel.usageType` / `dataClass` | 值帮助视图必须 `#VALUE_HELP` | 值帮助识别不到 |

## 跨卡通用

模式 → `knowledge/route/modes.md` · 平台门禁 → `knowledge/intake/platform-gate.md` · 质量门 → `knowledge/verify/quality-gates.md` · 证据 → `knowledge/verify/atlas-evidence.md` · 症状 → `knowledge/gotchas/index.md` · 被拒 → `knowledge/route/atlas.md` · 无通道 → `knowledge/route/no-mcp.md` · 工具怎么调 → 工具自己的说明（`adt_help`）。

视图语法、注解、参数、DCL 的册子在 `cds-model` 的 §7 里列，这里不重复。

## 这个块不做什么

- 不写 ABAP 取数逻辑 → `abap` 块。
- 不建服务定义 / 服务绑定 → `rap` 块。
