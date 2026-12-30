# OO ALV 与 Function ALV：SALV 表达不了时

> 一句话：**这两条是退路，不是默认。** 选路与字段文本三档 → `alv-common.md`；SALV 骨架与事件 → `alv-salv.md`。

## 一、OO ALV（SALV 做不到时才用）

> ⚠️ OO ALV 的布局变式是另一套机制（`set_table_for_first_display` 的 `is_variant` + `DISVARIANT` + `i_save`），**不是** SALV 的 `get_layout( )`。

```abap
" ① 容器三选一：cl_gui_custom_container（要画 dynpro 控件）· cl_gui_docking_container · cl_gui_splitter_container
CREATE OBJECT go_container EXPORTING repid = sy-repid dynnr = sy-dynnr extension = 3000.
CREATE OBJECT go_grid EXPORTING i_parent = go_container.
gs_layo-zebra    = 'X'.
gs_layo-col_opt  = 'X'.
gs_layo-sel_mode = 'A'.
gs_layo-edit     = 'X'.
CALL FUNCTION 'LVC_FIELDCATALOG_MERGE'
  EXPORTING i_structure_name = 'ZMM_ALV_VIEW' CHANGING ct_fieldcat = gt_fcat.
go_grid->set_table_for_first_display(
  EXPORTING is_layout = gs_layo CHANGING it_outtab = gt_out it_fieldcatalog = gt_fcat ).
IF gs_layo-edit = 'X'.
  go_grid->set_ready_for_input( 1 ).
ENDIF.
cl_gui_cfw=>flush( ).
```

- **容器与网格建在 PBO**，且都要「已存在就跳过」（PBO 每次回车都跑）。
- 只显示 DDIC 结构时可以不建字段目录，直接给结构名。
- 要接按钮 / 输入还必须有 PAI + 命令码；命令码处理完之前不能清空（PAI 开头就清空 = 判不到）。
- ⚠️ **`it_outtab` 是引用语义**（改网格 = 改内表）⇒ 禁止传局部内表。
- **编辑三层顺序**：`is_layout-edit` 全局 → `fcat-edit` 管列 → 样式列（`layo-stylefname` + `lvc_t_styl`）管行 / 格；另需 `set_ready_for_input( 1 )`。
- **事件**：`data_changed`（提交前校验；报错只能用 `er_data_changed->add_protocol_entry( )`，直接 `MESSAGE` 会被编辑器状态冲掉）· `data_changed_finished`（`et_good_cells` = 成功修改的单元格）· `double_click` / `hotspot_click`（`e_row-index` / `e_column-fieldname`）· `user_command` · `toolbar` / `before_user_command` / `after_user_command`。
- **`SET HANDLER` 必须在 `CREATE OBJECT go_grid` 之后**（否则空引用 dump `SET_HANDLER_FOR_NULL`）。
- **刷新并保持位置**：给框架稳定刷新参数，行、列两个维度都要声明；⚠️ 它与「让框架按某列排序」互斥（同用运行期报错）。
- **收尾**：`go_grid->free( )` → `go_container->free( )` → `cl_gui_cfw=>flush( )`；多 ALV / 反复重显**先 free 再重建**比刷新省心。
- 容器类名：`cl_gui_docking_container`（`side` + `extension` 给宽度）；⚠️ 是 `cl_gui_dialogbox_container`（带 `box`），写成 `cl_gui_dialog_container` 找不到。
- 只有一个全屏网格时可省掉画控件那步（用 `CL_GUI_CONTAINER=>SCREEN0` 当父容器），但仍必须有屏幕并调用它。
- 颜色 / 单元格类型：`LVC_S_COLO` 装颜色、`LVC_S_FCAT` 设类型；⚠️ 属性名以系统里 F2 看 `LVC_S_LAYO` 为准（`info_fname` / `ctab_fname` / `excp_fname` 名字相近、用途不同）。
- **列级币种**：`CL_SALV_COLUMN` 有 `set_currency( lvc_curr )` 与 `set_currency_column( lvc_cfname )`（后者指向同一内表里的币种字段名）；正常做法是输出结构带 CUKY 引用字段，只在要覆盖某列时才调这两个。
- **后台 / 无 GUI 不能用** OO ALV。

**最爱犯两条**：① 该用 SALV 却写了 OO（多出容器 / 事件 / `flush` / `free` 一整套）；② 显示后再改 `gs_layo` 不生效。

## 二、Function ALV（`REUSE_ALV_*`）三个硬项

- **自定义功能码必须同时建 GUI 状态**：`I_CALLBACK_PF_STATUS_SET` 指向的 FORM 里 `SET PF-STATUS 'xxx'` 要求**本程序**有同名状态；没有就报 *Undefined GUI status*。要么 SE41 建状态并挂上功能码，要么不传 `I_CALLBACK_PF_STATUS_SET`（退回自带工具栏，但没有自造按钮）。
- ⚠️ **GUI 状态（CUA）不在源码里**：`adt_object_write` 只写 `source/main`，状态是独立对象 ⇒ **复制程序 / 迁移程序时必须单独搬**，否则按钮全无且零提示。通道：`adt_gui_status action=read` 读、`adt_gui_status_write action=create` 建、`adt_gui_status_write action=copy` 从同族程序整份复制（最稳）、`adt_gui_status_delete action=delete` 删。建不了（组件缺失）就**单列「未建状态 + 功能码清单」**，不许当已完成。
- **`I_CALLBACK_USER_COMMAND` 里「先收集再动作」必须判空**：按选中标志收完就调业务，一行都没选中时会用空内表照常执行 ⇒ 打空单、跑空批次。收完立刻 `IF <目标内表> IS INITIAL.` 提示 + `RS_SELFIELD-REFRESH = 'X'` + `RETURN`。
- **计数类字段别「读-改-写」**：并发下会丢计数。用 `UPDATE … SET <字段> = <字段> + 1` 让数据库自增，`SY-DBCNT = 0` 时再 `INSERT` 补行；`COMMIT WORK` 放循环外。
