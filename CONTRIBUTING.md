# 参与

先说清楚这个包是什么：**给 AI 代理读的**流程与判断。改它之前，最该问的一句是「这张卡会不会让代理做错一件它本来能做对的事」。

## 改之前跑一遍

```powershell
npm test        # lint 单测 + CLI 单测 + 生成物同步 + 包检查 + 私有层检查
npm run index   # 改过卡片的 frontmatter 后，刷新 cards/index.json 与块地图路由块
```

`npm test` 与 `node tools/check.mjs` 的门是硬要求，红了先修再提 PR；内容 / 结构 / 契约检查在本仓，格式与隐私检查由维护流水线负责（不在本仓阻断）。`node tools/check.mjs` 查二十四项，其中这几类与内容强相关：

- **工具面**：卡片里出现的 `adt_*` 与 `action=` 对着跑着的 MCP 核（`config/mcp-contract.json` 里配了上游怎么找）。
- **写法**：模棱两可词、工具层事实（已实测 / 已钉住的判据键按 `contracts/20-writing.md` §2 例外）、参数清单、历史叙事。
- **引用、节号与孤儿**：相对链接与 `knowledge/…` 路径必须指向真实文件，`文件.md` §N 的节号必须存在；每册至少被一张卡 / 块地图 / 另一册指向；册头要有「一句话」和「→」下一步指向。
- **路由三层**：唯一入口 `SKILL.md` 带块地图 / 直连卡锚点与路径约定；块地图只列卡、不列册子；卡片 §7 分「必读 / 按需」，必读 ≤ 5 册。
- **触发题集**：`evals/triggers.json` 每卡 5 条该中 / 3 条不该中，`shouldNot` 指向的卡必须存在。
- **描述边界**：每张卡的 `description` 要点名至少一张兄弟卡，易混时直接写「用哪张」。
- **单入口与卡片命名**：包根 `SKILL.md` 是唯一入口，frontmatter 只留 `name` / `description`；卡片一律 `cards/*/card.md`；不保留 `entry/`、`agents/`、`.github/copilot-instructions.md`。
- **发布清单**：`package.json` 的 `files` 含 `orca`、不含 `agents` / `entry`；单开发 bot 的 `orca/SOUL.md` 与 `orca/MEMORY.md` 在位。
- **版本与契约**：`VERSION` 与 `package.json.version` 一致；两个仓库 README 里的关系图块与 `config/mcp-contract.json` 生成结果一致（改契约后跑 `node tools/sync-contract.mjs`）。

## 改动类型与规矩

| 你要改 | 前提 | 验证 |
|---|---|---|
| 卡片步骤 / `description` | 先读 `contracts/20-writing.md`（七节、步骤写动作、括注举例） | `npm test`；动过 `description` 就同步想一下触发话术 |
| 知识册 | 一个事实只有一处（`contracts/20-writing.md` §3） | `npm test`；册体量上限 16 KB |
| 契约（判断） | 改的是**判断**，不是工具用法 | `npm test`；涉及确定性规则的说明同步到 abap-atlas MCP 的工具校验 |
| 契约（声明） | `config/mcp-contract.json` 是最小声明：server 名、前缀、`compatible` 兼容范围（语义化版本范围，只写边界） | 跑 `node tools/sync-contract.mjs` 同步 README；上游发小版本不用动 `compatible`，大版本才改这一行 |
| 安装器 / 模板 | 普通模式只装 `.agents/skills/abap-atlas/`；Orca 模式只装单个开发 bot `abap-atlas`（`--bot <名称>` 可换单 bot 名），见 `docs/USAGE.md`，模板在 `orca/SOUL.md`、`orca/MEMORY.md` | `npm test`（`tools/cli.test.mjs` 覆盖双模式与 mock `orca`） |
| README / docs | 只写说明，不复述契约与工具事实；文档地图在 `README.md` | `npm test`；链接必须指向存在的文件 |

## 不要做的事

- 不把工具参数、动作表、回包字段抄进卡片——单一真源在工具自己的说明里（`contracts/20-writing.md` §2；已实测 / 已钉住的判据键按 §2 例外保留）。MCP 已机判或已写清的规则（语句门禁与改写、命名校验、策略、回读）同样不抄，留判断与验收。
- 不写系统 id、客户名、真实对象名、请求号或本机用户路径。示例一律占位。
- 不为过门改门：结构性变化同步更新检查，保持同等严格度；门红了先看内容。
- 不在本包里存运行台账；台账是 MCP 写的。
- 不为一次个案加「规则」。规则要能回答「下一次也适用吗」。
- 不提交、不升版：版本号、`VERSION` 与 `CHANGELOG.md` 由发布流水线统一处理。

## 提交

- 一个 PR 一件事；标题写「改什么 + 为什么」。
- 改过卡片就把 `cards/index.json` 与块地图路由块一起提交（`npm run index`）。
- 提交信息不写「update」「fix」这类空话。
