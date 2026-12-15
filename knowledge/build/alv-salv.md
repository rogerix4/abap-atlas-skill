# SALV：骨架 · 承载 · 配置 · 事件 · 受限编辑

> 一句话：**照骨架（含布局保存三句）写；单 ALV 不传容器、多 ALV 才传；配置全在 `display( )` 之前；事件不触发不会报错，只会静默无反应。**
> 选路与字段文本三档 → `alv-common.md`；SALV 表达不了时的 OO / Function ALV → `alv-grid.md`。

## 一、骨架（照抄）

```abap
DATA: gt_alv_out TYPE TABLE OF ty_alv_out WITH EMPTY KEY,   " 程序级内表用 g*
      go_salv TYPE REF TO cl_salv_table.              " ⚠️ 引用放程序全局声明区

TRY.
    cl_salv_table=>factory(
      IMPORTING r_salv_table = go_salv
      CHANGING  t_table      = gt_out ).              " ⚠️ CHANGING，且只吃标准表
  CATCH cx_salv_msg INTO DATA(lx_salv).
    MESSAGE lx_salv->get_text( ) TYPE 'E'.
ENDTRY.

go_salv->get_functions( )->set_all( abap_true ).
go_salv->get_columns( )->set_optimize( abap_true ).
go_salv->get_layout( )->set_key( VALUE #( report = sy-repid ) ).                    " 三句都在 display 之前
go_salv->get_layout( )->set_save_restriction( if_salv_c_layout=>restrict_none ).
go_salv->get_layout( )->set_default( abap_true ).

go_salv->display( ).
```

- **布局保存三句是默认项**：不设 `key` 存不下去；`restrict_none` 让用户级与默认级都能存；`set_default` 才会出现「设为默认布局」。
- `factory` 用 `TRY / CATCH cx_salv_msg` 包住（SALV 走异常，不看 `sy-subrc`）。
- `t_table` **只接受标准表**：排序表 / 哈希表报 `is not type-compatible with formal parameter "T_TABLE"`。
- **一个程序一次 `display( )`**；之后 `WRITE` 或建第二个 SALV 会串屏。

## 二、屏幕承载（三条判据，选一条）

| 场景 | 怎么做 | `WRITE` |
|---|---|---|
| 单个 ALV | **不传容器**，SALV 自己全屏 | 不要 |
| 多个 ALV | `cl_gui_container=>default_screen` 上建 splitter / docking，各层挂子容器 | 必须 `WRITE space.` |
| 判据 2 上方那块经典列表区 | 有文本就 `WRITE` 用掉；没有就隐藏 | — |

- **要自定义按钮的单个 ALV 走判据 2**：`add_function` 只允许 `grid` / `tree`，不传容器会抛 `cx_salv_wrong_call`（被空 `CATCH` 吞掉就是「按钮全无、零提示」）。
- **传了容器却没 `WRITE`** ⇒ 程序跑完什么都不显示（不报错、不 dump）。
- **两个 SALV 同屏**：容器只建一次（`refresh( )` + `cl_gui_cfw=>flush( )`）· 布局 `handle` 各给一个 · 每层各存一个全局引用。
- **弹窗** `set_screen_popup( )` 要在 `display( )` 之前，且与「传容器」互斥。

## 三、配置（全部在 `display( )` 之前）

- 工具栏：`get_functions( )->set_all( abap_true )`；导出是分粒度开关 `set_export_spreadsheet( )`，没有一键 `set_export`；**不要自己造全选按钮**。
- 列：`get_columns( )->get_column( '<字段名大写>' )` → `set_short/medium/long_text` · `set_visible` · `set_alignment`。
  - ⚠️ **`get_column( )` 会抛 `cx_salv_not_found`**：列名拼错、或内表改了字段名，就在这里抛；同一个 `TRY` 里把 `cx_salv_msg` 与 `cx_salv_not_found` 一起接，别只接前者。
- 排序 / 筛选 / 聚合：`add_sort` · `add_filter` · `add_aggregation`（**方法名不是 `add`**）；一列只能挂一个聚合、一个筛选；只在要求出合计时才加聚合。
- 颜色：`set_color( )` 收结构 `lvc_s_colo`；行 / 单元格颜色要内表带 `lvc_t_scol` 列再 `set_color_column( )`；颜色表是**追加**不是覆盖；SALV 没有「交通灯」单元格类型。
- 布局：`set_key` 名字长了存不下去（要试）；`set_initial_layout` 指定的变体不存在时**静默按默认显示**。
- 抬头三种别混：单行标题用 `set_list_header`；多行表单网格用表单网格对象（行列 **1 起**、label 必须显式绑定，漏绑不报错）；每页动态重绘只能用页头事件。
- 改完配置要看到效果：改列 / 布局走全量刷新；只改可见性走轻量刷新。

