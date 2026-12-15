# 选择屏幕：能自动给的不手写

> 一句话：**参考 DDIC 字段就能白拿 F1/F4/校验；只写「合不合法」的校验；取值按官方组合规则理解；事件分三块用。**
> 语句附加项现查（`PARAMETERS` / `SELECT-OPTIONS` / `SELECTION-SCREEN` 的 F1 有完整一页）。
> 动态控屏 / F4 值帮助 / 动态选择屏 → `selection-screen-dynamic.md`。

## 一、四步

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | **能自动给的不手写**：参考 DDIC 字段 → F1 / F4 / 转换例程 / 检查表校验全自动 | 没有为「值存不存在」写自建校验 |
| 2 | **命名与落位**：前缀见 `config/defaults.json` 的 `codePrefixes`（≤ 8 字符）；`SELECTION-SCREEN` 在所有事件块之前 | 能编译、界面文本有 |
| 3 | **取值语义**：组合规则 / `SIGN` / `OPTION` / 初始值 / `NO INTERVALS` | 不会静默变成查全表 |
| 4 | **事件**：`INITIALIZATION` 放默认值 · PBO 控屏 · `AT SELECTION-SCREEN` 校验 | 报 `E` 停在屏幕 |

## 二、能自动给的（最重要一条）

- 参考 DDIC ⇒ F1（数据元素文档）· F4（搜索帮助 / 检查表 / 固定值 / 日历时钟）· 域转换例程**全都自动**。
- **「输入值存不存在」→ 不写**（字段挂检查表就自动校验；值表 / 搜索帮助只给候选、不拦输入）；**「这个值在这里合不合法」→ 才写**。
- 只想挂某个搜索帮助：`PARAMETERS p_x TYPE <数据元素> MATCHCODE OBJECT <搜索帮助>.`
- ⚠️ 违规写法：为「输入值是否存在」自建缓存 + `SELECT … FOR ALL ENTRIES` 判存在（DDIC 已校验，纯冗余）；在值帮助里做权限判断或改业务状态。
- ⚠️ `SELECT-OPTIONS … FOR <表>-<字段>` 的锚必须在程序里看得见：声明区 `TABLES: <表>.`，或用程序内结构（`DATA: BEGIN OF gs_sel, <字段> TYPE <表>-<字段>, END OF gs_sel.` 且**独立成一条 `DATA`**）。模板里的 `TABLES:` 不删。- ⚠️ 锚**不能**是无表头内表的字段：`SELECT-OPTIONS s_lifnr FOR gt_out-lifnr` 报 `"GT_OUT" is a table without a header line and therefore does not have a component called "LIFNR"`。用标量做锚：`DATA gv_lifnr TYPE lifnr.` + `SELECT-OPTIONS s_lifnr FOR gv_lifnr.`
## 三、落位与组合

- `p_` / `s_` / `cb_` / `rb_` 的前缀与长度上限 → `config/defaults.json` 的 `codePrefixes` / `lengthLimits`。
- **`SELECTION-SCREEN` 写在所有事件块之前**；`PARAMETERS` / `SELECT-OPTIONS` **不写进 `FORM`**。
- 函数组 / 模块池里必须包在 `SELECTION-SCREEN BEGIN OF SCREEN … END OF SCREEN` 内。
- 互斥一组 ⇒ `BLOCK` + `RADIOBUTTON GROUP`（每组 ≥ 2）；是 / 否 ⇒ `AS CHECKBOX`；路径 / 目录 ⇒ 运行时取（`file_save_dialog` 的 `fullpath`），**不写字面量**。

## 四、取值语义（决定取数对不对）

```text
( (单值 OR 单值 …) OR (区间 OR 区间 …) ) AND NOT( 排除单值 … ) AND NOT( 排除区间 … )
```

| 项 | 语义 |
|---|---|
| `SIGN` | `I` 包含 / `E` 排除 |
| `OPTION` | `HIGH` 空 ⇒ 只能 `EQ/NE/GT/GE/LT/LE/CP/NP`；`HIGH` 有值 ⇒ 只能 `BT/NB` |
| `CP` / `NP` | 只在输入带 `*` / `+` 时有效 |

- ⚠️ **输入值恰是初始值（空串 / `'0'` 串）时必须用 `=`**，否则条件被**静默忽略** ⇒ 变成查全部。
- ⚠️ **排除不是 SQL 取反**：手写 `OR` 拼排除会得到 `<> 6 OR <> 7`（恒真）；自己拼条件用 `NOT ( … )`。
- **只输 `LOW` = 单值；只输 `HIGH` 仍是范围。**
- ⚠️ `ON …` 的通配符是 `*`（写 `%` 永远不匹配）。
- ⚠️ **`NO INTERVALS` 只影响显示**：用户仍可输范围 ⇒ 后端继续按 `IN` 处理。
- ⚠️ **`LOWER CASE` 与 `TYPE` / `LIKE` 参照 DDIC 互斥**；只参照数据元素 / 值表**不校验输入值**。
- ⚠️ **`OBLIGATORY` 只对第一个框（`LOW`）生效**，语义是「至少一个值」。
- ⚠️ `NO-EXTENSION NO INTERVALS` 会把字段退化成单值。
- 单选组：每组 ≥ 2、组名有长度上限、**只能一个按钮带 `DEFAULT` 且值只能 `'X'`**。
- 「不输入 = 不过滤」用 `SELECT-OPTIONS`；`PARAMETERS` 为空会按「为空 / 为 0」过滤。
- 屏幕号 `1000` 是标准选择屏幕，别占保留号段。

