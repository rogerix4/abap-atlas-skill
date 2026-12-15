---
name: abap-dynpro
description: 建模块池程序与屏幕 —— 普通屏 / 子屏 / 弹窗 / 选择屏，写流逻辑与界面模块。用户说「做个带屏幕的程序」「加个弹出窗口」「这屏字段要动态显示隐藏」「做个子屏幕」「按钮不好使」「屏幕字段不亮」时用。屏幕号从 9000 起编。只有选择屏、没有对话屏幕的报表用 abap-report。
block: abap
---

# 模块池与屏幕：先定屏幕号，再建屏，再接流逻辑

## 1. 触发

- 要做**有屏幕交互**的程序（不是选择屏 + 列表）。
- 不适用：只要选择屏 + ALV → `abap-report`；只要后台 → `abap-interface`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **程序名与包** | 命名流程（`contracts/10-naming.md` §2） | 屏幕挂在错程序上 |
| **屏幕号** | 从 `9000` 起按 1 递增，**同程序内不跳号**（`naming.screens`） | 用 0100 之类的旧号段不合规范 |
| **交互形态** | 列表 / 明细 / 弹窗 / 子屏 | 决定 `screen_type`（P/M/I/S）与尺寸 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判语言版本；ABAP Cloud 下 Dynpro / 屏幕受限，先改走 RAP + Fiori Elements 或确认目标为 Standard ABAP。

1. **定名与查重**：程序名 + 包；查同名程序与已占用名字；用户确认。
2. **建程序壳**：先建程序，再写主程序与 Include。
3. **建屏幕**：4 位屏幕号（`9000` 起）与屏幕类型（`P` 普通 / `M` 弹窗 / `I` 子屏 / `S` 选择屏），并给流逻辑 —— 一行一条：`PROCESS BEFORE OUTPUT.` / `MODULE status_9000.` / `PROCESS AFTER INPUT.` / `MODULE user_command_9000.`。
4. **写流逻辑**：PBO 三段固定 —— `status_`（工具栏标题）→ `dynpro_fields_`（字段属性）→ `dynpro_data_out_`（程序→屏幕）；PAI 按 `dynpro_data_in_` → `user_command_` → `dynpro_data_check_`。
5. **写模块**：`MODULE … ENDMODULE` 之间**只许 `PERFORM`**；业务逻辑全在被调子程序里。模块名合 `naming.screens.dynproModules`。
6. **GUI 状态**：`STATUS_9000` / `TITLE_9000`；建完读回来核，`SET PF-STATUS` 指向的名字必须真实存在。
   - CUA 不在源码里：`adt_gui_status action=list` 为空 ⇒ 要 `adt_gui_status_write action=create`，或从同族程序 `adt_gui_status_write action=copy` 整份复制（最稳，功能码与功能键一起过来）。
   - `adt_gui_status_write action=create` 的回包不能当账：它说建成了，状态清单里却没有这一条 ⇒ 建完必须 `action=list` 复核一次，缺了就再建。
   - 弹窗屏的状态要单独声明成弹窗，否则落成普通状态；判某个状态是不是弹窗，以 `action=list` 列出来的为准（读屏幕的 gui 块会把这件事一律答成「不是」）。
7. **检查 → 激活 → 回读**：先检查、再激活，然后读回屏幕看字段与流逻辑是不是你要的。
   - （有 abap-atlas 时：`adt_object_create` · `adt_object_write` · `adt_screen` · `adt_gui_status` · `adt_object_check` · `adt_object_activate`）

## 4. 产物

- 程序 + 每个屏幕：号 · 类型 · 字段清单 · 流逻辑。
- GUI 状态 / 标题名，与屏幕号的对应关系。
- 一次进入屏幕的验证记录（能显示、按钮能走）。

## 5. 完成判据

- 屏幕号 ≥ `9000`，同程序内不跳号。
- 每个 `MODULE` 只做 `PERFORM`，没有业务语句。
- 流逻辑里引用的模块名、状态名都真实存在（读回屏幕与状态能确认）。
- 屏幕字段名与程序里的全局字段逐一对得上。
- 激活后回读的屏幕内容 = 你要的那份。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| 屏幕字段显示但值是空的 | 字段名与程序全局字段不一致 | 逐字核对（含大小写不敏感但拼写必须一致） |
| `MODULE <X> not found` | 模块没写或名字不一致 | 补 `MODULE X OUTPUT/INPUT.` |
| `SET PF-STATUS` 无效果 | 状态不存在 / 状态里没那个功能码 | `gui_status` 读回来核，缺就建 |
| 子屏不显示 | 容器（子屏区域）没定义 / 尺寸为 0 | 在屏幕里放子屏容器并给行列 |
| 按钮点了没反应 | `user_command` 里 `CASE` 没覆盖该功能码 | 补分支；`ok_code` 先存到局部变量再 `CLEAR` |

## 7. 只读这几册

**必读**：`knowledge/build/dynpro.md`（流逻辑三段与模块职责）· `knowledge/build/skeleton.md`（段落序）· `knowledge/intake/platform-gate.md`（语言版本）· `contracts/10-naming.md` §1（屏幕号与模块名规则在 `config/defaults.json`）。
