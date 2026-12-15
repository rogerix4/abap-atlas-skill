# 选择屏幕：动态控屏 · F4 值帮助 · 动态选择屏

> 一句话：**控屏只改 `SCREEN` 结构并 `MODIFY`；F4 先查现成的、别自建候选；「存在性」交给检查表；动态选择屏用 `FREE_SELECTIONS_*` 三段式。**
> 静态声明（`PARAMETERS` / `SELECT-OPTIONS` / 事件块 / 取值语义）见 `selection-screen.md`。
> 衔接 → 静态声明与取值语义：`knowledge/build/selection-screen.md`；报表骨架与段落序：`knowledge/build/skeleton.md`。

## 一、动态控屏（PBO）

```abap
AT SELECTION-SCREEN OUTPUT.
  LOOP AT SCREEN.
    IF screen-group1 = 'M1'.                    " 按 MODIF ID 批量控
      screen-active = COND #( WHEN p_detailed = abap_true THEN '1' ELSE '0' ).
      MODIFY SCREEN.                            " ⚠️ 不 MODIFY 就不生效
    ENDIF.
  ENDLOOP.
```

| `SCREEN` 字段 | 含义 |
|---|---|
| `NAME` | 字段名大写；`SELECT-OPTIONS` 是 `S_XXX-LOW` / `-HIGH` |
| `GROUP1` | 声明时写的 `MODIF ID`（≤ 3 字符） |
| `ACTIVE` | `0` 隐藏 / `1` 正常 / `2` 只显示不可改 |
| `INPUT` | `0` 只显示 / `1` 可输入 |
| `REQUIRED` | `1` 必输且系统校验 / `2` 有勾但系统不校验 |
| `INVISIBLE` | `1` 隐藏 —— 已隐藏想变可见要改它，改 `ACTIVE` 没用 |

三个必踩的坑：

1. **控件自己不触发 PBO**：`RADIOBUTTON` / `AS CHECKBOX` 不挂 `USER-COMMAND` 时切换不产生 PAI / PBO ⇒ 显隐怎么点都不变。挂一个字符型载体字段当功能码容器。
2. **描述文本与外框是独立元素**：只把参数 `ACTIVE=0`，左侧文本与块框还在。给同组元素同一个 `MODIF ID`，再按 `screen-group3` 判类型（`BLK` 块框 / `TXT` 下限前文本 / `TOT` 上限前文本 / `PAR` / `LOW` / `HGH`）。
3. **「由其它控件决定必输」时 `REQUIRED=1` 会自锁**（PAI 系统必输检查在 PBO 之前）⇒ PBO 只置 `=2`，真校验放 `AT SELECTION-SCREEN`。

- ⚠️ 动态设 `REQUIRED` 会忽略声明里的 `OBLIGATORY`；`NO-DISPLAY` 的字段已不是屏幕字段。
- ⚠️ PBO 里对字段赋值**总覆盖用户上次输入** ⇒ 别写「只第一次生效」的默认值。
- 可折叠块：按钮行用 `BEGIN OF LINE` + `PUSHBUTTON`（带 `USER-COMMAND`）+ `COMMENT`；被折叠字段同一 `MODIF ID`；图标在 `AT SELECTION-SCREEN` 的 `CASE sy-ucomm` 里翻转，**不翻图标点一次就失效**。

## 二、F4 值帮助：先查有没有（现场取证，别猜）

- DTEL 的 `searchHelp`（**空 = 该元素天生没 F4**）· `DD30L`（有哪些搜索帮助 / 背后是哪个 CDS 值帮助）· `DD32S`（帮助的接口参数与列表列）。

| 路 | 什么时候用 | 关键点 |
|---|---|---|
| ① 挂到屏幕字段（零代码） | 帮助里有**与屏幕字段同名**的参数 | `PARAMETERS … MATCHCODE OBJECT <shlp>.` —— ⚠️ 不同名 ⇒ **值回填不上** |
| ② 程序里起标准值帮助 | 要带屏幕上下文 / 参数 | `F4IF_GET_SHLP_DESCR`（**没有 `shlpfield` 参数**）→ 改 `shlp-interface[]` 带上下文 → `F4IF_START_VALUE_REQUEST` → 从 `ddshretval` 按 **`fieldname`** 认列取 `fieldval`（⚠️ 别 `[ 1 ]` 硬取第一行） |
| ③ 自建候选弹窗 | 标准帮助接口不合适 | `F4IF_INT_TABLE_VALUE_REQUEST`：`retfield` = 候选内表里要回填的**列名（大写）**；`return_tab` 必须 `STANDARD TABLE OF ddshretval`；⚠️ 用户取消时它是空的 ⇒ 先判 `IS NOT INITIAL`（否则 `CX_SY_ITAB_LINE_NOT_FOUND`） |
| ④ 搜索帮助出口 | 标准帮助只是数据源 / 候选集要改 | 分步回调（`SELONE` / `PRESEL` / `SELECT` / `DISP` …）：只处理要干预的那一步、其余立刻 `EXIT`；给帮助输入字段设默认值要在 **`SELONE`** 里改 `shlp_tab` 的 `fielddescr` / `interface` 再调 `F4UT_PARAMETER_RESULTS_PUT` 回写 |

