# 安装与使用

> 一句话：**包体是一个 skill 目录，唯一入口是包根的 `SKILL.md`；普通 IDE 装到 `.agents/skills/abap-atlas/`，Orca ADE 装到单个开发 bot `abap-atlas` 的 bot home 的 `skills/abap-atlas/` 并挂 MCP。**

## 全流程

```mermaid
flowchart TD
  A["Node.js 22 或更高版本"] --> B["装 abap-atlas MCP<br/>克隆仓库或 tarball → npm ci → npm run build"]
  B --> C["配置 abap-atlas.config.jsonc<br/>系统 id / 地址 / client / startSystems / mode: dev"]
  C --> D["注册 MCP server<br/>server 名用 abap-atlas"]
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

## 一、准备

- Node.js **≥ 22**（CLI 用 ESM）。
- 已装并配好 **`abap-atlas` MCP**（没有 MCP 时按 `knowledge/route/no-mcp.md` 走别的通道）。本包**不建立任何 SAP 连接**，只教代理怎么用那些 `adt_*` 工具。

```powershell
npm install -g abap-atlas-skill     # 或 npx abap-atlas-skill
```

## 二、普通 IDE 模式

普通 IDE 模式只有一个安装根，不存在客户端专属根与 agent 文件，也不写全局指令文件。

### 2.1 装进一个工作区

```powershell
cd <你的仓库>
abap-atlas-skill install                 # 预演：只说会写什么，不动文件
abap-atlas-skill install --apply         # 落盘：装到 .agents/skills/abap-atlas
abap-atlas-skill install --json          # 结构化输出（stdout 只有 JSON）
```

装完的形状：

```text
<仓库>/
  .agents/
    skills/abap-atlas/                ← 唯一安装根，包体全在里面
      SKILL.md                        唯一入口：路由到块地图与卡片
      cards/<名>/card.md              21 张任务卡
      knowledge/  contracts/  templates/  config/  tools/
      VERSION  .manifest.json         安装记录（本包写了哪些文件 + 哈希）
