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

**[快速开始](#2-快速开始) · [一次对话](#4-一次对话怎么配合) · [命中与路由](#5-命中与路由) · [双模式安装](#7-双模式安装) · [文档](#11-文档) · [许可](#13-许可)**

</div>

---

> [!IMPORTANT]
> **零例外规则优先由 `abap-atlas` MCP 入口、脚本或测试兜底；本包不随包发平台钩子。**
> 客户端需要更强约束时按自己的 hook 机制加；没有 MCP 的客户端只少机器拦截这一层，红线、命名流程与任务卡仍在本包。

> [!NOTE]
> **全包唯一入口是包根 `SKILL.md`；模型按它的 description 命中，或由 Orca bot 的 `SOUL.md` 指过去。**
> 安装默认只落一个 skill 根：普通 IDE 用 `.agents/skills/abap-atlas/`（或用户级 `~/.agents/skills/abap-atlas/`）；Orca ADE 落到单个开发 bot `abap-atlas` 的 bot home 的 `skills/abap-atlas/`。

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
- 双安装模式：普通 IDE 默认一个 skill 目录；Orca ADE 一键装进单个开发 bot 的 bot home 并挂 MCP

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
  G -->|"普通 IDE · 当前项目"| H["abap-atlas-skill install --apply"]
  G -->|"普通 IDE · 所有仓库"| I["abap-atlas-skill install --user --apply"]
  G -->|"Orca ADE · 单个开发 bot"| J["abap-atlas-skill install --orca --apply"]
  H --> K["生成 .agents/skills/abap-atlas/"]
  I --> L["生成 ~/.agents/skills/abap-atlas/"]
  J --> M["abap-atlas bot home 的 skills/abap-atlas/<br/>写 SOUL.md / MEMORY.md / abap-atlas MCP"]
  K --> N["重载窗口或新开会话"]
  L --> N
  N --> O["模型按 SKILL.md 的 description 命中本包"]
  M --> P["bot 读 SOUL.md → skills/abap-atlas/SKILL.md；大任务可用 Orca worker"]
```

两条安装线互相独立：先装 MCP 再装 skill 最顺，顺序反过来也能用。

```powershell
npm install -g abap-atlas-skill
cd <你的仓库>
abap-atlas-skill install --apply            # 工作区，装到 .agents/skills/abap-atlas（预演去掉 --apply）
abap-atlas-skill install --user --apply     # 用户级，装到 ~/.agents/skills/abap-atlas（跨仓库）
abap-atlas-skill install --orca --apply     # Orca ADE：装到单开发 bot abap-atlas 的 bot home
abap-atlas-skill install --orca --skills-only --bot <名称> --apply  # 只给指定 bot 装 skill 包体与 manifest
abap-atlas-skill install --orca --force-soul --apply  # 覆盖 Orca 初始/保留的 SOUL（先备份，MEMORY 不动）
abap-atlas-skill doctor                     # 安装记录与完整性
abap-atlas-skill doctor --orca              # Orca：单开发 bot 的 skill / 模板 / MCP / 配置
abap-atlas-skill uninstall --apply          # 只删哈希对得上的，你改过的留着
```

Orca ADE 模式默认只针对单个开发 bot `abap-atlas`；传 `--bot <名称>` 只针对该单 bot（名称缺失时按该名字给出创建指引）。大任务或并行任务由它用 Orca worker（`orca orchestration worker-start ...`）按需协助，没有常驻协作 bot；Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可），`install --orca` 只写 bot home 文件 / MCP / 设置，不创建或修改文件夹、群聊或成员关系。`--skills-only` 只写 skill 包体与 manifest，跳过 SOUL / MEMORY / MCP（给 release 等外部控制面维护 SOUL / MEMORY 的 bot 用）。目标 bot 必须已存在（当前 Orca CLI 不能在无头方式下建 bot）：缺失时打印单个 Create bot 指引与 `orca bot create` 卡片命令、写 0 个文件并非零退出。完整步骤、参数与 FAQ 见 `docs/USAGE.md`。

## 3. 装完得到什么

```text
<仓库>/.agents/skills/abap-atlas/          ← 普通 IDE 唯一安装根（默认）
  SKILL.md                              唯一入口：路由到块地图与卡片
  cards/<名>/card.md                    21 张任务卡
  knowledge/ contracts/ templates/ config/ tools/
  VERSION  .manifest.json               安装记录（哈希表，卸载与 doctor 按它走）
```

用户级把 skill 目录落到 `~/.agents/skills/abap-atlas/`。Orca ADE 模式落到单个开发 bot `abap-atlas` 的 `<bot home>/skills/abap-atlas/`，并在该 bot home 按条件写 `SOUL.md` / `MEMORY.md`；`orca/` 下的 `SOUL.md` 与 `MEMORY.md` 模板不进普通 skill 包体，只给安装器用。

## 4. 一次对话怎么配合

```mermaid
sequenceDiagram
  actor U as 用户
  participant C as AI 客户端或 Orca bot
  participant S as skill 包
  participant M as abap-atlas MCP
  participant SAP as SAP ADT

  U->>C: skill 自动命中，或 Orca bot 读 SOUL.md 进入
  C->>S: SKILL.md → 块地图 → 命中任务卡
  C->>S: 按卡片 §7 读必读知识册
  C->>M: adt_system_list / adt_help / adt_catalog_search
  M-->>C: 系统策略、工具目录、参数 schema
  C->>M: adt_object_bundle / adt_object_create / adt_object_write
  M->>SAP: ADT REST 请求
  SAP-->>M: 系统响应
  M-->>C: 回包与回读证据
  C->>M: adt_object_check → adt_object_activate → adt_object_read
  M-->>C: 激活与 active 版回读
  C->>S: 按 deliver / habits 整理产物
  C-->>U: 结论 + 已验 / 未验 + 证据
```

## 5. 命中与路由

```mermaid
flowchart TD
  U["用户消息"] --> T{"触发入口"}
  T -->|"普通 IDE：模型按 skill description 自动命中"| E["加载包根 SKILL.md"]
  T -->|"Orca bot：读自己的 SOUL.md，指到 skills/abap-atlas/SKILL.md"| E
  T -->|"都没有"| N["普通会话：不加载本包<br/>直接调用 MCP 工具不受任务卡 / 红线约束"]

  E --> S{"范围是 ABAP / CDS / RAP 后端？"}
  S -->|"否：Fiori / UI5 前端"| OUT["说明范围，不硬做"]
  S -->|"是"| R{"请求类型"}

  R -->|"读 FS / 业务逻辑翻译"| F["直连 cards/fs-intake/card.md"]
  R -->|"只出技术方案"| D["直连 cards/abap-tech-design/card.md"]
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

- `SKILL.md` 的 description 参与自动路由：模型按它命中本包；Orca 单个开发 bot 由自己的 `SOUL.md` 指到 bot home 里的 `skills/abap-atlas/SKILL.md`，大任务 / 并行任务用 Orca worker 按需协助。
- 块地图只给候选卡，真正命中靠每张卡的 `description`；`fs-intake` 与 `abap-tech-design` 从入口直连，`cards/index.json` 是生成物，不参与路由。
- 没命中本包的对话不加载本包；普通会话里直接调 MCP 工具不受任务卡与红线约束。
- 只有在 skill 流程里才会按任务卡调用 `adt_*` 工具；会话里没有 MCP 时走无 MCP 分支。
- 安装、调用时序、触发边界与 Orca ADE 的接法见 `docs/USAGE.md`；两仓的联动与契约检查见 `docs/DESIGN.md` §十一。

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

## 7. 双模式安装

**普通 IDE（默认）**：唯一安装根是工作区 `.agents/skills/abap-atlas/`（`--user` 为 `~/.agents/skills/abap-atlas/`）。
不写各客户端专属的 skill 根，也不写 agent 文件或全局指令文件；`--target` 与 `--user` 互斥。

- 默认预演：不加 `--apply` 只打印计划，不落盘。
- 冲突策略：内容相同跳过；未改过的旧版升级；本地改过的保留并在输出里列出（`--force` 才先备份成 `<文件名>.<时间戳>.bak` 再覆盖）；外来同名文件默认不动。
- 旧版迁移：工作区 `.github/skills/`、`.claude/skills/`、用户级 `~/.copilot/skills/`、`~/.claude/skills/`、`~/.agents/skills/` 里的旧安装按旧 manifest 哈希清理（哈希一致才删，改过的保留并提示）；旧标记块与旧 agent 指针文件只在哈希一致时移除；兼容旧 manifest 的 `skillRoot` 与真实包体目录漂移的场景。
- `--json`：stdout 只有结构化 JSON（步骤、计划、结果），不输出凭据。

**Orca ADE**：`abap-atlas-skill install --orca --apply` 把同一份包体装到单个开发 bot `abap-atlas` 的 bot home 的 `skills/abap-atlas/`；传 `--bot <名称>` 只针对该单个 bot。

- **单开发 bot**：`abap-atlas` 按技能包处理 ABAP / CDS / RAP 后端全部阶段（FS / intake、技术设计、建改对象、报表、增强、接口、dynpro、文件读写、迁移、性能、排错、查数、单测、审查与交付）。
- **按需 worker**：大任务或并行任务由它用 Orca worker（`orca orchestration worker-start ...`）按需协助，没有常驻协作 bot；worker 交回的结论、证据与未验项由该 bot 复核后交付。
- **文件夹与群聊**：Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可）；`install --orca` 只写 bot home 文件 / MCP / 设置，不创建或修改文件夹、群聊或成员关系。
- bot 缺失时不写任何文件：打印单个 Create bot 指引与 `orca bot create --offer ...` 卡片命令，非零退出；不尝试无头创建 bot。
- 按 `orca bot list --json` 的 bot id 扫描 `%USERPROFILE%\.orca\bots\` 下的 `bot.json` 定位真实 bot home（兼容 `-2` 目录名），找不到再回退同名目录。
- 写 `SOUL.md`（模板 `orca/SOUL.md`）与 `MEMORY.md`（种子 `orca/MEMORY.md`）：`SOUL.md` 仅在不存在 / 为空 / 等于上次安装模板时写，用户改过的保留并提示；`MEMORY.md` 仅在不存在 / 为空 / 模板头时写种子。不写 `bot.json`、`AGENTS.md`、`CLAUDE.md`。
- 写 `.manifest.json`（记录 `botId` / `botName` / `botRole` / `mode` / `mcp` 与文件哈希）；MCP 检查 `orca bot tools --bot <name> --json` 的 `own`，已有 `abap-atlas` 跳过，否则 `orca bot tools add --source "<命令>" --name abap-atlas --bot <name> --json`。命令优先 `--mcp-command`，其次本机可发现的 `abap-atlas`（PATH / `ABAP_ATLAS_HOME` / 同级目录），最后 `npx -y abap-atlas --config <配置文件路径>`。
- `--sap-config` 默认候选 `~/.abap-atlas/config.jsonc`、`./abap-atlas.config.jsonc`，只检查存在性，不读取或打印内容；缺失给警告，`--require-sap-config` 时直接失败且零写入。
- MCP 添加失败时保留已写入的 skill / SOUL / MEMORY，最终非零退出，并打印手工命令与 Bot settings › Tools 打开 host MCP 的备选。
- 默认不改 bot 设置与 code-work；只有显式传 `--agent` 才调用 `orca bot set`。
- `--skills-only`：只写 skill 包体与 manifest，跳过 SOUL / MEMORY / MCP / 配置检查与 bot 设置；manifest 记 `skillsOnly: true` 并保留上次的 `soulHash` / `memoryHash` / `mcp` 记录；可与 `--bot <名称>` 配合，给 SOUL / MEMORY 由外部控制面维护的 bot（例如 release 角色 bot）装 skill。
- `--force-soul`：仅 `install --orca`，目标 bot 的 `SOUL.md` 即使判定为 preserved 也覆盖为 bot 模板（用于刷新单 bot SOUL），写前把旧 SOUL 备份成 `<文件名>.<时间戳>.bak` 并记入结果；`MEMORY.md` 仍保护不覆盖；预演显示将覆盖并给 warning；与 `--skills-only` 互斥。
- `uninstall --orca --apply` 只删 manifest 哈希一致的 skill 文件；manifest 记录 MCP 由安装器添加时才 `orca bot tools rm abap-atlas --bot <name> --json`；SOUL / MEMORY 与 bot 目录默认保留。
- `doctor --orca` 检查该 bot 的 manifest、完整性、卡片数、入口、bot skill、SOUL / MEMORY、MCP `own` 或 host 状态、配置文件存在性，缺失 bot 列入 `pending` 并给创建命令；不输出敏感内容。

完整参数、创建 bot 引导、迁移与 FAQ 见 `docs/USAGE.md`。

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
| `tools/check.mjs` | 引用与 `§` 节号无死链、工具 id 真的存在、无占位名、单入口与卡片命名；内容 / 结构 / 契约检查在本仓，格式与隐私检查由维护流水线负责 |
| `tools/lint.test.mjs` | ABAP 源码判据本身是对的 |
| `tools/cli.test.mjs` | 临时沙箱覆盖普通模式（`.agents` / `--user` / 预演 / 幂等 / 冲突 / `--force` 备份 / 旧版迁移 / 卸载）与 Orca 单开发 bot 模式（mock `orca`、默认目标 `abap-atlas`、不碰真实 `~/.orca` 与 `~/.agents`） |
| `tools/check-private.mjs` | 清空私有层后全绿 |

`cli.test.mjs` 把 `USERPROFILE` / `HOME` / `COPILOT_HOME` / `CLAUDE_CONFIG_DIR` 与 mock `orca` 全部指到临时沙箱，跑完就删。
Orca 用例覆盖：默认单开发 bot `abap-atlas` 安装、bot 缺失零写入失败、重复安装幂等、MCP 已存在跳过、MCP 添加失败降级、`doctor --orca`、`uninstall --orca` 只删自加项、`--bot <自定义名>` 单目标、`--skills-only` 只写 skill 包体、`--force-soul` 覆盖与备份，以及单 bot 兼容用例（按 id 定位 `-2` 目录、SOUL / MEMORY 规则、`--agent`、`--require-sap-config`）。

内容 / 结构 / 契约检查在本仓；格式（LF / BOM）与隐私检查由维护流水线负责（不在本仓阻断）。

## 11. 文档

| 文件 | 内容 |
|---|---|
| `docs/USAGE.md` | 双模式安装：普通 IDE + Orca ADE（单开发 bot）、创建 bot 引导、参数、迁移、卸载、FAQ |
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
