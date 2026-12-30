# 设计说明：为什么是这个形状

> 一句话：**MCP 管远端事实，包管判断与流程；两者不互相依赖，配起来刚好。**

## 一、和 abap-atlas MCP 的边界

| 谁 | 负责 | 例子 |
|---|---|---|
| **MCP**（`adt_*` 工具） | 远端事实与策略 | 读源码、建对象、激活、传请求、锁、包与对象名白名单、dev/qas/prd 模式、目的地与传输请求白名单、SQL 只读、回读校验 |
| **本包**（skill） | 判断、流程、验收 | 该不该建、叫什么名、按什么顺序做、什么算做完、什么必须先问 |

**判据**：一个问题如果 MCP 已经能答或能拒，本包**不重复讲**。

所以本包里没有这些：

- 锁机制、死锁排查、SM12 —— MCP 的锁与会话已经管了；
- `Z*` / `Y*` 能不能写 —— 由 MCP 的 `writePackages` 策略控制，包不重复判；
- 各系统地址、客户机号、账号 —— 用 `adt_system_list` / `adt_system_facts` 现查，包不存；
- 工具的调用形状、返回字段、错误码、重试策略 —— 工具自己的说明与回包就是答案，包写了只会写旧（`check.mjs` 的「写法」一节会拦下来；已实测 / 已钉住的判据键例外见 `contracts/20-writing.md` §2）。

**联动**：两仓只通过 MCP 的自描述面（`tools/list` · `adt_help` · `adt_catalog_search`）与一份生成的关系图契约相连。关系图由 `config/mcp-contract.json` 经 `tools/sync-contract.mjs` 同步进两仓 README；工具/动作/参数的核对只在**有上游时**发生：本地两仓并排时 `tools/check.mjs` 自动核对，`abap-atlas` 发版后由 `contract.yml` 按发布版本触发同一条检查（`--require-upstream`）。`ci.yml` 不克隆上游 main，所以上游改名、换代、临时坏掉都不会拖红本仓的日常提交。**MCP 已机判或已在文档里写清的规则，本包不复述**：发现重复就删，只留判断、顺序、验收与 ABAP 知识。

反过来，本包必须有的：**七条红线**（MCP 不知道你在写什么）、**命名流程**（要不要问用户）、**验收判据**（什么叫完成）、**每类任务的执行顺序**。

## 二、三层结构

```text
SKILL.md                    唯一入口（普通 IDE 按 description 命中；Orca 开发 bot 由 SOUL.md 指过来）
  ↓ 先判模式与平台门禁
knowledge/route/modes.md · knowledge/intake/platform-gate.md
  ↓ 按需求选一个块
knowledge/blocks/ 三张地图：abap / cds / rap —— 卡清单由卡片 description 生成，只做路由
  ↓ 命中一张卡
cards/            21 张任务卡，固定七节（模式不同，用法不同）
  ↓ 只读这几册（症状先查 knowledge/gotchas/index.md）
knowledge/        55 册知识：core gotcha / reference / 案例库，按开发阶段分目录
```

**为什么要有块地图这一层**：21 张卡全塞进上下文会挤掉真正要读的东西。入口只说「你是哪一类」，块地图给「这一步读哪张卡」，卡片末尾才列「只读这几册」。**每一层只暴露下一层的入口，不预加载下一层的内容。**

块地图的卡清单由 `tools/build-routes.mjs` 从卡片 `frontmatter.description` 生成，运行时路由依据就是卡片自己写的触发描述；`cards/index.json` 是生成物，不参与运行时路由。入口表里另有两行直连卡（`fs-intake` / `abap-tech-design`）：只读 FS 或只出方案时不必先过块地图 —— 这是有意的快路，块地图仍是它们的归属。

**执行模式**（`knowledge/route/modes.md`）：只读 / 设计用高自由度（目标 + 约束 + 完成判据，不强制写三行事实）；变更 / 交付用低自由度（读 → 改 → 检查 → 激活 → 回读，按序不跳步）。一条任务跨两种模式时先切换模式，不拿轻流程做写入。

