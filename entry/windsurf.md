---
description: ABAP 任务包入口（路由与规则在包根 abap-atlas/SKILL.md）
trigger: always_on
---

## ABAP 任务包

**包根** = 当前客户端 skill 根里的 `abap-atlas/` 目录（Copilot `.github/skills/` · Claude `.claude/skills/` · 通用 `.agents/skills/`；用户级为对应用户目录下的 `skills/`）。`cards/…`、`knowledge/…`、`contracts/…`、`templates/…` 都相对包根解析，不是相对本文件。

本文件只做入口指针；规则与路由的唯一真源在包内：

- 路由：先读包根 `SKILL.md`。块地图 `knowledge/blocks/abap.md` · `knowledge/blocks/cds.md` · `knowledge/blocks/rap.md`；直连卡 `cards/fs-intake/SKILL.md` · `cards/abap-tech-design/SKILL.md`；无 MCP `knowledge/route/no-mcp.md`。
- 规则：红线 `contracts/00-nonnegotiables.md` · 命名流程 `contracts/10-naming.md` · 通道 `knowledge/route/atlas.md`。
- 模式与门禁：执行模式 `knowledge/route/modes.md` · 平台门 `knowledge/intake/platform-gate.md` · 质量门 `knowledge/verify/quality-gates.md` · 症状索引 `knowledge/gotchas/index.md`。