```

- **包根**是 `abap-atlas` 目录；`cards/…`、`knowledge/…`、`contracts/…`、`templates/…` 都相对它解析。
- **默认预演**：不加 `--apply` 不落盘。
- **冲突策略**：内容相同跳过；未改过的旧版升级；本地改过的保留并列出（`--force` 才先备份成 `<文件名>.<时间戳>.bak` 再覆盖）；外来同名文件默认不动。
- **`--json`**：结构化步骤、计划与结果；stdout 只有 JSON；不输出凭据。
- `--target 目录` 指定工作区（默认当前目录）；`--target` 与 `--user` 互斥。

### 2.2 用户级安装（跨仓库）

```powershell
abap-atlas-skill install --user          # 预演
abap-atlas-skill install --user --apply
abap-atlas-skill doctor --user
abap-atlas-skill uninstall --user --apply
```

用户级 skill 目录固定为 `~/.agents/skills/abap-atlas/`（Windows 即 `%USERPROFILE%\.agents\skills\abap-atlas\`）。不写 `instructions/`、不写 prompt、不写任何钩子。

### 2.3 验一遍

```powershell
node .agents/skills/abap-atlas/tools/check.mjs   # 内容 / 结构 / 死链与节号 / 工具 id / 占位名 / 单入口（格式与隐私由维护流水线负责）
abap-atlas-skill doctor                          # 装没装全、安装记录、包体被动过没有
node .agents/skills/abap-atlas/tools/config.mjs --print
```

`doctor` 的三种标记：

| 标记 | 含义 | 要不要管 |
|---|---|---|
| `✓` | 就位 | 不用 |
| `!` | 与你的环境有关 | 自己确认 |
| `✗` | 包体本身有问题 | 重跑 `install --apply` |

### 2.4 日常怎么用

装好后**不需要记命令**。代理读 `SKILL.md`，再按块地图找卡片：

| 你要做的事 | 代理会走 |
|---|---|
| ABAP 程序 / 类 / DDIC / 报表 / 增强 | `knowledge/blocks/abap.md` → `cards/abap-*/card.md` |
| CDS 视图 / 访问控制 / 注解 | `knowledge/blocks/cds.md` → `cards/cds-model/card.md` |
| RAP 后端（CDS 层 → 行为 → 服务） | `knowledge/blocks/rap.md` → `cards/rap-*/card.md` |
| 把 FS 的业务逻辑翻成 ABAP 开发逻辑 | `cards/fs-intake/card.md` |
| 先出技术方案（对象 / 接入 / 拆分 / 验收） | `cards/abap-tech-design/card.md` |

每张卡片是固定七节：触发 / 开工前三个事实 / 步骤 / 产物 / 完成判据 / 失败 / 只读这几册。命中一张卡后**按模式使用**：先按 `knowledge/route/modes.md` 判只读/设计还是变更/交付；只读/设计先自行核对 §2、§3 按需裁剪；变更/交付写清三行事实并按 §3 不跳步。涉及代码/对象时先按 `knowledge/intake/platform-gate.md` 判语言版本与 Clean Core 扩展层级；遇到症状先查 `knowledge/gotchas/index.md`。§7 分「必读」与「按需」：必读 ≤ 5 册，按需只在条件命中时读。未读红线 `contracts/00-nonnegotiables.md` 之前不发任何 `adt_*` 调用。

块地图的卡清单由卡片 `description` 生成（`node tools/build-routes.mjs`）；`cards/index.json` 是元数据生成物（`npm run index`），不是运行时路由入口。

### 2.5 卸载

```powershell
abap-atlas-skill uninstall            # 预演
abap-atlas-skill uninstall --apply
abap-atlas-skill uninstall --user --apply
```

只删**记录里哈希对得上**的文件。你改过的文件会列出来保留；旧标记块按标记摘掉，你自己的内容留着；本包建的空目录一并收掉。

## 三、Orca ADE 模式（单个开发 bot）

Orca ADE 模式把同一份包体装到单个开发 bot `abap-atlas` 的 bot home 的 `skills/abap-atlas/`，写 `SOUL.md` 与 `MEMORY.md`，并给该 bot 挂 `abap-atlas` MCP。默认目标就是 `abap-atlas`；传 `--bot <名称>` 只针对该单个 bot（缺失时按该名字给出创建指引）。

### 3.1 单开发 bot 与按需 worker

| bot | 角色 | 负责的卡片 / 范围 |
|---|---|---|
| `abap-atlas` | ABAP / CDS / RAP 后端开发 bot | 按 `SKILL.md` 与块地图处理 ABAP / CDS / RAP 后端全部阶段：FS / 需求解读（`fs-intake`）、技术设计（`abap-tech-design`）、建改对象、报表、增强、接口、表单输出、文件读写、dynpro、迁移、性能、静默排错、查数、ABAP Unit、审查与交付（`abap-deliver` 与 `knowledge/deliver/`） |

- 大任务或并行任务由该 bot 用 Orca worker（`orca orchestration worker-start ...`）按需协助；常驻的就这一个开发 bot，没有额外的协作 bot。
- 交给 worker 的任务写清系统 / 对象由谁给出、要读的卡片、验收口径与要回的产物；worker 交回的结论、证据与未验项由该 bot 复核后再对用户交付。
- `SOUL.md` 与 `MEMORY.md` 模板在仓库 `orca/SOUL.md` 与 `orca/MEMORY.md`，只写身份、范围、开工顺序与记忆规则；规则正文的唯一真源仍在技能包内（`SKILL.md`、卡片、知识册与契约）。
- **命名、文件夹与群聊**：默认开发 bot 名是 `abap-atlas`；Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可）。`install --orca` 只写 bot home 文件 / MCP / 设置，不创建或修改文件夹、群聊或成员关系。隐私规则（系统 id、客户名、请求号、本机绝对路径等）同样适用。

### 3.2 前置与创建 bot

1. 安装 Orca，确认 `orca` 在 PATH 中且 `orca bot list --json` 可读。
2. 目标 bot 必须已存在。当前 Orca CLI 不能在无头方式下创建 bot：**建 bot 需要 owner 在 Orca 里点一次 Create bot**（接受卡片或手动建）。其他步骤由安装器自动完成。
3. **bot 缺失**：`install --orca` 不写任何文件并非零退出，打印单个 Create bot 的 Orca UI 创建指引与卡片命令。
4. owner 在 `Orca UI → Bots → New bot` 手动创建（Name / Agent = dsh / 用途），或在任意已有 bot 的聊天里粘贴卡片命令，点 Create bot；卡片命令形状：

```text
orca bot create --offer --name "<bot 名称>" --purpose "<用途>" --agent dsh --worktree "path:<你的 ABAP 项目父目录>" --json
```

默认开发 bot 的卡片命令示例：

```text
orca bot create --offer --name "abap-atlas" --purpose "ABAP / CDS / RAP 后端开发 bot：按 abap-atlas 技能包做 ABAP 工作，经 abap-atlas MCP 访问 SAP" --agent dsh --worktree "path:<你的 ABAP 项目父目录>" --json
```

`path:<你的 ABAP 项目父目录>` 换成你本机的 ABAP 项目父目录占位，安装器不替你猜工作区。
5. bot 创建完成后重跑安装命令。也可以由已有 bot 在聊天里向 owner 发 `orca bot create --offer` 卡片，点 Create bot；安装器自身不无头创建 bot。
6. owner 在 Orca UI 把 bot 放进 Bots 文件夹并管理群聊；文件夹、群聊与成员关系是 owner-only 操作，本地 CLI/RPC 不能以 bot 身份创建或修改；`install --orca` 与 `uninstall --orca` 都不碰它们，重跑安装保持原样。

### 3.3 安装命令与参数

```powershell
abap-atlas-skill install --orca                      # 预演默认目标：单个开发 bot abap-atlas
abap-atlas-skill install --orca --apply              # 落盘：单个开发 bot abap-atlas
abap-atlas-skill install --orca --apply --json       # 结构化输出（bots 数组只 1 项）
abap-atlas-skill install --orca --bot <名称> --apply # 只针对指定的单个 bot
abap-atlas-skill install --orca --skills-only --bot <名称> --apply --json  # 只装 skill 包体与 manifest
abap-atlas-skill install --orca --force-soul --apply --json                # 覆盖 Orca 初始/保留的 SOUL（先备份，刷新单 bot SOUL）
abap-atlas-skill install --orca --sap-config ~/.abap-atlas/config.jsonc --apply
abap-atlas-skill install --orca --mcp-command "npx -y abap-atlas --config ~/.abap-atlas/config.jsonc" --apply
abap-atlas-skill install --orca --agent dsh --apply  # 显式传入时才改该 bot 的默认 agent
```

| 参数 | 说明 |
|---|---|
| `--orca` | 启用 Orca ADE 模式；与 `--target` / `--user` 互斥 |
| `--bot <名称>` | 只针对该单个 bot；默认目标 = 单个开发 bot `abap-atlas` |
| `--skills-only` | 只写 skill 包体与 manifest，跳过 SOUL / MEMORY / MCP / 配置检查与 bot 设置；可与 `--bot <名称>` 配合，与 `--agent` / `--sap-config` / `--mcp-command` / `--require-sap-config` 互斥 |
| `--force-soul` | 仅 `install --orca`：目标 bot 的 `SOUL.md` 即使判定为保留（preserved）也覆盖为 bot 模板（用于刷新单 bot SOUL）；写前先备份旧 SOUL 为 `<文件名>.<时间戳>.bak` 并记入结果；`MEMORY.md` 仍保护不覆盖；预演显示将覆盖并给 warning；与 `--skills-only` 互斥 |
| `--agent <id>` | 显式传入时才改目标 bot 默认 agent（调用 `orca bot set`）；默认不改 bot 设置与 code-work |
| `--sap-config <路径>` | SAP 配置文件路径，只检查存在性，不读取或打印内容 |
| `--mcp-command "<命令>"` | 直接指定 MCP 启动命令，优先级最高 |
| `--require-sap-config` | 配置文件缺失时直接失败且零写入（默认只给警告，可继续） |
| `--apply` | 落盘；默认预演 |
| `--force` | 覆盖 skill 冲突 / 外来同名文件前先备份 |
| `--json` | stdout 只有 JSON；`bots` 数组只 1 项，含 `name` / `role` / `status` / `actions` 等；不输出凭据 |

安装流程（单个目标 bot；`--bot <名称>` 时按该名字）：

1. **预检**：Node 版本、`orca` CLI 可用、`orca bot list --json` 可读。
2. **查找 bot**：按名字匹配 `orca bot list --json`。缺失 → 打印单个 Create bot 指引与卡片命令，写 0 个文件并非零退出。
3. **定位 bot home**：按 bot id 扫描 `%USERPROFILE%\.orca\bots\` 下各目录的 `bot.json`（兼容 `-2` 目录名）；找不到再回退同名目录；bot home 无法确定时报错且不写。
4. **写包体**：落到 `<bot home>/skills/abap-atlas/`，用同一套 manifest / 哈希 / 冲突逻辑；manifest 记录 `mode: "orca"`、`botId`、`botName`、`botRole`、`botHome` 与 `mcp` 信息；不动 `<bot home>/skills/` 下其它 skill。
5. **SOUL / MEMORY**：用仓库 `orca/SOUL.md` 与 `orca/MEMORY.md`。`SOUL.md` 仅在不存在、为空或等于上次安装模板哈希时写，用户改过的保留并提示；`MEMORY.md` 仅在不存在、为空或只剩模板头时写种子。不写 `bot.json`、`AGENTS.md`、`CLAUDE.md`。
6. **挂 MCP**：先查 `orca bot tools --bot <名称> --json` 的 `own`；已有 `abap-atlas` 跳过，否则执行 `orca bot tools add --source "<命令>" --name abap-atlas --bot <名称> --json`，manifest 记录是否由本安装器添加。命令生成：`--mcp-command` 优先；否则本机可发现的 `abap-atlas`（PATH，或 `ABAP_ATLAS_HOME` / 同级 `abap-atlas` 目录），最后 `npx -y abap-atlas --config <sap-config>`。
7. **MCP 添加失败**：已写入的 skill / SOUL / MEMORY 保留，记录失败，最终非零退出，打印手工命令与备选（Orca → Bot settings › Tools → 打开 host MCP 让 bot 继承宿主 MCP）。
8. **bot 设置**：默认不调用 `orca bot set`、不改 code-work；只有显式传入 `--agent` 才调用。
9. **manifest**：`<bot home>/skills/abap-atlas/.manifest.json` 记录 `mode: "orca"`、`botId`、`botName`、`botRole`、`botHome`、`mcp`（含 `addedByInstaller`、命令、配置路径）、SOUL / MEMORY 模板哈希与 skill 文件哈希。

`--skills-only` 只执行包体写入与 manifest，跳过步骤 5–8（SOUL / MEMORY、MCP、配置检查与 bot 设置），不读也不调 `orca bot tools`。manifest 记 `skillsOnly: true`，并保留上次安装的 `soulHash` / `memoryHash` / `mcp` 记录（没有就记 `mcp.status: "skipped"`）。适用于 SOUL / MEMORY 由外部控制面维护的 bot：例如 `abap-atlas-skill install --orca --skills-only --bot custom-bot --apply --json` 只给该 bot 写 `skills/abap-atlas/` 与 manifest，不会碰它的 `SOUL.md` / `MEMORY.md` / MCP 设置。

`--force-soul` 只影响 `SOUL.md`：Orca 从 offer purpose 生成的初始 `SOUL.md` 不是上次安装模板，默认按 preserved 保留；加 `--force-soul` 后覆盖为 `orca/SOUL.md` 模板，用于刷新单 bot SOUL。覆盖前把旧 `SOUL.md` 备份成 `<bot home>/SOUL.md.<时间戳>.bak` 并记进 `soul.backup` 与 `backups`；`MEMORY.md` 仍按原规则保护、不覆盖；预演（不加 `--apply`）显示将覆盖并给 warning，不落盘也不备份。`--force-soul` 与 `--skills-only` 互斥。

### 3.4 配置文件

- 默认候选：`~/.abap-atlas/config.jsonc`、`./abap-atlas.config.jsonc`；找到第一个存在的。
- `--sap-config <路径>` 显式指定时只用该路径。
- 安装器**只调用存在性检查**，绝不读取、解析或打印配置内容与凭据。
- 缺失时给警告并可继续；加 `--require-sap-config` 时缺失直接失败（不写任何文件）。

### 3.5 安装后的形状

```text
%USERPROFILE%\.orca\bots\abap-atlas-2\        ← 默认开发 bot（按 bot id 匹配到的真实 bot home，目录名带 -2 后缀）
  SOUL.md                                     orca/SOUL.md 模板；用户改过的保留
  MEMORY.md                                   orca/MEMORY.md 种子；用户改过的 / 已有事实的保留
  skills/abap-atlas/                          包体，与普通模式同一套文件
    SKILL.md  cards/<名>/card.md  knowledge/  contracts/  templates/  config/  tools/  VERSION
    .manifest.json                            mode=orca、botRole=main 的安装记录
