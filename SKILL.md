---
name: abap-atlas
description: "SAP ABAP / CDS / RAP backend skill: read an FS, design, create or change ABAP objects, test, review, transport and deliver. Use for SAP ABAP, CDS, RAP, DDIC, ATC, ABAP Unit or transport work. ABAP / CDS / RAP 后端任务包：先判执行模式与平台门禁，按块地图与卡片 description 选任务卡，远端对象优先经 abap-atlas MCP。"
---
# ABAP 任务包入口

远端 SAP 对象优先经 **`abap-atlas` MCP**；本包是任务卡与知识册，不含任何 SAP 连接。

**包根**：本 `SKILL.md` 所在目录；`cards/…`、`knowledge/…`、`contracts/…`、`templates/…` 都相对它解析，不是相对卡片文件。

**红线先行**：未读 `contracts/00-nonnegotiables.md` 之前不发任何 `adt_*` 调用；违反即作废。

## 按需求选一个块

| 你要做的事 | 先进这张地图 | 落在哪 |
|---|---|---|
| ABAP 程序 / 类 / DDIC / 报表 / 增强 | `knowledge/blocks/abap.md` | `cards/abap-*/card.md` |
| CDS 视图 / 访问控制 / 注解 | `knowledge/blocks/cds.md` | `cards/cds-model/card.md` |
| RAP 后端（CDS → 行为 → 服务） | `knowledge/blocks/rap.md` | `cards/rap-*/card.md` |
| 把 FS 业务逻辑翻成 ABAP 开发逻辑 | `cards/fs-intake/card.md` | — |
| 先出技术方案（对象 / 接入 / 验收） | `cards/abap-tech-design/card.md` | — |
| 已有报错 / 症状，先定位到册 | `knowledge/gotchas/index.md` | — |
| 判执行模式 / 平台门禁 | `knowledge/route/modes.md` · `knowledge/intake/platform-gate.md` | — |
| 被拒后判断、通道纪律、无通道 | `knowledge/route/atlas.md` · `knowledge/route/no-mcp.md` | — |

块地图的卡清单由卡片 `description` 生成 —— **路由依据就是它**；`cards/index.json` 是生成物，不用读。

**按模式用卡**（`knowledge/route/modes.md`）：只读 / 设计，§2 先自行核对、§3 按需裁剪；变更 / 交付，§2 三项先写出、§3 按序不跳步、§5 逐条核对并附证据，对不上写「未验」。答复按 §4 骨架；变更 / 交付再过 `knowledge/verify/quality-gates.md`。

**范围**：只做 ABAP / CDS / RAP 后端；Fiori / UI5 前端不在内，被要求时明说。

**Orca 单开发 bot 模式**：Orca ADE 只保留一个 ABAP 开发 bot `abap-atlas`；它按 bot home 的 `SOUL.md` 指到 `skills/abap-atlas/SKILL.md`，覆盖 ABAP / CDS / RAP 后端全部阶段。大任务或并行任务由它用 Orca worker（`orca orchestration worker-start ...`）按需协助，不保留常驻协作 bot；Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可），`install --orca` 不改文件夹、群聊或成员关系。

## 唯一真源（本文件不复述）

- **红线**（开工前必读）：`contracts/00-nonnegotiables.md`
- **命名**：规则 `config/defaults.json` · 流程 `contracts/10-naming.md`
- **通道 / 模式 / 门禁**：`knowledge/route/atlas.md` · `knowledge/route/modes.md` · `knowledge/intake/platform-gate.md`
- **证据 / 质量 / 症状**：`knowledge/verify/atlas-evidence.md` · `knowledge/verify/quality-gates.md` · `knowledge/gotchas/index.md`
- **交付**：清单 `knowledge/deliver/deliver.md` · 答复形状 `knowledge/deliver/habits.md`