**平台门禁**（`knowledge/intake/platform-gate.md`）：写代码前先判系统/版本、ABAP 语言版本（Standard / ABAP for Cloud Development / ABAP for Key Users）、Clean Core 扩展层级与 released API；ABAP Cloud 下先改路线再选卡。

**触发入口**：`SKILL.md` 的 description 参与自动路由，模型按描述命中本包；Orca ADE 只保留单个开发 bot `abap-atlas`，模板在 `orca/SOUL.md` 与 `orca/MEMORY.md`，由 `SOUL.md` 指到 bot home 的 `skills/abap-atlas/SKILL.md`。大任务 / 并行任务用 Orca worker（`orca orchestration worker-start ...`）按需协助，没有常驻协作 bot；Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可），`install --orca` 只写 bot home 文件 / MCP / 设置，不创建或修改文件夹、群聊或成员关系。这个 bot 按 `SKILL.md` 与块地图处理 ABAP / CDS / RAP 后端全部阶段：FS / intake、技术设计、建改对象、报表、增强、接口、dynpro、文件读写、迁移、性能、排错、查数、单测、审查与交付。全包只有这一个入口，frontmatter 只留 `name` / `description`；不再有客户端专属入口块或 agent 文件。安装器支持双模式：普通 IDE 默认 `.agents/skills/abap-atlas/`；Orca 模式默认装到单个开发 bot `abap-atlas` 的 bot home 的 `skills/abap-atlas/` 并挂 MCP，`--bot <名称>` 只针对该单个 bot，`--skills-only` 只写 skill 包体与 manifest（跳过 SOUL / MEMORY / MCP，供外部控制面维护 SOUL / MEMORY 的 bot 使用），`--force-soul` 覆盖被判 preserved 的 SOUL（先备份旧文件，MEMORY 仍保护）。

## 三、卡片为什么是固定七节

| 节 | 解决什么 |
|---|---|
| 1 触发 | 什么时候该用这张卡（也是路由匹配的依据） |
| 2 开工前三个事实 | 只读/设计先自行核对，缺关键项再问；变更/交付先写出来，写不出就停 |
| 3 步骤 | 变更/交付按序，一步一个动作；只读/设计可按需裁剪 |
| 4 产物 | 做完交付什么 |
| 5 完成判据 | 什么叫「做完」——可核，不靠感觉 |
| 6 失败 | 走不通时怎么办（停 / 问 / 换路）—— **只写开发层**：代码、对象、数据。工具层的报错（参数名、必填项、响应字段、错误码）归 MCP 自己的回答：一句话说拒了什么、一句说下一步怎么做，本包不复述 |
| 7 只读这几册 | 只给必要的知识册，控制上下文预算；必读 ≤ 5 册，其余放「按需」 |

七节是**给模型读的接口**，不是给人读的文档：每节都要能在「读一遍就照做」的精度上成立。写不出来说明这张卡还没想清楚。

写法规矩（只写规范 / 禁止、一个事实只有一处、不复述历史、不写工具层报错）在 `contracts/20-writing.md`，由 `check.mjs` 的「写法」一节与卡片形状检查兜底。

## 四、知识册按开发阶段分目录

| 目录 | 放什么 | 什么时候读 |
|---|---|---|
| `route/` | 路由、执行模式、台账、无 MCP 时怎么办 | 一开始 |
| `intake/` | FS 解读、需求边界、平台门禁、设计、流程 | 动手前 |
| `build/` | 写法规格（语法、坑、判据） | 写的时候 |
| `verify/` | 静默失败四条、证据分级、取证顺序、质量门、测试 | 验的时候 |
| `deliver/` | 交付、验收、习惯 | 收尾 |
| `domain/` | 跨阶段的领域口径 | 需要时 |
| `gotchas/` | 症状索引（只指向册子/卡片，不另抄事实） | 遇到症状先查 |
| `cases/` | 实施案例库 | 需要对照案例时 |

