# 私有层配置：命名怎么按项目改，又不出包

> 一句话：**兜底层随包发布、项目层住在包外、会话层只在本次生效。项目层只能覆盖已有键，不能新增类型。**
> 规则本身在 `config/defaults.json`；本册只讲怎么盖。

## 一、三层从哪来

| 层 | 位置 | 谁写 | 能不能加新类型 |
|---|---|---|---|
| **兜底** | 包内 `config/defaults.json` | 本仓库 | 是（改了要过 `node tools/check.mjs`） |
| **项目** | `~/.abap-atlas-skill/project.json` 的 `projects.<代号>`（或 `ABAP_ATLAS_SKILL_HOME` 指向的目录） | 你，本机 | **不能** —— 只能写 `patterns` 里已有的键 |
| **会话** | 本轮对话里你直接给的结论 | 代理当场记 | 不算层，只在本次生效 |

私有层的位置解析顺序：`ABAP_ATLAS_SKILL_HOME` 环境变量 → 否则 `~/.abap-atlas-skill/`。

⚠️ **项目层不允许新增 ADT 类型**：`patterns` 的键必须是 `config/defaults.json` 里已有的类型名。写了一个包里没有的类型，`--check` 会报出来 —— 因为「这是什么类型、多长、什么形状」是包级事实，不该由某个项目单方面定义。

## 二、为什么放在包外

- 包要能公开：项目代号、SAP 登录名、系统地址**一律不进本包**（红线 6）。
- 换机器只需带走一个 `project.json`，包体本身永远和上游一致，升级不用合并冲突。
- 私有事实写进来就会进公开仓库；格式与隐私检查由维护流水线负责（不在本仓阻断），提交前自己确认。

## 三、怎么写

1. 复制模板：`config/project.template.json` → `~/.abap-atlas-skill/project.json`。
2. **规则写在 `projects.<代号>` 下面**：顶层只放 `schemaVersion` / `note` / `defaultProject` / `projects`，写在顶层一个字都不会生效。
3. 只写**与兜底层不同**的项。相同项不要重复写 —— 重复写会在包升级时变成假的「本地定制」。
4. 填完自查：

```powershell
node tools/config.mjs --check       # 键名 / 正则 / 冲突
node tools/config.mjs --print       # 当前生效的合并结果（不打印地址与凭据）
node tools/config.mjs --json        # 给程序读
node tools/config.mjs --project ZSD # 只打印某个项目
```

## 四、能覆盖什么

| 键（写在 `projects.<代号>` 下） | 作用 | 注意 |
|---|---|---|
| `patterns.<ADT类型>` | 该类型的名字正则 | 只能写已有类型；正则里别用命名捕获组 |
| `lengthLimits` | 数据元素 / 字段名等长度上限 | 系统版本不同，长度上限真的会不同 —— 这是最常改的一项 |
| `moduleCodes` | 模块码 → 含义（`FI` / `SD` / `MM`…） | 只影响「提议时用的码」，不校验合法性 |
| `programTypeCodes` | 程序类型码 → 含义（报表 / 接口 / 增强…） | 同上 |

其余键（`templates` / `screens` / `tableVariants` / `other` / `nonAdt` / `fallback` / `codePrefixes` / `codePatterns`）**不可覆盖** —— 写进去 `--check` 直接报错（本包不读它，写了就是假的定制）。

⚠️ **`templates` 与 `patterns` 是一对一**：`config/defaults.json` 里每个 `patterns` 键都有一条对应模板。项目层只覆盖 `patterns` 时，模板仍取兜底层那条 —— 所以覆盖后的正则**必须和模板的占位段对得上**（段数、分隔符），否则提议出来的名字仍然长不成你的形状。`--check` 会比对这一点。

## 五、最常见的三件事

**① 系统不支持长名字**
`lengthLimits.dataElement` 改成系统实际允许的值。改完 `--check` 会告诉你有没有和 `patterns` 里的 `{n,m}` 打架。

**② 项目有强制前缀（不止 `Z`）**
只改 `patterns.<类型>`，别改 `templates` —— 模板里的段名要和你的正则捕获顺序一致。

**③ 某个名字形状永远不许出现**
项目层**没有「额外禁用」这一层**。把禁止写进 `patterns.<类型>` 的正则本身（用字符集、前缀、号段约束表达）—— 生效的只有那一份正则。

## 六、不出包的检查

```powershell
node tools/check.mjs          # 内容 / 结构 / 契约检查
node tools/check-private.mjs  # 证明「没有私有层也能跑全绿」
```

内容 / 结构 / 契约检查在本仓；格式与隐私检查由维护流水线负责（不在本仓阻断）。

`check-private.mjs` 是本包的自证：把私有层清空后所有检查仍然通过 —— 说明没有任何一项能力依赖你本机的私有配置。