## 五、事件：三块，别混

| 事件 | 什么时候跑 | 放什么 |
|---|---|---|
| `INITIALIZATION` / `LOAD-OF-PROGRAM` | 只在程序第一次启动 | 只该生效一次的默认值 |
| `AT SELECTION-SCREEN OUTPUT`（PBO） | 每次显示 | 控屏（`selection-screen-dynamic.md` §一），**不放取数与业务** |
| `AT SELECTION-SCREEN`（PAI） | 回车 / 执行 | 业务校验，报 `E` 停屏让用户改 |

- 附加项：`ON <para|selcrit>` 由 PAI 触发 · `ON BLOCK` = 块内全传完 · `ON RADIOBUTTON GROUP` = 该组全传完（**单选按钮不能写 `ON para`**）· `ON HELP-REQUEST` / `ON VALUE-REQUEST` = F1 / F4 · 不带附加项的是**最后**触发的那个；哪个屏幕触发的看 `sy-dynnr`。
- ⚠️ **多选对话框逐行传**：`ON selcrit` 每传一行触发一次，`ON END OF selcrit` 才是整表传完 ⇒ 初始化 / 汇总放后者。
- ⚠️ **F1 / F4 期间屏上数据不传程序** ⇒ 用 `RS_SELECTIONSCREEN_READ` / `UPDATE`；`ON VALUE-REQUEST` 里改过的条件**会**回传。
- ⚠️ **必输自己实现时只包在「执行」里**（`IF sy-ucomm = 'ONLI'.`）；PBO 里置 `SCREEN-REQUIRED = 2`（区间只置 `-LOW`）。
- ⚠️ **隐藏状态下的 `OBLIGATORY` 不提示** ⇒ 显隐切换能绕过必输。
- ⚠️ 事件块只对本程序定义的选择屏幕字段有效（逻辑数据库带进来的不行）。
- `CALL SELECTION-SCREEN dynnr`：`dynnr` 长 4，调的是**主程序**的选择屏幕，事件也在主程序；指定屏幕不在主程序 ⇒ 运行时 `DYNPRO_NOT_FOUND`（实测：可执行程序里 `CALL SELECTION-SCREEN 2000`、程序里无 2000 即转储）；**不能用 `CALL SCREEN` 调选择屏幕**。
- `STARTING AT … ENDING AT …` 开模态弹框（`col1/lin1 < col2/lin2`）；会弹框的建议定义处就带 `AS WINDOW`。
- `USING SELECTION-SET variant`：变体名大写；**变体不存在或不属于该屏幕 ⇒ 静默忽略**（这一条未验：带 `USING SELECTION-SET` 的 `SUBMIT` 与 `USING SELECTION-SCREEN` 一样会让单元测试整轮无报告结束 —— 0 条方法、无转储，只能在对话会话里人工试）。
- 子屏幕：不能用 `CALL SELECTION-SCREEN`；嵌 dynpro 时 **PBO / PAI 两处都要 `CALL SUBSCREEN`**。


> 动态控屏（PBO / `MODIFY SCREEN`）、F4 值帮助、DDIC 四个概念、动态选择屏 → `selection-screen-dynamic.md`。


## 六、默认值与变式

- 默认值只在功能说明书注明时给；`INITIALIZATION` 里给 `SELECT-OPTIONS` 赋值要 `APPEND`。
- 变式用事务码自己保存；⚠️ 别在程序里硬编码 `MEMORY ID` 记值（不可控、跨程序污染）。

## 七、本册独有的两条坑

1. `LOOP AT SCREEN` 里不要 `EXIT`。
2. 子屏幕里写 `MODULE … AT EXIT-COMMAND` / `SET PF-STATUS` / `SET SCREEN` / `LEAVE SCREEN` ⇒ 运行时报错。

> 其余「坑清单」条目已并入上文对应节：`MODIFY SCREEN` / `screen-name` 大写 / `USER-COMMAND` / 隐藏 `INVISIBLE` → `selection-screen-dynamic.md`；隐藏 `OBLIGATORY` → §五；排除用 `OR` / 初始值用 `=` / `LOWER CASE` → §四；手写存在性校验 → §二；F4 自动 ≠ 校验 → `selection-screen-dynamic.md` §三；`return_tab` 用 `[ 1 ]` / `VRM` 的 `id` → `selection-screen-dynamic.md` §二。

## 八、两条必守

- **选择文本在文本池里维护**，名字是 `P_*` / `S_*`；回读文本元素时类型给 `S`，回来的名称与 `PARAMETERS` / `SELECT-OPTIONS` 一一对应。
- **锚表必须可见**：`SELECT-OPTIONS s_x FOR <表>-<字段>` 要求程序里能看见 `<表>`（`TABLES: <表>.` 或引用它的类型）；否则检查阶段就拒。