知识分两层：**core gotchas**（随卡片失败表/少量必读册加载）+ **reference**（长册按症状索引、grep 或章节读）。每条事实只在唯一位置；gotchas 索引只放症状与去向，不复述规则。

按**阶段**分而不是按**技术**分，是因为模型的问题永远是「现在这一步该看什么」，不是「ABAP 有哪些知识点」。按技术主题切（`sql/` `alv/` `itab/` `dynpro/`）的后果很具体：做一张报表要横跨五个父目录才能凑齐该读的册子，而**目录名不表达「什么时候读」**。

## 五、命名只有一处事实

`config/defaults.json` 是**唯一**的规则来源：29 个 ADT 类型的正则 + 一对一模板 + 长度上限 + 模块码 + 非 ADT 对象（19 类）+ 代码内命名（`FORM` / dynpro）。

- `contracts/10-naming.md` 只写**流程**（提议 → 查重 → 用户确认 → 才建），**不复述正则**。
- 知识册提到命名时**只给链接**，不抄数字。
- 为什么：规则抄两份，改一处必漏一处。`check.mjs` 会核对册里有没有出现「第二份规则」。

三层覆盖：兜底（包内）→ 项目（包外 `project.json`）→ 会话（本轮）。项目层**只能覆盖已有键，不能新增类型** —— 见 `docs/PRIVATE-CONFIG.md`。

## 六、确定性门禁在哪一层

本包**不带平台钩子**；零例外规则优先放在能机判的层，纯文字只留给需要判断的事：

1. **MCP 入口**：包/对象名白名单、系统模式、目的地与传输请求白名单、SQL 只读、锁、回读校验、系统清单、写后回读与激活后未激活清单。
2. **发送前拒绝**：建表/结构名字第 2、3 位下划线、传输描述非 ASCII；ABAP Cloud 受限语法与命名查重在写前由脚本/工具提前拦。
3. **脚本与测试**：`tools/lint.mjs` 的源码判据（标准表直写、无驱动集取数、ALV 文本等）、`config/defaults.json` 的命名正则；改动规则先跑反例测试。
4. **流程类的判断**：该不该建、是否先问用户、范围是否扩大 —— 机器判不了，写成红线与卡片判据；重复被忽略的规则改成工具入口或客户端 hook。
5. **删除/释放前的确认**：红线 §4 先问；删除类动作要求 `confirm`（不给就拒，回包里写明什么都没发出去），两者不互相替代。
6. **终端直连 ADT**：MCP 看不见；不在包里发平台钩子，靠红线 §2 与 `knowledge/route/atlas.md` 约束。

## 七、自检与生成脚本

| 脚本 | 证明什么 |
|---|---|
| `tools/check.mjs` | 结构自洽：引用无死链、工具 id 真的存在、没有占位名、块地图与卡片 description 同步 |
| `tools/build-index.mjs` | 生成 `cards/index.json` 元数据；`--check` 防漂移 |
| `tools/build-routes.mjs` | 从卡片 description 生成块地图卡清单；`--check` 防漂移 |
| `tools/cli.test.mjs` | 用临时沙箱与 mock `orca` 验证普通模式与 Orca 单开发 bot 模式（默认目标 `abap-atlas`）的安装 / 冲突 / 迁移 / 卸载 / doctor |
| `tools/eval-report.mjs` | 把 `grading.json` / `timing.json` 汇总成 `benchmark.json`（通过率 / tokens / 耗时 / 工具调用） |
| `tools/lint.test.mjs` | ABAP 源码判据本身是对的（拿反例验规则） |
| `tools/check-private.mjs` | 清空私有层后全绿 ⇒ 没有任何能力依赖本机配置 |

**包自己的质量靠这些脚本兜**：改了册子、改了卡、改了规则，跑一遍就知道有没有把别处弄坏。它们也在 `npm test` 里。

内容 / 结构 / 契约检查在本仓；格式（LF / BOM）与隐私检查由维护流水线负责（不在本仓阻断）。

## 八、不做什么