- **DTEL 上的 F1 是自动的**（数据元素文档）；自己写 F1 用 `HELP_OBJECT_SHOW` 之类，但先确认 DDIC 文档是不是已经写好了。
- ⚠️ **能靠 SE11 配置解决的（数据源 / 选择方法 / 参数 / 与检查表·值表的关系）就不写出口代码**；出口模块复制标准出口当模板，别从零写。
- ⚠️ **标准帮助接口不合适的四种情形**（别硬挂）：① 要求屏幕没有的上下文；② 不能按屏幕字段预过滤；③ 回填的是组合值；④ 数据侧本来就没值。这时另选一个帮助，或把标准帮助视图 / 表当候选源自建弹窗 —— ⚠️ 别手工切一个「有界窗口」造候选、别换一张语义不同的表偷换口径。
- **普通 dynpro 屏幕的 F1 / F4**：`PROCESS ON VALUE-REQUEST.` / `PROCESS ON HELP-REQUEST.` → `FIELD <字段> MODULE …`（→ `dynpro.md`）。⚠️ 这两个块**不传输数据** ⇒ 自己 `DYNP_VALUES_READ` / `DYNP_VALUES_UPDATE`。
- ⚠️ **`SELECT-OPTIONS` 的 F4 必须写 `s_xxx-low`**（要 high 再写一段 `-high`）—— 写成 `s_xxx` 不生效、也不报错。
- 下拉框（`AS LISTBOX`）用 `VRM_SET_VALUES`（`vrm_values` 来自类型池 `VRM`）；⚠️ `id` 是屏幕元素名，写错 = 下拉框空白。

## 三、DDIC 四个概念别混

| 概念 | 是什么 | 与 F4 / 校验的关系 |
|---|---|---|
| 固定值（domain fixed values） | 域的固定值清单 | **自动 F4** |
| 值表（value table） | 从域层面「推荐」的表 | **只用于提议，不校验** |
| 检查表（check table） | 从外键建的表 | **F4 + 输入值校验** |
| 搜索帮助（search help） | 独立 SE11 对象，可挂到数据元素 / 字段 | 提供 F4；`MATCHCODE OBJECT` 可只挂它 |

> 要「输入值必须存在」→ 检查表；只想「给个清单方便选」→ 值表 / 搜索帮助。

## 九、动态选择屏（`FREE_SELECTIONS_*`）

```abap
DATA: ls_selid TYPE rsdynsel-selid,
      lt_tab   TYPE TABLE OF rsdstabs WITH EMPTY KEY,
      lt_field TYPE TABLE OF rsdsfields WITH EMPTY KEY,
      lt_cond  TYPE rsds_twhere.

lt_tab = VALUE #( ( prim_tab = 'SFLIGHTS' ) ).
CALL FUNCTION 'FREE_SELECTIONS_INIT' EXPORTING selection_id = ls_selid TABLES tables_tab = lt_tab.
CALL FUNCTION 'FREE_SELECTIONS_DIALOG' EXPORTING selection_id = ls_selid
                                       IMPORTING where_clauses = lt_cond TABLES fields_tab = lt_field.
```

- 三段式：**`INIT`**（告诉系统能在哪些表 / 视图上做动态选择，返回会话号）→ **`DIALOG`**（弹屏，结果在 `where_clauses` / `fields_tab`）→ 自己按条件取数。⚠️ `where_tab` 里**多行是独立的条件片段**，别默认它是一句完整条件。
- ⚠️ **判「用户取消了」**：`lt_field IS INITIAL AND sy-subrc = 0` —— **不要用系统返回值判**（取消时也是 0）。
- 同族还有 `FREE_SELECTIONS_INIT_FROM_FIELDS`，按需现查。

> 选择屏幕的声明、组合与事件 → `selection-screen.md`。