```

单个开发 bot 的包体与普通模式同一套文件；升级时重跑 `install --orca --apply`，按该 bot 的 manifest 判断哈希与冲突。

用 `--skills-only` 安装的 bot，manifest 额外带 `skillsOnly: true`，且只写 skill 包体；它自己的 `SOUL.md` / `MEMORY.md` 与 MCP 由外部控制面维护。

用 `--force-soul` 覆盖过 SOUL 的 bot，旧文件留在 bot home 的 `SOUL.md.<时间戳>.bak`；确认模板无误后再自行清理备份文件。

以上是安装器写入的内容；Orca Bots 文件夹与顶层 Bot 群聊不在安装器的读写范围内，由 owner 在 Orca UI 管理（单 bot 归属即可）。

### 3.6 自检

```powershell
abap-atlas-skill doctor --orca
abap-atlas-skill doctor --orca --json
abap-atlas-skill doctor --orca --bot <名称> --json
```

检查该 bot：manifest 与版本、文件完整性（缺失 / 被改）、卡片数、`SKILL.md` 入口、bot home、`skills/abap-atlas`、SOUL / MEMORY、MCP `own` 或 host 状态、配置文件存在性。对 `skillsOnly: true` 的 bot，SOUL / MEMORY / MCP / 配置文件检查清楚标成「skills-only 安装：跳过检查」。缺失 bot 列在 `pending` 中并附创建命令，整体非零退出。只输出路径与状态，不输出敏感内容。

### 3.7 卸载

```powershell
abap-atlas-skill uninstall --orca            # 预演默认目标：单个开发 bot abap-atlas
abap-atlas-skill uninstall --orca --apply
abap-atlas-skill uninstall --orca --bot <名称> --apply --json
```

- 按 manifest 哈希删除 `<bot home>/skills/abap-atlas/` 下文件；改过的保留并列出；不删 bot 目录与其它 skill。
- 仅当 manifest 记录 `mcp.addedByInstaller: true` 时才执行 `orca bot tools rm abap-atlas --bot <名称> --json`；不是安装器添加的 MCP 保留不动。
- `SOUL.md` / `MEMORY.md` 默认保留。
- 若 `tools rm` 失败，skill 文件已删但安装记录保留，便于重跑；整体非零退出。手工清理命令：

```powershell
orca bot tools rm abap-atlas --bot <名称> --json
```


## 四、旧版迁移

普通模式安装前会清理旧安装（只对**哈希一致**的文件动手）：

| 旧位置 | 处理 |
|---|---|
| 工作区 `.github/skills/abap-atlas`、`.claude/skills/abap-atlas` | 按旧 manifest 清理包体与旧清单 |
| 用户级 `~/.copilot/skills/abap-atlas`、`~/.claude/skills/abap-atlas`、`~/.agents/skills/abap-atlas` | 按旧 manifest 清理包体与旧清单；新的 `.agents` 安装原地升级 |
| 旧摊开式 `.abap-atlas-skill/manifest.json`（`.github/` 或 `~/.copilot/` 下） | 按旧清单删哈希一致的文件 |
| 旧 agent 指针文件（如 `.github/agents/abap-atlas.agent.md`、VS Code prompts）与全局入口文件 | 只在 manifest 哈希一致时删除/摘块 |
| 旧标记块（`<!-- abap-atlas-skill:begin -->` … `end`） | 仅当块内容与旧版模板哈希一致时摘除；用户改过的保留并提示 |

- 兼容旧 manifest 的 `skillRoot` 与实际包体目录漂移（例如 `skillRoot` 记在 `.copilot` 而包体在 `.agents`）：找不到时按同层旧根再查一遍。
- 旧 manifest 记录里多出来的过期文件（例如卡片改名前的旧卡片路径）在升级时按哈希清理；改过的保留。
- 旧版迁移只清理与摘除旧位置，不创建新的客户端根、指针或符号链接。
- 改过的旧文件保留并提示，不会被静默删除。

## 五、常见问题

**普通 IDE 里模型没命中本包** —— 跑 `abap-atlas-skill list` / `doctor` 看 `.agents/skills/abap-atlas/` 是否就位、安装记录与文件是否完整；重载窗口或新开会话。

**Orca bot 不按技能包走** —— 先 `doctor --orca`（或 `doctor --orca --bot <名称>`）看该 bot 的 `skills/abap-atlas/SKILL.md` 与 `SOUL.md` 是否在；bot 先读自己的 `SOUL.md`，再由它指到 `skills/abap-atlas/SKILL.md`。

**`install --orca` 说找不到 bot** —— 当前 Orca CLI 不能在无头方式下建 bot。按输出里的指引在 Orca UI 或卡片命令创建该 bot，owner 点 Create bot 后重跑 `install --orca --apply`。bot 缺失时安装器写 0 个文件。

**`install --orca` 报 MCP 添加失败** —— 该 bot 的 skill、SOUL、MEMORY 已保留；按输出里的手工 `orca bot tools add --source ...` 命令重试，或在 Orca → Bot settings › Tools 打开 host MCP 让 bot 继承宿主 MCP；修复后重跑 `install --orca --apply`。

**只想装或卸一个 bot** —— 传 `--bot <名称>`（默认 `--bot abap-atlas`，或你的单 bot 名），只针对该 bot，不动其它 bot 的 skill 与模板。

**给外部控制面维护的 bot 只装 skill 包体** —— 传 `--skills-only` 与 `--bot <名称>`，例如 `install --orca --skills-only --bot custom-bot --apply --json`。它只写该 bot 的 `skills/abap-atlas/` 与 manifest，不碰外部控制面维护的 `SOUL.md` / `MEMORY.md` / MCP 设置；`doctor --orca --bot <名称>` 会标明 skills-only 跳过的检查项。

**Orca 生成的初始 SOUL 没被 bot 模板覆盖** —— 初始 SOUL 不是上次安装模板，默认按 preserved 保留。确认要换成 `orca/SOUL.md` 模板时加 `--force-soul`（仅 `install --orca`，用于刷新单 bot SOUL）：旧 SOUL 先备份为 `SOUL.md.<时间戳>.bak` 并记入结果，`MEMORY.md` 仍保护不覆盖；预演会显示将覆盖并给 warning。`--force-soul` 与 `--skills-only` 互斥。

**大任务 / 并行任务怎么用 worker** —— `abap-atlas` 按需用 `orca orchestration worker-start ...` 起临时 worker 协助；任务写清系统 / 对象由谁给出、要读的卡片、验收口径与要回的产物，worker 交回的结论、证据与未验项由 `abap-atlas` 复核后交付。常驻的就一个开发 bot，没有额外协作 bot。

**Orca 的 Bots 文件夹 / 顶层 Bot 群聊归谁管** —— 两者都是 owner 在 Orca UI 管理的组织方式；本地 CLI/RPC 不能以 bot 身份创建或修改文件夹 / 群聊 / 成员，`install --orca` 与 `uninstall --orca` 只写 / 清理 bot home 文件，不创建、不修改、不删除它们，重跑安装保持原样。单 bot 归属即可。

**`SOUL.md` / `MEMORY.md` 没被覆盖** —— 按设计：用户改过的 SOUL 与已有事实的 MEMORY 不会被覆盖。要重写模板，手工清空或删除对应文件后重跑 `install --orca --apply`。

**`--sap-config` 路径不存在** —— 安装继续并给警告；加 `--require-sap-config` 可让缺失直接失败。安装器只检查存在性，不读取内容与凭据。

**`doctor` 报「包体被改过」** —— 有人直接编辑了 `skills/abap-atlas/` 下的文件。要么还原，要么重跑 `install --force --apply`（先备份再覆盖）。

**想改命名规则** —— 别动 `skills/abap-atlas/config/defaults.json`（升级会被覆盖）。写私有层：`docs/PRIVATE-CONFIG.md`。

**`check.mjs` 报死链** —— 说明你删了册子但别处还引用它。报错行会给出文件与行号。