- **不存系统**：不写地址、客户机、账号、口令。
- **不代做决策**：不替用户定命名、不替用户定口径（汇率、期间、回滚粒度）。
- **不装作验证过**：没跑过的就是「未验」，写在答复里。
- **不覆盖 MCP**：不在本包里造第二个远端通道。
- **不做 Fiori 前端**：本包只覆盖 ABAP / CDS / RAP 后端。

## 九、内容取舍与体量

### 不覆盖什么

| 不覆盖 | 归谁 |
|---|---|
| 锁机制 / 死锁 / 会话 | `abap-atlas` MCP（要建锁对象用 `adt_ddic_write action=lock_object_create`） |
| 包白名单、哪些包可写 | MCP 的 `writePackages` 策略 |
| 系统地址 / 客户机 / 账号 / 凭据 | `adt_system_list` / `adt_system_facts` 现查 |
| Fiori / UI5 / OData 前端 | 不在范围（只覆盖 ABAP / CDS / RAP 后端） |

**判据**：一个知识点如果 MCP 已经能答或能拒，本包不重复讲。留下的是 MCP 看不见的那部分 —— 判断、顺序、验收、入口纪律。

### 每类内容都要有卡承接

写了没人指路，等于没写。所以：

- 接口与批处理（BAPI / RFC / `SUBMIT` / 程序间调用 / BDC）→ 卡片 `abap-interface`：先判方向与实时性，再选通道。
- 模块池 / 屏幕（流逻辑、子屏、弹窗、`adt_screen`）→ 卡片 `abap-dynpro`：屏幕号从 9000 起、流逻辑三段、GUI 状态。
- 通道：`knowledge/route/atlas.md` 只留流程纪律（写 system、被拒后怎么判断、终端只做本地事）；工具用法与报错读法归 MCP 自己的说明与回包；journal 归服务器，本包不写一册去描述它。
- 语言通则（分支 / 异常 / 字符串 / 子程序）与领域语义（凭证 / 主数据）→ 进对应卡的 §7（改存量、查数据时会翻）。

这条由 `tools/check.mjs` 的「孤儿册」检查兜底。

### 体量账

| 项 | 数量 |
|---|---|
| 任务卡 | 21 张（≈ 31.8k est-tok） |
| 知识册 | 55 册（另有 3 张块地图） |
| 引用 | 相对链接、`knowledge/…` 路径与 `文件.md` §N 节号（`check.mjs` 第 2 / 24 项逐条验，数量随内容变化） |
| 孤儿册 | 0（`check.mjs` 硬检查） |
| 单册上限 | 知识册 ≤ 16 KB、任务卡 ≤ 9 KB、块地图 ≤ 8 KB、入口 ≤ 3.5 KB（`check.mjs` 第 11 项） |
| 自测 | `npm test` 一条命令：lint / CLI / 结构 / 私有层 / 生成物同步 |

实测：一张卡约 1.5k tok（最大 8.8 KB），一册知识最大 12.5 KB，块地图最大 7.6 KB。控体量的手段是**路由分层**与**按症状读取**，不是把册子写短。实际上下文成本还要计入 MCP 工具 schema、skill 加载后跨轮常驻与工具返回；用评测与客户端上下文视图实测，不以单次估算代替。

### 上下文预算

| 层 | 上限 | 依据 |
|---|---|---|
| 入口 | ≤ 3.5 KB | 每次会话都注入，只放路由指针；规则正文在合同册；`check.mjs` 第 11 项 |
| 块地图 | ≤ 8 KB | 卡清单由卡片 description 生成；只列卡与跨卡通用册子；`check.mjs` 第 11 项 |
| 任务卡 | ≤ 9 KB | `check.mjs` 第 11 项 |
| 卡片 §7 必读 | ≤ 5 册 | `check.mjs` 第 16 项；带条件的放「按需」；症状先查 `knowledge/gotchas/index.md` |
| 一次任务 | 模式化路由 + 5 册内 | 目标值，不是硬门；评测记录 tokens / 耗时 |

## 十、机器兜住的东西

