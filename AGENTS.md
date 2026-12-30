# 仓库开发指南（给 agent）

本仓库是 **abap-atlas-skill**：给 agent 的 ABAP / CDS / RAP 后端工作法、任务卡、知识册与安装器。
包体默认安装到工作区 `.agents/skills/abap-atlas/`（用户级 `~/.agents/skills/abap-atlas/`）；
安装器另支持 Orca ADE 的单开发 bot 安装模式（`install --orca`，单个开发 bot `abap-atlas`）。本仓库开发时读 `contracts/` 与
`cards/`（包的内容本体），入口与安装模板只是路由和安装器材料。

## 先读什么

1. 改哪一类东西 → `CONTRIBUTING.md` 的改动类型与验证表。
2. 写法 → `contracts/20-writing.md`（七节卡片、步骤写动作、一个事实只有一处）。
3. 设计边界与结构 → `docs/DESIGN.md`；红线 → `contracts/00-nonnegotiables.md`。

## 命令

```powershell
npm test              # lint 单测 + CLI 单测 + 生成物同步 + 结构检查 + 私有层检查
npm run index         # 刷新 cards/index.json 与块地图路由块
node tools/check.mjs  # 只跑内容 / 结构 / 引用（含节号）/ 工具面 / 写法检查
```

## 硬约束

- 卡片里不抄 MCP 工具参数、动作表、回包字段或错误码；单一真源在工具自己的说明里（已实测 / 已钉住的判据键按 `contracts/20-writing.md` §2 例外）。
- 不写真实系统 id、客户名、请求号、本机用户路径或私有词；示例与文档用占位符。
- 改卡片或知识册必须过 `npm test`；动过卡片 frontmatter 再跑 `npm run index`。
- 文件统一 LF、无 BOM；内容 / 结构 / 契约检查在本仓，格式与隐私检查由维护流水线负责（不在本仓阻断）。
- 不为过门改门：门红了先看内容；结构性变化同步更新检查，保持同等严格度。
- 不在 `knowledge/` 新建「手册」式长文；一册只回答一个问题。
- 不提交、不升版：版本号、`VERSION` 与 `CHANGELOG.md` 由发布流水线统一处理。

## 卡片与路径

- 21 张任务卡在 `cards/*/card.md`，固定七节；`card.md` 是唯一卡片文件名。
- 块地图只做卡路由；卡清单由卡片 `description` 生成（`tools/build-routes.mjs`）。
- 全包唯一入口是包根 `SKILL.md`；卡片、知识册、契约与模板都相对包根解析。

## 双模式安装

- **普通 IDE**：`abap-atlas-skill install --apply`（工作区，默认 `.agents/skills/abap-atlas/`）
  或 `abap-atlas-skill install --user --apply`（`~/.agents/skills/abap-atlas/`）。
- **Orca ADE**：`abap-atlas-skill install --orca --apply` 默认把同一包体装到单个开发 bot
  `abap-atlas` 的 `skills/abap-atlas/`，写 `SOUL.md` / `MEMORY.md`（模板在 `orca/SOUL.md` 与
  `orca/MEMORY.md`），并挂 `abap-atlas` MCP；`--bot <名称>` 只针对该单个 bot，
  `--skills-only` 只写 skill 包体与 manifest（跳过 SOUL / MEMORY / MCP，给外部控制面维护
  SOUL / MEMORY 的 bot 用），`--force-soul` 覆盖被判 preserved 的 SOUL（先备份，MEMORY 仍保护，
  预演给 warning，用于刷新单 bot SOUL）。大任务 / 并行任务由该 bot 用 Orca worker
  （`orca orchestration worker-start ...`）按需协助，没有常驻协作 bot；Bots 文件夹与群聊由
  owner 在 Orca UI 管理（单 bot 归属即可），安装器只写 bot home 文件 / MCP / 设置，
  不创建、不修改文件夹、群聊或成员关系。bot 目标清单与安装器映射见 `tools/orca-bots.mjs`，
  模板见 `orca/`；创建缺失 bot 的引导、参数、迁移与卸载见 `docs/USAGE.md`。
- 改 Orca 模板或 bot 目标时同步 `orca/` 与 `tools/orca-bots.mjs`，并跑 `npm test`（含
  `tools/cli.test.mjs` 的单 bot 用例与 `tools/check.mjs` 的模板检查）。

## 维护规则（维护 bot / worker 共用）

- 改动前逐项评估并给证据：性能、旧功能回归风险（新 bug）、token 消耗是否最优、扩展性、维护性；缺权威依据先查权威资料并引用。
- 文档重功能轻描述，不强制 Markdown 格式校验（结构 / 引用 / 功能检查保留）。
- 行为改动补测试，不削弱旧测试；版本号、`VERSION` 与 `CHANGELOG.md` 由发布流水线处理；不写私有事实。
- 内容 / 结构 / 契约检查在本仓（`npm test` 与 `tools/check.mjs`）；格式（LF / BOM）与隐私检查由维护流水线负责（不在本仓阻断）。
