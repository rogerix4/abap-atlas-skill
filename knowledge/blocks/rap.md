# 块地图 · RAP 后端

> 这个块管**把 CDS 变成可用的业务对象与服务**：根视图 → 行为 → 服务定义 → 服务绑定 → 发布。
> 只管后端；前端界面不在本包（`abap-atlas` 没有 UI5 通道）。

## 卡清单（按序走）

> 下表由 `node tools/build-routes.mjs` 从卡片 `description` 生成（路由依据是完整触发描述；顺序即依赖顺序）。

<!-- routes:begin -->
| 卡 | 触发（卡片 description，路由依据） |
|---|---|
| `rap-cds-layer` | RAP 的第一层 —— 建根视图实体与投影视图（`define root view entity` + `as projection on`），让业务对象有可用的数据模型。用户说「建个 RAP BO」「根视图 + 行为（先建数据层）」「先做 BO 的数据层」「根视图 + 投影」时用。只做普通 CDS 视图（含服务数据源，不是 RAP BO 根视图）→ cds-model；已建好根视图再改行为 → rap-behavior；只读需求可直接接 rap-service 跳过行为。 |
| `rap-behavior` | RAP 的第二层 —— 建行为定义（BDEF）与行为实现类，让 BO 能增删改、带校验与动作。用户说「这个 BO 要能改」「加个校验/动作」「做 managed BO」「行为实现写不出来」时用。还没建根视图/投影（包括新建 BO 时先做根视图）→ rap-cds-layer；只读需求可跳过本卡，建 SRVD / SRVB 并发布用 rap-service。 |
| `rap-service` | RAP 的第三层 —— 建服务定义（SRVD）与服务绑定（SRVB），并把服务发布出去。用户说「做个 OData 服务给前端用」「把这张视图暴露出去」「建个 service binding」「服务起不来 / 前端 404」时用。只读与带行为都能走这张。建根视图与投影用 rap-cds-layer；加校验与动作用 rap-behavior。 |
<!-- routes:end -->

- 视图不能激活就先停，别往下建。
- 只读需求可**跳过** `rap-behavior`。
- 绑定未发布就说未发布。

## 命名

根视图实体、行为定义、行为池、服务定义、服务绑定的前缀与后缀 → `config/defaults.json` 的 `naming.patterns`。
行为定义**与根视图实体同名**，是同一族里的固定关系，不单列一行。
起名走 `contracts/10-naming.md` §2 的四步。

## 能力边界（先看这张再承诺）

| 件 | 能不能交付 | 判据 |
|---|---|---|
| 只读服务（视图 + SRVD + SRVB） | 可以 | 回读三元：`version=active` · 绑定类型 · 所引 SRVD |
| 带行为的 BO | 先实测一遍再承诺 | BDEF 能否建、能否激活；handler 类能否生成 |
| 发布 | 单独一步 | `adt_release_service`；未发布就说未发布 |

- 报 `DDL source could not be saved` ⇒ 该系统不支持视图实体：**先问需求**，禁止自己换成经典视图。
- BDEF 建出来是骨架，**实体名必须等于根视图名**，否则激活报 `Type "<BDEF 名>" is unknown`。

## 跨卡通用

模式 → `knowledge/route/modes.md` · 平台门禁 → `knowledge/intake/platform-gate.md` · 质量门 → `knowledge/verify/quality-gates.md` · 证据 → `knowledge/verify/atlas-evidence.md` · 症状 → `knowledge/gotchas/index.md` · 被拒 → `knowledge/route/atlas.md` · 无通道 → `knowledge/route/no-mcp.md` · 工具怎么调 → 工具自己的说明（`adt_help`）。

BDEF、handler、EML 的册子在各卡的 §7 里列，这里不重复。

## 这个块不做什么

- 不建 Fiori / UI5 前端。
- 不做权限设计（角色、目录）—— 那是配置，不是代码。
