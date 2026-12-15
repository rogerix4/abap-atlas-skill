# 后台作业与批量录屏（BDC）

> 一句话：**`CALL TRANSACTION` 不带 `USING` 根本不设 `sy-subrc`；后台作业的 `NUMBER` 只能来自 `JOB_OPEN`。**
> 程序间调用 · `SUBMIT` → `program-call.md`；跨系统 → `bapi-rfc.md`。

> **兜底**：作业日志 / spool（`TBTCO` / `TBTCP`）与 `SM35` 会话记录；⚠️ **BDC 的 `CTU_PARAMS` 写错、或没看 `BDCMSG`，屏幕一步没走也不报错** ⇒ 自检门：开 `SM35` 看会话状态是 `Processed` 而不是 `Error`。

## 一、`CALL TRANSACTION` 与批量录屏（BDC）

```abap
CALL TRANSACTION 'ME23N'
  WITH AUTHORITY-CHECK                               " WITH | WITHOUT 必须二选一（都不写 = obsolete）
  USING lt_bdc                                       " 行类型 BDCDATA；用 SHDB 录屏生成
  MODE 'N'                                           " N / P = 不显示屏幕；A = 全显示；E = 出错才显示
  UPDATE 'S'                                         " S 同步 / A 异步 / L 本地更新
  MESSAGES INTO lt_msg.                              " 行类型 BDCMSGCOLL
```

- ⭐ **`sy-subrc` 三档**：`0` = 成功 · **`< 1000`** = 被调事务里出错（事务内发过消息就能从 `MESSAGES` 取到）· **`1001`** = 处理错误，**包括运行时错误**。
- ⭐⭐ **不带 `USING` 的标准变体根本不设置 `sy-subrc`**（官方原文 "This variant does not set the system field sy-subrc"）⇒ `CALL TRANSACTION tcode.` 之后**不能用 `sy-subrc` 判成败**；真要拦权限就显式 `WITH AUTHORITY-CHECK` + `CATCH CX_SY_AUTHORIZATION_ERROR`。
- ⭐ **`USING` 变体三条硬事实**：① 调用时被调程序里 **`sy-binpt = 'X'`**；② **该事务运行期间不能再发第二个 `CALL TRANSACTION … USING`**（不可重入）；③ 被调事务里出运行时错误**不弹短转储** —— 控制权回到调用程序、`sy-subrc = 1001`、状态栏显示错误名。
- ⭐ **`MODE` / `UPDATE` / `OPTIONS FROM` 的关系**：`MODE` 与 `UPDATE` 都**不写**且没有 `OPTIONS FROM` ⇒ 等价于 `A`；⚠️「`MODE`+`UPDATE`」与「`OPTIONS FROM`」是**二选一分支**（同写即语法错）；`OPTIONS FROM opt` 用 `CTU_PARAMS`（7 个组件 `DISMODE` / `UPMODE` / `CATTMODE` / `DEFSIZE` / `RACOMMIT` / `NOBINPT` / `NOBIEND`），它**覆盖** `MODE` + `UPDATE` 的功能；⚠️ `UPDATE` 在**批输入会话**里**不适用**（那里的更新**总是同步**）。
- ⚠️ **`BDC_OKCODE` 的值因事务而异，必须用录屏生成，不许手写**（按钮功能码猜不出来）。特殊「字段名」：`BDC_OKCODE`（按钮 / 回车，形如 `'=SAVE'`、`'/00'`）· `BDC_CURSOR`（光标位置）。
- ⚠️ **批量场景必须看 `MESSAGES INTO`**：`sy-subrc = 0` 不等于业务成功 ⇒ 逐条判 `msgtyp`；**一定留失败清单**（循环内只收集、循环外一次写日志表 → 循环内零 DB 访问，见 `knowledge/build/performance.md`）。
- ⚠️ **BDC 的固有脆弱性（先接受它）**：**屏幕一变就崩** —— 升级、字段状态配置改动、字段被隐藏都会让它失败 ⇒ **升级后必须重跑小样本**。「前台能跑、后台作业死活不行」的常见原因：后台没有 GUI · 某些屏幕依赖 `sy-batch` 分支 · 需要 `SET/GET PARAMETER` 预置上下文 · 该事务在后台被禁。
- **大批量用「会话」方式**（别在一个程序里循环 `CALL TRANSACTION`）：`BDC_OPEN_GROUP` → 循环 `BDC_INSERT` → `BDC_CLOSE_GROUP` ⇒ 失败可**单笔重跑**、不占前台进程。⚠️ **每笔单据前先清 `lt_bdc`**，否则上一条的屏幕序列会串到下一笔。
- ⚠️ BDC 模拟的是**用户操作** ⇒ 标准表最终还是由标准流程写 —— 这是**允许写标准表**的路径之一（另一半见 `enhancement.md`；红线本身在 `contracts/00-nonnegotiables.md`）。

## 二、把报表丢到后台（Job）

```abap
CALL FUNCTION 'JOB_OPEN'  EXPORTING jobname = lv_name  IMPORTING jobcount = lv_cnt.
SUBMIT zrept_other WITH p_x = '1' VIA JOB lv_name NUMBER lv_cnt AND RETURN.
CALL FUNCTION 'JOB_CLOSE' EXPORTING jobcount = lv_cnt jobname = lv_name strtimmed = 'X'.
```

- ⭐ `NUMBER n` 的 `n` **必须由 `JOB_OPEN` 取得**（函数组 `BTCH`）—— 写死名字、自己编 count 都不行；⭐ **`VIA JOB` 只能与 `AND RETURN` 一起用**；调度由 `JOB_CLOSE` 收尾并立即释放（权限对象 `S_BTCH_JOB`）。
- ⚠️ **前台专属 API 在后台拿不到结果**：`cl_gui_frontend_services` / `CL_GUI_ALV_GRID` / OLE / `CALL TRANSACTION` 在 `sy-batch = 'X'` 时都要绕开 ⇒ 用 `IF sy-batch IS INITIAL.` 分流。失败形态不统一：无前端进程里 `cl_gui_frontend_services=>get_sapgui_workdir` 实测 `sy-subrc = 1`、输出为空（不 dump）—— 别用「会不会 dump」当判据。
- ⚠️ 后台**列表不进屏幕** ⇒ 要进 **spool**：`SUBMIT … TO SAP-SPOOL`，且**必须加 `WITHOUT SPOOL DYNPRO`**（不加会弹 spool 对话框、后台卡住）；`pri_params` / `arc_params` 必须由 `GET_PRINT_PARAMETERS` 产出（不要自己拼结构）。打印链 → `knowledge/build/print.md`。
- ⚠️ **作业变式的「动态日期」陷阱**（很常见）：`PARAMETERS p_date TYPE dats DEFAULT sy-datum` **救不了作业** —— 变式存的是**当时填进去的值** ⇒ 作业天天按同一天跑。要「跑当天」就在用户勾了开关时**显式覆盖**该参数为 `sy-datum`，且覆盖要发生在**取数之前**。
- **定位手段**：作业日志用 `BP_JOBLOG_READ` 读（状态 `SHOW_JOBSTATE`）；调试**运行中的作业** = SM37 选中该作业 → **命令框输 `JDBG`** 回车（它不在 `TSTC` 里，只能在命令框用）。
