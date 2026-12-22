# 安装与使用

> 一句话：**包体是一个 skill 目录，入口是 skill 的 description 与 agent 两个；MCP 自己配，本包不含连接。**

## 全流程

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

## 一、准备

- Node.js **≥ 22**（CLI 用 ESM）。
- 已装并配好 **`abap-atlas` MCP**。本包**不建立任何 SAP 连接**，只教代理怎么用那些 `adt_*` 工具。

```powershell
npm install -g abap-atlas-skill     # 或 npx abap-atlas-skill
```

## 二、装进一个工作区

```powershell
cd <你的仓库>
abap-atlas-skill install                 # 预演：只说会写什么，不动文件
abap-atlas-skill install --apply         # 落盘：装到 .agents/skills/abap-atlas
abap-atlas-skill install --for copilot,agents --apply       # 再加 VS Code 的 agent 与 .github/skills 指针
abap-atlas-skill install --for claude --apply              # 包体直接装到 Claude Code 的 skill 根
abap-atlas-skill install --for copilot,claude,agents --apply   # 三家都看到
abap-atlas-skill install --client claude,agents-md --apply   # 另加全局指令文件（默认不写）
```

装完的形状：

```text
<仓库>/
  .agents/
    skills/abap-atlas/                ← 唯一的 skill 目录，包体全在里面（默认根）
      SKILL.md                        入口：路由到块地图与卡片
      cards/<名>/SKILL.md             21 张任务卡
      knowledge/  contracts/  templates/  config/  tools/
      VERSION  .manifest.json         安装记录（本包写了哪些文件 + 哈希）
```

`--for` 里含 `copilot` 时另写 `<仓库>/.github/agents/abap-atlas.agent.md`（角色入口：选中它进入本包）；若 `copilot` 不是第一家，`.github/skills/abap-atlas/SKILL.md` 只放一个指向主包体的指针。

- **只有一个 skill 目录**：卡片、知识册、红线、模板、工具全在 `skills/abap-atlas/` 里面按名字细分，不会把七个目录铺到 `.agents/` 下。
- **入口只走 skill 与 agent**：不动 `copilot-instructions.md`、`CLAUDE.md`、`AGENTS.md`、`.cursor/rules`、`.windsurf/rules`、`CONVENTIONS.md` —— 那些文件一装就全局生效。要它们加 `--client`（`copilot` / `claude` / `cursor` / `agents-md` / `gemini-md` / `windsurf` / `aider` / `all`）。
- 标记块模式（`CLAUDE.md` / `AGENTS.md` / `GEMINI.md` / `CONVENTIONS.md`）**只追加一段**，你原来的内容一字不动；卸载时按标记摘掉。
- 外来同名文件**默认不动**，会列出来告诉你是哪个；`--force` 才覆盖，且先备份成 `<文件名>.<时间戳>.bak`。

## 三、多条 AI 客户端（`--for`）

skill 的格式是通用的（`<根>/<名字>/SKILL.md` + description），同一份包能直接被多家客户端读到。`--for` 选**哪些根**（可多写，默认 `agents`）：

| `--for` | 工作区根 | 用户级根 |
|---|---|---|
| `agents`（默认） | `.agents/skills/` | `~/.agents/skills/` |
| `copilot` | `.github/skills/` | `~/.copilot/skills/` |
| `claude` | `.claude/skills/` | `~/.claude/skills/`（或 `CLAUDE_CONFIG_DIR`） |

- **第一个放全量包体，其余各家只放一个指向它的 `SKILL.md`**（几百字节，description 一字不差）—— 四份拷贝会四份走神。
- 包体只有一个，安装记录（`.manifest.json`）跟着包体走；`doctor` 会逐家报「包体 / 指针 / 未装」。
- agent 只在 `--for` 里含 `copilot` 时一起装；其他客户端靠 skill 自己（`SKILL.md` 的 description 参与自动路由）。
- 卸载时三家根一起收：指针、包体、本包建的空目录，一个不留。

各客户端怎么调用、MCP 配在哪：

| 客户端 | skill 怎么装 | 入口 | MCP 配置 |
|---|---|---|---|
| 通用 `.agents` 约定 | 默认 `install --apply` / `--user` → `.agents/skills/abap-atlas/` | 模型按 `SKILL.md` 的 description 自动命中，或手动调用该 skill | 客户端自己的 MCP 配置，server 名保持 `abap-atlas` |
| VS Code Copilot | 同上（`.agents/skills/` 也能读到）；要 agent 加 `--for copilot,agents` | agent `abap-atlas` 或 `/abap-atlas` | `.vscode/mcp.json` 或用户级 MCP 配置，server 名 `abap-atlas` |
| Claude Code | `--for claude` → `.claude/skills/abap-atlas/` | 手动调用该 skill | `claude mcp add abap-atlas ...` 或项目 MCP 配置 |
| 多家共用 | `--for copilot,claude,agents` | 只有 Copilot 生成 agent，其余放指针 | 同上 |

## 四、用户级安装（跨仓库）

```powershell
abap-atlas-skill install --user          # 预演
abap-atlas-skill install --user --apply
abap-atlas-skill doctor --user
abap-atlas-skill uninstall --user --apply
```

`--user` 装用户级的 skill 根（默认 `agents`）：

