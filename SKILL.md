---
name: abap-atlas
description: "SAP ABAP / CDS / RAP backend skill: read an FS, design, create or change ABAP objects, test, review, transport and deliver. Use for SAP ABAP, CDS, RAP, DDIC, ATC, ABAP Unit or transport work. ABAP / CDS / RAP 后端任务包：先判执行模式与平台门禁，按块地图与卡片 description 选任务卡，远端对象优先经 abap-atlas MCP。"
user-invocable: true
argument-hint: "任务、对象名或 FS 路径，例如「给 ZMMR100 加一列」「按这个 FS 出技术方案」"
---
# ABAP 任务包入口

远端 SAP 对象优先经 **`abap-atlas` MCP**；本包是任务卡与知识册，不含任何 SAP 连接。

**包根**：本 `SKILL.md` 所在目录。下面所有 `cards/…`、`knowledge/…`、`contracts/…`、`templates/…` 都相对这个包根解析，不是相对卡片文件。

## 按需求选一个块

| 你要做的事 | 先进这张地图 | 落在哪 |
|---|---|---|
| ABAP 程序 / 类 / DDIC / 报表 / 增强 / 表单 | `knowledge/blocks/abap.md` | `cards/abap-*/SKILL.md` |
| CDS 视图 / 访问控制 / 注解 | `knowledge/blocks/cds.md` | `cards/cds-model/SKILL.md` |
| RAP 后端（CDS 层 → 行为 → 服务） | `knowledge/blocks/rap.md` | `cards/rap-*/SKILL.md` |
| 把 FS 的业务逻辑翻成 ABAP 开发逻辑 | `cards/fs-intake/SKILL.md` | — |
| 先出技术方案（对象 / 接入 / 拆分 / 验收） | `cards/abap-tech-design/SKILL.md` | — |
| 先判执行模式 / 平台门禁 | `knowledge/route/modes.md` · `knowledge/intake/platform-gate.md` | — |
| 按症状查坑（少读整册） | `knowledge/gotchas/index.md` | — |
| 工具怎么调、报错怎么读 | 工具自己的说明（`adt_help`） | — |
| 被拒之后怎么判断、通道纪律 | `knowledge/route/atlas.md` | — |
| 一条 ADT 通道都没有 | `knowledge/route/no-mcp.md` | — |

块地图的卡清单由卡片 `description` 生成 —— **路由依据就是它**；命中一张卡按模式使用（只读/设计可按需裁剪，变更/交付整张读完并按序；`cards/index.json` 是生成物，不用读）。

**按模式用卡片**（→ `knowledge/route/modes.md`）：

1. **只读 / 设计**：高自由度。§2 三项先自行核对，缺关键项再问；§3 按需裁剪；结论给关键依据，不为格式写三行事实。
2. **变更 / 交付**：低自由度。§2 三项先写出来；§3 按序不跳步；§5 逐条核对，每条附一行证据；对不上写「未验」。
3. 答复按 §4 的产物骨架给；变更/交付再按 `knowledge/verify/quality-gates.md` 过质量门。

**范围**：只做 ABAP / CDS / RAP 后端；Fiori / UI5 前端不在内，被要求时明说。

## 唯一真源（本文件不复述）

- **红线**（违反即作废，开工前必读）：`contracts/00-nonnegotiables.md`
- **命名**：规则 `config/defaults.json` · 流程 `contracts/10-naming.md`
- **通道纪律**：`knowledge/route/atlas.md`
- **执行模式**：`knowledge/route/modes.md` · **平台门禁**：`knowledge/intake/platform-gate.md`
- **证据口径**：`knowledge/verify/atlas-evidence.md` · **质量门**：`knowledge/verify/quality-gates.md`
- **症状索引**：`knowledge/gotchas/index.md`
- **交付**：清单 `knowledge/deliver/deliver.md` · 答复形状 `knowledge/deliver/habits.md`

## 包维护

`node tools/check.mjs`（结构）· `node tools/lint.mjs <文件.abap>`（源码判据）· `node tools/config.mjs --print`（命名层）。