- **入口路由**：`check.mjs` 第 14 项 —— 唯一入口 `SKILL.md` 带三张块地图、两张直连卡（`fs-intake` / `abap-tech-design`）、`no-mcp` 册与「相对包根」的路径约定。
- **块地图只做卡路由**：`check.mjs` 第 15 项 —— 块地图里出现册子路径就失败；只允许 `route/atlas.md` / `verify/atlas-evidence.md` / `route/no-mcp.md` / `route/modes.md` / `intake/platform-gate.md` / `verify/quality-gates.md` / `gotchas/index.md` 跨卡通用。
- **块地图路由同步**：`check.mjs` 第 23 项 —— 块地图的卡清单必须等于卡片 `description` 的生成结果；`tools/build-routes.mjs --check` 兜底。
- **§7 预算**：`check.mjs` 第 16 项 —— 必读 ≤ 5 册，且每张卡分「必读 / 按需」。
- **触发题集**：`check.mjs` 第 17 项 —— 每卡 5 条 should / 3 条 shouldNot，`shouldNot` 指向的卡必须真存在。
- **描述边界**：`check.mjs` 第 18 项 —— 每张卡的 `description` 要点名至少一张兄弟卡，易混时直接写「用哪张」。
- **单入口与卡片命名**：`check.mjs` 第 19 项 —— 包根 `SKILL.md` 是唯一入口，frontmatter 只留 `name` / `description`；不存在 `entry/`、`agents/` 与 `.github/copilot-instructions.md`；卡片一律 `cards/*/card.md`，不留旧 `SKILL.md`。
- **入口路径与发布清单**：`check.mjs` 第 20 项 —— `SKILL.md` 不引用卡片旧文件名（`SKILL.md` 只作入口）；仓库 `package.json` 的 `files` 含 `orca`、不含 `agents` / `entry`；单个开发 bot 的 `orca` 模板（`orca/SOUL.md` / `orca/MEMORY.md`）在位且带 `skills/abap-atlas/SKILL.md`、红线锚点与 bot 名，`orca/` 下不再保留额外 bot 模板目录。
- **行为用例**：`check.mjs` 第 10 项 —— `evals/cases/` 至少 3 条，且用例的 `assertions` 只能指向 `lint.mjs` / `naming.patterns` 里真有的规则。
- **孤儿册与册头**：`check.mjs` 第 7 项 —— 每册至少被卡片 / 块地图 / 另一册指向；册头前 12 行要有「一句话」与「→」下一步指向。
- **可达性**：`check.mjs` 第 12 项 —— 每张卡要么在入口表直连，要么被且只被一张块地图收录；块地图列了不存在的卡也报。源码与装好的副本都看包根的 `SKILL.md`。
- **卡名交叉引用**：`check.mjs` 第 13 项 —— 卡片与册子里反引号写出的 `abap-*` / `rap-*` / `cds-*` / `fs-*` 名字必须是真存在的卡（册名与 MCP 服务名除外）。
- **体量上限**：`check.mjs` 第 11 项 —— 知识册 ≤ 16 KB、任务卡 ≤ 9 KB，到顶先拆再写。
- **写法**：`check.mjs` 第 9 项 —— 模棱两可词（反例清单 → `contracts/20-writing.md` §1）、工具层报错名与已列出的返回字段名、历史叙事词，命中即失败；卡片七节与 §1 的「不适用」也在这里查。规范在 `contracts/20-writing.md`（判据键例外见 §2）。
- **节号引用**：`check.mjs` 第 24 项 —— 反引号里的 `文件.md` §N 必须真的有这一节（卡片数字节、知识册中文节都认）；文件本身缺失由第 2 项报。

### 评测：触发题集常备，行为用例按需长

这里不是一套要一次跑完的考卷，而是**改完 skill 之后能问一句「这次改对了吗」的工具**。

