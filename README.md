<div align="center">

# abap-atlas-skill

### 给 AI 编码代理的 ABAP / CDS / RAP 后端技能包

**判断、顺序、验收与入口纪律。远端对象优先走 `abap-atlas` MCP；没装也能用。**

[![version](https://img.shields.io/github/package-json/v/rogerix4/abap-atlas-skill?style=flat-square)](package.json)
[![check](https://github.com/rogerix4/abap-atlas-skill/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/rogerix4/abap-atlas-skill/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen?style=flat-square)
![cards](https://img.shields.io/badge/cards-21-blue?style=flat-square)
![knowledge](https://img.shields.io/badge/knowledge-55-blue?style=flat-square)
![License](https://img.shields.io/badge/license-PolyForm--Noncommercial--1.0.0-orange?style=flat-square)

**[快速开始](#2-快速开始) · [一次对话](#4-一次对话怎么配合) · [命中与路由](#5-命中与路由) · [多 AI 客户端](#7-多-ai-客户端) · [文档](#11-文档) · [许可](#13-许可)**

</div>

---

> [!IMPORTANT]
> **零例外规则优先由 `abap-atlas` MCP 入口、脚本或测试兜底；本包不随包发平台钩子。**
> 客户端需要更强约束时按自己的 hook 机制加；没有 MCP 的客户端只少机器拦截这一层，红线、命名流程与任务卡仍在本包。

> [!NOTE]
> **模型按 `SKILL.md` 的 description 自动命中，也可以选 agent 或输入 `/abap-atlas`；默认不写全局指令文件。**
> 安装后 skill 的 description 参与自动路由，选中 `abap-atlas` agent 或输入 `/abap-atlas` 也能进入；需要各家的全局指令文件时显式加 `--client`。

## 1. 它解决什么问题

ABAP / CDS / RAP skill pack for AI coding agents — task cards, red lines and knowledge sheets that
pair with the [`abap-atlas`](https://github.com/rogerix4/abap-atlas) MCP server — **optional**: with it the
server owns remote facts; without it the pack still runs and the remote side goes through whatever ADT
channel you have. The pack always owns judgement and process.

本包提供：

- 21 张任务卡（固定七节：触发 / 开工前三个事实 / 步骤 / 产物 / 完成判据 / 失败 / 只读这几册）
- 块地图的卡清单由卡片 `description` 生成 —— 运行时路由依据与卡片一致
- 两种执行模式：只读 / 设计用高自由度（目标 + 约束 + 完成判据）；变更 / 交付用低自由度（按序、留证据、不跳步）
- 平台门禁：先判系统/版本、ABAP 语言版本与 Clean Core 扩展层级，再选实现路线
- 质量门：语法、ABAP Unit、ATC、where-used、授权、传输按项目要求留证据
- 55 册知识，按阶段分目录（`route` `intake` `build` `verify` `deliver` `domain` `gotchas` `cases` 实施案例库）
- 7 条红线 + 命名流程（提议 → 查重 → 用户确认 → 才建）
- 确定性规则交给 `abap-atlas` MCP（装了才有）：包 / 对象名白名单、系统模式、SQL 只读、回读校验
- 本包不带钩子：判断、顺序、验收与入口纪律都在规则、卡片与知识册里
- 工具用法与报错读法归 MCP：卡片里只写工具名与动作名，不抄参数、返回字段与错误码
- 多家 AI 客户端：Copilot / Claude Code / Cursor / Codex / Gemini CLI / Windsurf / Aider
- 一条命令装成一个 skill 目录（默认 `.agents/skills/abap-atlas/`）；`--for copilot` 时另装一个 agent

MCP 能读源码、建对象、激活、传请求，也能拒掉越权写包和未确认的删除。**但 MCP 不知道**：

- 这次该不该建这个对象、该叫什么名字、要不要先问用户；
- 写完是不是真的验过、有没有「写了没激活」就宣布完成；
- 有人在终端里 `curl /sap/bc/adt` 绕过了它。

技能包补的正是这几块：**判断、顺序、验收、入口纪律**。

## 2. 快速开始

```mermaid
flowchart TD
  A["Node.js 22 或更高版本"] --> B["装 abap-atlas MCP<br/>克隆仓库或 tarball → npm ci → npm run build"]
  B --> C["配置 abap-atlas.config.jsonc<br/>系统 id / 地址 / client / startSystems / mode: dev"]
  C --> D["客户端注册 MCP server<br/>server 名用 abap-atlas"]
  D --> E["abap-atlas doctor 验证策略"]
  A --> F["npm install -g abap-atlas-skill"]
  F --> G{"装到哪"}
  G -->|"当前项目"| H["仓库根执 abap-atlas-skill install --apply"]
  G -->|"所有仓库"| I["执 abap-atlas-skill install --user --apply"]
  G -->|"其他客户端"| J["加 --for copilot / claude<br/>或 --client ..."]
  H --> K["生成 .agents/skills/abap-atlas/"]
  I --> L["生成 ~/.agents/skills/abap-atlas/"]
  K --> M["重载窗口或新开会话"]
  L --> M
  M --> N["选 abap-atlas agent<br/>或输入 /abap-atlas"]
```

两条安装线互相独立：先装 MCP 再装 skill 最顺，顺序反过来也能用。

```powershell
npm install -g abap-atlas-skill
cd <你的仓库>
abap-atlas-skill install --apply                     # 工作区，装到 .agents/skills/abap-atlas（预演去掉 --apply）
abap-atlas-skill install --user --apply              # 用户级，装到 ~/.agents/skills/abap-atlas（跨仓库）
abap-atlas-skill install --for copilot,agents --apply         # 再加 VS Code 的 .github/skills 指针与 agent
abap-atlas-skill install --for claude --apply        # 包体直接装到 Claude Code 的 skill 根
abap-atlas-skill install --for copilot,claude,agents --apply   # 三家都看到（其余的只放指针）
abap-atlas-skill doctor                              # 哪些根装了什么
abap-atlas-skill uninstall --apply                   # 只删哈希对得上的，你改过的留着
```

## 3. 装完得到什么

```text
<仓库>/.agents/skills/abap-atlas/          ← 唯一的 skill 目录，包体全在里面（默认根）
  SKILL.md                              入口：路由到块地图与卡片
  cards/<名>/SKILL.md                   21 张任务卡
  knowledge/ contracts/ templates/ config/ tools/
  VERSION  .manifest.json               安装记录（哈希表，卸载与 doctor 按它走）
```

用户级把 skill 目录落到 `~/.agents/skills/abap-atlas/`。`--for` 里含 `copilot` 时另写一个 agent（工作区 `<仓库>/.github/agents/abap-atlas.agent.md`，用户级 VS Code 的 user prompts 目录）—— 选中它才会用本包。

## 4. 一次对话怎么配合

```mermaid
sequenceDiagram
  actor U as 用户
  participant C as AI 客户端
  participant A as abap-atlas agent
  participant S as skill 包
  participant M as abap-atlas MCP
  participant SAP as SAP ADT

  U->>C: skill 自动命中，或选 abap-atlas agent / 输入 /abap-atlas
  C->>A: 加载 agent 指令
  A->>S: SKILL.md → 块地图 → 命中任务卡
  A->>S: 按卡片 §7 读必读知识册
  A->>M: adt_system_list / adt_help / adt_catalog_search
  M-->>A: 系统策略、工具目录、参数 schema
  A->>M: adt_object_bundle / adt_object_create / adt_object_write
  M->>SAP: ADT REST 请求
  SAP-->>M: 系统响应
  M-->>A: 回包与回读证据
  A->>M: adt_object_check → adt_object_activate → adt_object_read
  M-->>A: 激活与 active 版回读
  A->>S: 按 deliver / habits 整理产物
  A-->>U: 结论 + 已验 / 未验 + 证据
```

## 5. 命中与路由

```mermaid
flowchart TD
  U["用户消息"] --> T{"触发入口"}
  T -->|"skill 按 description 自动命中"| E["加载入口指令 / SKILL.md"]
  T -->|"选中 abap-atlas agent"| E
  T -->|"手动输入 /abap-atlas"| E
  T -.->|"可选：--client 安装的全局指令文件"| E
  T -->|"都没有"| N["普通会话：不加载本包<br/>直接调用 MCP 工具不受任务卡 / 红线约束"]

  E --> S{"范围是 ABAP / CDS / RAP 后端？"}
  S -->|"否：Fiori / UI5 前端"| OUT["说明范围，不硬做"]
  S -->|"是"| R{"请求类型"}

  R -->|"读 FS / 业务逻辑翻译"| F["直连 cards/fs-intake/SKILL.md"]
  R -->|"只出技术方案"| D["直连 cards/abap-tech-design/SKILL.md"]
  R -->|"工具怎么调 / 报错怎么读"| H["adt_help 工具自身说明"]
  R -->|"被拒后的判断 / 通道纪律"| A["knowledge/route/atlas.md"]
  R -->|"ABAP 程序 / 类 / DDIC / 报表 / 增强 / 接口 / 文件 / 排错 / 交付 / 单测 / 审查 / 性能 / 迁移"| BA["knowledge/blocks/abap.md"]
  R -->|"CDS 视图 / 授权 / 注解"| BC["knowledge/blocks/cds.md"]
  R -->|"RAP 后端（CDS 层 → 行为 → 服务）"| BR["knowledge/blocks/rap.md"]

  BA --> M["按卡片 description 匹配<br/>块地图只给候选"]
  BC --> M
  BR --> M
  M --> C["命中唯一卡：按模式使用<br/>只读/设计轻流程 · 变更/交付按序"]
  F --> C
  D --> C

  C --> P["只读/设计：先自行核对 §2<br/>变更/交付：三行先写出来"]
  P -->|"缺关键项"| ASK["停下来问用户"]
  P -->|"齐了"| X["§3 按模式执行<br/>破坏性操作先问，起名走提议 → 查重 → 确认 → 才建"]

  X --> CH{"会话里有 abap-atlas MCP 的 adt_* 吗？"}
  CH -->|"有"| MCP["按卡片调用 abap-atlas MCP<br/>写操作点名系统并确认可写"]
  CH -->|"没有"| NO["读 knowledge/route/no-mcp.md<br/>用别的通道要说明通道并照样回读"]
  MCP --> V["§5 完成判据逐条核对<br/>已验 / 未验 + 证据"]
  NO --> V
  V --> DEL["§4 按产物骨架交付"]
  V -.->|"§6 走不通"| FB["停 / 问 / 换路<br/>description 点名兄弟卡时转卡"]
```

- `SKILL.md` 的 description 参与自动路由：模型按它命中本包；选中 agent 或手动 `/abap-atlas` 也能进入。
- `--client` 是可选全局入口：`copilot` / `claude` / `cursor` / `agents-md` / `gemini-md` / `windsurf` / `aider` 会写各家的全局指令文件，内容与入口同源，装了就在每个会话生效，不依赖自动命中；默认安装不写这些文件。
- 块地图只给候选卡，真正命中靠每张卡的 `description`；`fs-intake` 与 `abap-tech-design` 从入口直连，`cards/index.json` 是生成物，不参与路由。
- 没命中本包、也没装 `--client` 全局入口的对话不加载本包；普通会话里直接调 MCP 工具不受任务卡与红线约束。
- 只有在 skill 流程里才会按任务卡调用 `adt_*` 工具；会话里没有 MCP 时走无 MCP 分支。
- 安装、调用时序、触发边界与各客户端的接法见 `docs/USAGE.md`；两仓的联动与契约检查见 `docs/DESIGN.md` §十一。

## 6. 与 abap-atlas 的关系

两个仓库各自独立发版，唯一的连接点是 MCP 运行时的自描述面（`tools/list` · `adt_help` · `adt_catalog_search`）。关系图与版本契约由 `config/mcp-contract.json` 生成，`node tools/sync-contract.mjs` 把同一块写进两个仓库的 README；不手改。

<!-- abap-atlas:contract:begin -->
```mermaid
flowchart LR
  atlas["abap-atlas<br/>MCP server<br/>tools · policy · read-back"]
  skill["abap-atlas-skill<br/>workflows · platform gates · evidence"]
  atlas -->|"runtime: MCP self-description<br/>tools/list · adt_help · adt_catalog_search"| skill
  skill -.->|"dev: contract test<br/>tools/check.mjs"| atlas
  atlas -.->|"release: repository_dispatch"| skill
```

Contract: server `abap-atlas` · tool prefix `adt_` · compatible with `>=1.0.0 <2.0.0`
<!-- abap-atlas:contract:end -->

## 7. 多 AI 客户端

skill 的格式是通用的（`<根>/<名字>/SKILL.md` + 一份 description），所以同一份包能直接被每家客户端读到。
`--for` 选**哪些根**（可多写，默认 `agents`）：**第一个放全量包体，其余各家放一个指向它的 `SKILL.md`**
—— 一份包体多处引用，不会四份拷贝走神。

| 客户端 | 工作区根 | 用户级根 |
|---|---|---|
| 通用 `.agents` 约定（默认） | `.agents/skills/` | `~/.agents/skills/` |
| GitHub Copilot / VS Code | `.github/skills/` | `~/.copilot/skills/` |
| Claude Code | `.claude/skills/` | `~/.claude/skills/`（或 `CLAUDE_CONFIG_DIR`） |

agent 只在 `--for` 里含 `copilot` 时一起装（选它才会用本包）；其他客户端用 skill 自己。

默认**不**写 `copilot-instructions.md` / `CLAUDE.md` / `AGENTS.md` / `GEMINI.md` / `.cursor/rules` /
`.windsurf/rules` / `CONVENTIONS.md`：那些文件一装就全局生效，会把本包带进每一个会话。要它们加 `--client`：

| `--client` | 写什么 |
|---|---|
| `copilot` | `.github/copilot-instructions.md` |
| `claude` | `CLAUDE.md`（标记块） |
| `cursor` | `.cursor/rules/abap-atlas.mdc` |
| `agents-md` | `AGENTS.md`（标记块） |
| `gemini-md` | `GEMINI.md`（标记块） |
| `windsurf` | `.windsurf/rules/abap-atlas.md`（`trigger: always_on`） |
| `aider` | `CONVENTIONS.md`（标记块） |

四个标记块入口（claude / agents / gemini / aider）写的是同一段文字，改一处就是改四处（`check.mjs` 会校）。

**拦截由 abap-atlas MCP 与包内脚本（lint / naming）提供，本包不带平台钩子**：没有 MCP 的客户端只少 MCP 这一层，红线、命名流程、任务卡全都在，靠模型自己遵守。

## 8. 七条红线与写法

### 8.1 七条红线

1. 标准表零直写，不许 `EXEC SQL` / 动态 SQL 开新通道。
2. 远端优先走 `abap-atlas` 的 `adt_*`；它不在时用别的通道，但要说明通道并照样回读验证。
3. 不猜：语法、参数、表名列名、列语义都先取证，取不到写「未验」。
4. 破坏性操作先问；建之前按类型查重，命中就停。
5. 未验不许说完成：`已验` / `未验` 两栏 + 证据一行。
6. 私有事实不进产物。
7. 系统与对象名由用户点名才算数：没点名就停下来问，不搜不猜，确认不了当不存在 / 访问不了。

全文 `contracts/00-nonnegotiables.md`。

### 8.2 写法规范

库里的每句话要么是**规范用法**，要么是**禁止用法**，不写模棱两可的词。规则见 `contracts/20-writing.md`，由 `tools/check.mjs` 强制。

### 8.3 命名：一处事实

规则只在 `config/defaults.json`（29 个 ADT 类型 + 一对一模板 + 长度上限 + 19 类非 ADT 对象）；项目差异写包外私有层，升级不会被覆盖。`node tools/config.mjs --print` 看合并结果，见 `docs/PRIVATE-CONFIG.md`。

## 9. 确定性规则归 MCP 与脚本

本包**不带平台钩子**。能机判的规则由 abap-atlas 在发送前拒绝，或由包内脚本/测试兜底，跨客户端生效：

| 规则 | 由谁拒 / 判 |
|---|---|
| 包白名单、对象名白名单、系统模式、目的地/传输请求白名单、SQL 只读、锁、回读校验 | `abap-atlas` 的 policy 与工具 |
| 建表 / 结构时名字第 2、3 位是下划线 | `adt_object_create` 的创建校验（`TABL` / `STRU`）+ `config/defaults.json` / `tools/config.mjs` |
| 传输请求描述写非 ASCII | `adt_transport_write action=create` 的本机校验 |
| 标准表直写、无驱动集取数、ALV 文本等源码判据 | `tools/lint.mjs`（写前/审查/自检调用） |
| 命名族、长度、模板 | `config/defaults.json` + `tools/config.mjs`（建前查重用 `adt_search`） |
| 块地图路由与卡片 description 同步 | `tools/build-routes.mjs --check` 与 `check.mjs` |

**它不知道这个名字在你项目里合不合适 —— 该问用户的一个都不能省。**

## 10. 自检

```powershell
npm test    # lint / CLI / 生成物同步（index + 块地图路由）/ 结构 / 私有层，全绿
```

| 脚本 | 证明什么 |
|---|---|
| `tools/check.mjs` | 引用无死链、工具 id 真的存在、无占位名、无隐私泄漏 |
| `tools/lint.test.mjs` | ABAP 源码判据本身是对的 |
| `tools/cli.test.mjs` | 装在临时沙箱里：十七个用例覆盖安装 / 重装 / 升级 / 卸载 / 多家 skill 根 / 旧版迁移 |
| `tools/check-private.mjs` | 清空私有层后全绿 |

`cli.test.mjs` 不开你的家目录：`COPILOT_HOME` / `CLAUDE_CONFIG_DIR` 全指到临时目录，跑完就删。
它覆盖的行为：预演不落盘、只装 skill 目录 + agent、重装幂等、外来同名文件不动、`--force` 先备份、
本地改过的文件重装与卸载都保留、标记块只摘块、`--for` 三家根（包体 + 指针）、
`--for claude`、`--user --for claude`、旧版摊开式安装按哈希清理。

## 11. 文档

| 文件 | 内容 |
|---|---|
| `docs/USAGE.md` | 工作区 / 用户级安装、验、日常、卸载、各客户端入口 |
| `docs/DESIGN.md` | 与 MCP 的边界、三层结构、卡片 / 册子、命名、自检、体量与评测 |
| `docs/PRIVATE-CONFIG.md` | 私有层怎么盖命名规则 |
| `CHANGELOG.md` | 版本变更记录 |
| `CONTRIBUTING.md` | 改卡 / 改册 / 改规则的验证 |
| `SECURITY.md` | 报告方式与安全边界 |

## 12. 不做什么

- 不连 SAP、不存地址与凭据（那是 MCP 的事）。
- 不做 Fiori / UI5 前端（只覆盖 ABAP / CDS / RAP 后端）。
- 不替你做决策：命名、取数口径、回滚粒度都要人定。
- 不装作验证过：没跑过的写「未验」。

## 13. 许可

PolyForm Noncommercial License 1.0.0：只允许非商业用途。个人使用、研究、教学、慈善机构、公共研究
机构与政府机构属于允许用途；出售、作为付费产品或服务分发，或在营利组织的业务运营中使用，需要另行
取得版权持有人的许可。因此本项目是 source-available，不是 OSI 认可的开源项目，托管平台会把它显示
为非开源许可。全文（含 Required Notice 行）见 [LICENSE](LICENSE)；商标与第三方声明见 [NOTICE](NOTICE)。