## 四、事件（双击 / 自定义按钮）

可用：`double_click` · `link_click` · `added_function` · `before_salv_function` · `after_salv_function` · `top_of_page` · `end_of_page`。

```abap
go_salv->get_functions( )->add_function(
  name     = 'ZMY_BTN'
  icon     = CONV string( icon_complete )   " ⚠️ 必须是 icon_* 常量（C(4)）+ CONV string
  text     = '处理'
  tooltip  = '处理'                          " text 与 tooltip 说同一件事
  position = if_salv_c_function_position=>right_of_salv_functions ).

SET HANDLER go_handler->on_double_click FOR go_salv->get_event( ).
```

- 事件里的 **`row` 是行号（INT4）**、**`column` 是列名（CHAR30）**：拿数据 `READ TABLE … INDEX row`，判列 `CASE column`；行号对应当前内表顺序。

### 四之一、不传容器也要自定义按钮：程序自己的 GUI 状态

`add_function` 只对 `grid` / `tree` 生效（不传容器时抛 `cx_salv_wrong_call`）。**单表全屏 SALV 又必须挂按钮**时，走第二条路：把功能码挂在**程序自己的 CUA 状态**上，事件由 `added_function` 接住。

```abap
go_salv->set_screen_status(
  pfstatus      = 'STANDARD_FULLSCREEN'
  report        = sy-repid
  set_functions = go_salv->c_functions_all ).   " 不是 1；1 会关掉 SALV 自带功能
SET HANDLER go_handler->on_added_function FOR go_salv->get_event( ).
```

- **状态要真实存在**：`adt_gui_status action=list` 为空 ⇒ 没有 CUA，光写代码按钮不会出现。做法是 `adt_gui_status_write action=copy` 从一个已有该状态的 Z 程序整份复制，或 `adt_gui_status_write action=create` 后逐个 `functions` 挂功能码（`EXCEL` 之类即 `SET OF` 里的功能码）。
- **SALV 拒收这个状态时它不报错**：界面会退回默认状态，按钮永不显示。兜底是 `SET PF-STATUS 'STANDARD_FULLSCREEN' OF PROGRAM sy-repid`——事件照旧由 `added_function` 抛（它对不认识的功能码一律抛该事件）。
- 两套不要混用：同一个 ALV 里既 `add_function` 又在状态上挂同名功能码 = 两个入口。
- **「按钮不出现」排查顺序**：① SALV 是不是没传容器（→ §二 判据 2）；② 程序有没有 CUA 状态、状态里有没有这个功能码；③ 权限判断没过；④ 图标名无效（SAP 不校验，只表现为空白）；⑤ 选择模式没设（全选 / 取消全选类按钮不出现）。
- ⚠️ `add_function` 的 `CATCH` 不要空着 —— 空吞之后「按钮凭空消失」只能靠调试。
- **取用户选中**：从 SALV 对象取选择对象；默认选择模式是「无」，不显式设就没有选中；读的是缓存（程序化设过选中后，用户改的选择读不到，要拿最新须显式让缓存失效）。
- ⚠️ **「选中变化」不是 SALV 事件** ⇒ 只能挂网格侧的延迟选中回调（要两句开关：延迟毫秒 + 注册该事件）；程序化设选中会再次触发它 ⇒ 处理函数必须防重入。

## 五、受限编辑

- 判据：先取扩展网格 API，再取受限编辑对象，然后**按列**开 / 关输入。7.56 起才有；旧做法（继承 `CL_SALV_TABLE` 让表格可编辑）直接报错 ⇒ 拿不到 API 就走 OO ALV。
- ⚠️ **只能按列开**，没有按行 / 按格的口子 —— 按行 / 按格控制（含逐格校验）走 OO ALV。
- ⚠️ **输入不会自己进数据表**：界面上改的值默认不回写内表；要拿值必须自己触发一次「校验并回写」再刷新，判定只有「整表是否有效」这一层。**关编辑那一次会顺带校验并回写** ⇒ 「先开 → 让用户改 → 再关 → 刷新」是最小闭环。
- ⚠️ **可见单元格上限**：超出即静默不进编辑态（不报错）⇒ 表现为「小数据能编辑、大数据不能」。
- ⚠️ 该接口自述是 restricted 包装（改版会变）⇒ 要稳定就选 OO ALV。
- ⚠️ 按列名逐个开，列名写错抛 `CX_SALV_NOT_FOUND`（不是静默）⇒ 别用空 `CATCH` 吞掉拼错的列名。