- skill 目录：`~/.agents/skills/abap-atlas/`（Windows 即 `%USERPROFILE%\.agents\skills\abap-atlas\`）；`--for claude` 是 `~/.claude/skills/abap-atlas/`，`--for copilot` 是 `~/.copilot/skills/abap-atlas/`（或 `COPILOT_HOME` 下的同一个相对路径）
- agent：只有 `--for` 里含 `copilot` 才装，落到 VS Code 的 user prompts 目录（Windows 为 `%APPDATA%\Code\User\prompts\abap-atlas.agent.md`）；找不到该目录时才落到 `~/.copilot/agents/`

不写 `instructions/`、不写 prompt。旧的摊开式安装（七个目录 + `instructions/abap-atlas.instructions.md` + `abap-atlas.prompt.md`）在升级时按旧清单清掉：哈希对得上才删，你改过的留着并列出。
不写任何钩子。外来同名文件默认不动；`--force` 先备份成 `<文件名>.<时间戳>.bak`。本包 agent 叫 `abap-atlas`。

## 五、验一遍

```powershell
node .agents/skills/abap-atlas/tools/check.mjs   # 结构 / 死链 / 工具 id / 占位名 / 隐私
abap-atlas-skill doctor                          # 装没装全、安装记录、入口与包体被动过没有
node .agents/skills/abap-atlas/tools/config.mjs --print
```

`doctor` 的三种标记：

| 标记 | 含义 | 要不要管 |
|---|---|---|
| `✓` | 就位 | 不用 |
| `!` | 与你的环境有关（例如没在本项目里找到 MCP 配置） | 自己确认 |
| `✗` | 包体本身有问题 | 重跑 `install --apply` |

## 六、日常怎么用

装好后**不需要记命令**。代理读 agent 与 `SKILL.md`，再按块地图找卡片：

| 你要做的事 | 代理会走 |
|---|---|
| ABAP 程序 / 类 / DDIC / 报表 / 增强 | `knowledge/blocks/abap.md` → `cards/abap-*/SKILL.md` |
| CDS 视图 / 访问控制 / 注解 | `knowledge/blocks/cds.md` → `cards/cds-model/SKILL.md` |
| RAP 后端（CDS 层 → 行为 → 服务） | `knowledge/blocks/rap.md` → `cards/rap-*/SKILL.md` |
| 把 FS 的业务逻辑翻成 ABAP 开发逻辑 | `cards/fs-intake/SKILL.md` |
| 先出技术方案（对象 / 接入 / 拆分 / 验收） | `cards/abap-tech-design/SKILL.md` |

每张卡片是固定七节：触发 / 开工前三个事实 / 步骤 / 产物 / 完成判据 / 失败 / 只读这几册。命中一张卡后**按模式使用**：先按 `knowledge/route/modes.md` 判只读/设计还是变更/交付；只读/设计先自行核对 §2、§3 按需裁剪；变更/交付写清三行事实并按 §3 不跳步。涉及代码/对象时先按 `knowledge/intake/platform-gate.md` 判语言版本与 Clean Core 扩展层级；遇到症状先查 `knowledge/gotchas/index.md`。§7 分「必读」与「按需」：必读 ≤ 5 册，按需只在条件命中时读。

块地图的卡清单由卡片 `description` 生成（`node tools/build-routes.mjs`）；`cards/index.json` 是元数据生成物（`npm run index`），不是运行时路由入口。

### 一次对话里怎么配合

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

### 命中与路由流程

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

## 七、卸载

```powershell
abap-atlas-skill uninstall            # 预演
abap-atlas-skill uninstall --apply
```

只删**记录里哈希对得上**的文件。你改过的文件会列出来保留；标记块按标记摘掉，你自己的内容留着。

## 八、各客户端能得到什么

默认入口是 **skill 的 description**（模型自动命中）；`--for` 含 `copilot` 时另写 **agent**（工作区 `.github/agents/abap-atlas.agent.md`，用户级 VS Code 的 `User/prompts/abap-atlas.agent.md`）。
选中 agent 之后，它按包里的块地图与卡片走。要额外的全局入口就加 `--client`：

| `--client` | 入口 |
|---|---|
| `copilot` | `.github/copilot-instructions.md` |
| `claude` | `CLAUDE.md`（标记块） |
| `cursor` | `.cursor/rules/abap-atlas.mdc` |
| `agents-md` | `AGENTS.md`（标记块） |
| `gemini-md` | `GEMINI.md`（标记块） |

**本包不带平台钩子**：机器拦截由 abap-atlas MCP 的工具校验与包内脚本（lint / naming）负责。没有 MCP 时只少 MCP 这一层，七条红线、命名流程、任务卡全都在，靠模型自己遵守。

## 九、常见问题

**装完代理没反应** —— 先 `list` / `doctor` 看装到了哪个根（skill 目录的绝对路径都在输出里）；VS Code 里再确认 agent 在不在（`--for` 含 `copilot` 才会生成）。

**`doctor` 报「包体被改过」** —— 有人直接编辑了 `skills/abap-atlas/` 下的文件。要么还原，要么在你自己的分支上重跑 `install --force --apply` 并提交。

**想改命名规则** —— 别动 `skills/abap-atlas/config/defaults.json`（升级会被覆盖）。写私有层：`docs/PRIVATE-CONFIG.md`。

**`check.mjs` 报死链** —— 说明你删了册子但别处还引用它。报错行会给出文件与行号。
