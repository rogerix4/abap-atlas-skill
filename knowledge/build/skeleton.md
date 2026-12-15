# 程序骨架 · 段落序与变更记录

> 一句话：**骨架不用手写，用生成器；段落序是给别人看代码用的，别自创。**
> 模板正文 → `templates/abap/report.prog.abap`（生成器读它）；选择屏幕 → `selection-screen.md`；ALV → `alv-common.md`（选路）+ `alv-salv.md`（骨架）；子程序 → `subroutine.md`。

## 一、四步

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | 定名与落点 | 名字走 `contracts/10-naming.md` §2（提议 → 查重 → 用户确认）；包定好再建；`REPORT <程序>.` 只写一次 |
| 2 | 写抬头 | 四项实值 + 变更记录块只留表头；补到第 72 列 |
| 3 | 铺段落 | 按 §二 顺序；四个事件块不论有没有内容都留 |
| 4 | 激活回读 | `adt_object_write`（`activate: true`）→ 读活跃版比对 + `adt_inactive_list` 无它 |

骨架从 `templates/abap/report.prog.abap` 复制；抬头四项、72 列对齐、变更记录块已就位。

## 二、段落序（固定）

| # | 段落 | 要点 |
|---|---|---|
| 1 | 抬头 + `REPORT` | 四项 + 变更记录块头 |
| 2 | `TABLES` | **默认不写**；仅 `SELECT-OPTIONS … FOR <表>-<字段>` 需要锚时写 |
| 3 | `TYPE-POOLS` | 用图标常量才写 |
| 4 | `TYPES` | 引用数据元素；内表给 `WITH EMPTY KEY` |
| 5 | `CONSTANTS` | `c_<描述>` |
| 6 | `DATA` | 全局 `gt_/gs_/gv_/gr_`，局部 `lt_/ls_/lv_/lr_` |
| 7 | `DEFINE` | 少用 |
| 8 | `CLASS DEFINITION` / `IMPLEMENTATION` | 事件处理类 |
| 9 | `SELECTION-SCREEN` | `BLOCK` + `SELECT-OPTIONS` |
| 10–12 | 三个屏幕事件 | `INITIALIZATION` 默认值（要求才给）· `AT SELECTION-SCREEN` 只写 DDIC 表达不了的规则 · PBO 只在要动态显隐时写 |
| 13 | `START-OF-SELECTION` | 取数 / 处理，每步一个 `PERFORM`；**不在此调 ALV / BAPI** |
| 14 | `END-OF-SELECTION` | 输出 / 过账 / 提交 |
| 15 | 子程序 | 各 `FORM` |

- **四个事件块一律保留**（`INITIALIZATION` / `AT SELECTION-SCREEN` / `START-OF-SELECTION` / `END-OF-SELECTION`），删临时 `FORM` 不连事件块一起删。
- **声明区也算段落**：`TYPE-POOL → TYPES → CONSTANTS → DATA` 逐段分栏，`TYPES` 不写在 `DATA` 栏里。
- ⚠️ **段落序的副作用**：`SELECTION-SCREEN` 排在类之后 ⇒ 类方法里直接引用 `@s_xxx` 写不进去（见 §四）。解法：① 范围表**传参**进方法（形参用 range 类型，调用处 `s_werks[]`）；② 把选择屏幕段提到类之前（与本序不符，需先同意）。

## 三、变更记录与变更标记（默认不动）

- **新建只留表头，不写数据行**，连「新建：…」都不写。
- **用户点名才写**；任务卡里写「加一行变更记录」**不等于**用户点名。没听到就一行不填，交付时单列「变更记录未写（等号与描述）」。
- 写时：`ChangeID` = `C` + 三位流水（每程序独立，从 `C001` 起）· `Date` = `YYYY.MM.DD` · `Developer` = 登录名 · `Descriptions` **由用户给**。一个号只出现一次，动多少处合并成一行。
- **变更标记**只有三种形状：块 `*Begin Add By Cxxx` / `*End Add By Cxxx`（号一致、不嵌套）、行内行尾 `"Add By Cxxx`。号与抬头一致，不写日期 / 人名式备注。
- **一次改动 = 一个块**：同一处的声明 + 取值 + 判定并进同一个块；行尾标记只用于往已有的 `DATA:` / `TYPES:` 列表里插单行。
- ⚠️ `*--- Cxxx Begin`（横线包围）、`*Begin Cxxx`（少 `Add By`）、行尾裸号 `"Cxxx` 都算错；存量老格式照原样，改到那一段才归位。
- ⚠️ **抬头与变更记录块不适用「存量照原样」**：动到就整块换模板；用户给了模板 ⇒ 用户模板优先。

## 四、三条边界

- **空段落栏 / 空事件块可以留**：照骨架建 + 激活不受影响（检查零错、激活回读一致）。
- **禁止在类方法里引用 `@s_*`**：选择屏幕段排在类之后时，检查阶段就拒、源码不落库。要么把范围表传参进方法，要么把选择屏段提到类之前（需先同意）。
- **禁止在 `PERFORM … USING` 里写构造表达式**（如 `CONV #( )`）：检查阶段就拒；先赋值给变量再传。