- **触发层常备**：`evals/triggers.json` 每卡 5 条该中 / 3 条不该中，形状由 `check.mjs` 第 17 项盯着；路由错了就往里加一条。description 改动跑 `node tools/build-routes.mjs` 生成块地图路由块。
- **行为层覆盖**：`evals/cases/` 现有 25 条用例（报表、静默排错、交付、建对象、改对象、增强、单测、CDS、查数、迁移、RAP、Dynpro、文件、表单、接口、性能、审查、技术方案、FS 解读、RAP 行为/数据层、系统事实、标准表守卫、多处改动逐处激活等）；新卡踩坑时补。
- **基线与指标**：同一题跑 `with_skill` / `without_skill`（或旧版 / 新版）两遍，干净上下文；记录 `grading.json` 与 `timing.json`（`total_tokens` / `duration_ms` / 按需记录 `tool_calls`），用 `node tools/eval-report.mjs <run>` 汇总 `benchmark.json`。改 description / 路由 / 步骤 / 规则 / 工具面后跑对应题，按指标决定保留或删减规则。
- **触发优化**：题集按 train / validation 拆分，每条跑 3 次记触发率；只用 train 的失败改 description，避免过拟合。
- **跑法与记录**：`evals/README.md` —— 触发结果记 `evals/trigger-runs/<日期>.md`，行为结果记 `grading.json` / `timing.json`。
- **运行记录不入库、不进包**：`evals/runs/` 与 `evals/trigger-runs/` 里有系统 id、客户机、对象名、真实读数，是客户独有数据。`.gitignore` 已忽略两个目录，`package.json` 的 `files` 也不带 `evals`；`check.mjs` 把这两条当门禁（改回去就失败）。

| 你刚遇到的事 | 加什么 |
|---|---|
| 一个请求被路由到错的卡（或者没卡接） | `evals/triggers.json` 里对应卡的 `should` / `shouldNot` |
| 卡片步骤走完了，结果还是错的 | `evals/cases/<id>.json` 里一条用例，`assertions` 指到具体的规则名 |
| 同一句话说两遍才做对 | 那条 prompt 本身就是题；`expected_output` 写清「一次就该做对」的样子 |

两个层次：

| 层 | 问的问题 | 材料 |
|---|---|---|
| **触发** | `description` 能不能把对的话术路由到对的卡 | `evals/triggers.json` |
| **行为** | 照这张卡走，产物对不对 | `evals/cases/<id>.json` |

用例形状：

```json
{
  "id": "01-report",
  "skill": "abap-report",
  "prompt": "用户原话，越像真实请求越好",
  "expected_output": "一次就该做对的样子（断言写清，不写形容词）",
  "assertions": [{ "via": "lint:no-single-letter-itab" }],
  "attachment": { "files": [{ "name": "fs.md", "content": "……" }] }
}
```

- `assertions[].via` 形如 `lint:<tools/lint.mjs 里的规则名>`、`naming:<defaults.json 的键>` —— `tools/check.mjs` 会核对规则真的存在，避免「尺子和题对不上」。
- **附件不进包目录**：材料放在 `attachment.files` 里，运行时由 `node evals/fixture.mjs <题 id>` 落到临时目录，交给被测模型的只是那个临时路径。

不是每次改都跑。只有在动过 `description`、卡片步骤顺序、或 `contracts/` 里的规则之后才跑对应的那几条 —— 跑完把结果记在当轮答复里，不另立台账。

## 十一、联动怎么跑

```mermaid
flowchart LR
  P["skill 仓库 push / PR"] --> P1["ci.yml prefix job<br/>无上游：结构 / 写法 / 前缀必绿"]
  L["本地两仓并排"] --> P3["check.mjs --require-upstream<br/>核对工具 / 动作 / 参数 / 版本 / README 契约块"]
  R["abap-atlas 打 tag 发 release"] -->|"release.yml dispatch atlas-release"| C["skill contract.yml"]
  C --> C1["下载 tarball → 解包 → 示例配置启动 MCP"]
  C1 --> C2["check.mjs --require-upstream"]
  C2 -->|"红"| F["按提示更新文档或 compatible<br/>node tools/sync-contract.mjs"]
```
