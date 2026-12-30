# Dynpro（模块池）：逻辑流与模块职责

> 一句话：**流逻辑三段固定；`MODULE` 里只放 `PERFORM`；按钮只走 `user_command` + `CASE`。**
> 屏幕号 / GUI 状态 / 屏幕模块等命名 → `config/defaults.json` 的 `screens` / `codePatterns`（规则一处管）；本册只写结构与纪律。

## 一、主屏幕流逻辑（三段固定）

```text
PROCESS BEFORE OUTPUT.
  MODULE status_9xxx.              " 工具栏与标题栏
  MODULE dynpro_fields_9xxx.       " 屏幕字段输出属性
  MODULE dynpro_data_out_9xxx.     " 程序 → 屏幕字段
  LOOP AT gt_order_item INTO gs_order_item WITH CONTROL tc_order CURSOR tc_order-current_line.
    MODULE dynpro_fields_tc_9xxx.
    MODULE dynpro_data_out_tc_9xxx.
  ENDLOOP.

PROCESS AFTER INPUT.
  MODULE exit_command_9xxx AT EXIT-COMMAND.
  CHAIN. FIELD: a, b.
    MODULE dynpro_data_check_<用途>_9xxx ON CHAIN-REQUEST.
  ENDCHAIN.
  CHAIN. FIELD: a, b, c.
    MODULE dynpro_data_in_9xxx ON CHAIN-REQUEST.
  ENDCHAIN.
  LOOP AT gt_tab.
    CHAIN. FIELD: c, d.
      MODULE dynpro_data_check_<用途>_tc_9xxx ON CHAIN-REQUEST.
    ENDCHAIN.
    CHAIN. FIELD: c, d, e.
      MODULE dynpro_data_in_tc_9xxx ON CHAIN-REQUEST.
    ENDCHAIN.
  ENDLOOP.
  MODULE user_command_9xxx.

PROCESS ON VALUE-REQUEST.
  FIELD bukrs MODULE dynpro_f4_bukrs_9xxx.
```

- **`xxxx` = 4 位屏幕号**。
- **子屏幕不含** `TOOLBAR` · `USER-COMMAND` · `EXIT-COMMAND` 三段 —— 那三样只在主屏幕。
- 四类模块分工不许混：`dynpro_fields_*` 管输出属性 · `dynpro_data_out_*` 出数据 · `dynpro_data_in_*` 收数据 · `dynpro_data_check_*` 校验。

## 二、`MODULE` 里只放 `PERFORM`

```abap
MODULE dynpro_data_out_9000 OUTPUT.
  PERFORM frm_dynpro_data_out_9000_pbo.
ENDMODULE.
```

**`MODULE` … `ENDMODULE` 之间**：不许有逻辑处理语句、不许定义变量、只许 `PERFORM` 调特定子程序。业务逻辑全在被调子程序里。

子程序名形状见 `config/defaults.json` 的 `codePatterns.dynproForm`（`frm_` + 用途 + 屏幕号 + `_pai|_pbo|_pov`）。

## 三、`user_command` 模块

- 只处理 `EXIT-COMMAND` 以外的所有用户按钮；被调子程序里**只许用 `CASE` 判断按钮**，业务逻辑进下层。
- 子程序名形状见 `codePatterns.dynproForm`（`frm_fcode_` + okcode + 屏幕号）。

```abap
FORM frm_user_command_9000_pai.
  ok_save = ok_code.
  CLEAR ok_code.
  CASE ok_save.
    WHEN 'ADD'.
      PERFORM frm_fcode_add_9000.
    WHEN 'SAVE'.
      PERFORM frm_fcode_save_9000.
    WHEN OTHERS.
  ENDCASE.
ENDFORM.
```

- `ok_code` 收屏幕事件码，用全局 `ok_code` / `ok_save` 两个变量转手（`ok_save = ok_code. CLEAR ok_code.`）—— 名字固定。
- `CASE` **必须带 `OTHERS`**。

## 四、动到就炸

| 写法 | 结果 |
|---|---|
| 子屏幕里写 `MODULE … AT EXIT-COMMAND` / `SET PF-STATUS` / `SET SCREEN` / `LEAVE SCREEN` | 运行时报错 |
| 可执行程序里写 `MODULE … AT EXIT-COMMAND` | 编译报错 `"." expected after <模块名>`：这条只属于模块池，而 `adt_object_create` 建的 `PROG` 是可执行程序 |
| `SET PF-STATUS` 指向一个不存在的东西 | 运行时报错；GUI 状态（CUA）**要单独建 / 搬**，源码里写了名字不等于状态存在 —— 先 `adt_gui_status action=list` 看有没有；没有就 `adt_gui_status_write action=create`，或从同族程序 `adt_gui_status_write action=copy` 整体复制 |
| `PROCESS ON VALUE-REQUEST` 里直接读屏幕字段 | 这两个块**不传数据** ⇒ 先 `DYNP_VALUES_READ`，改完 `DYNP_VALUES_UPDATE` |
| `INITIALIZATION` 里 `DYNP_VALUES_READ` | 读不到用户输入（那时还没有屏幕值） |

- 在可执行程序上做对话：退出走 `user_command` 子程序里的 `CASE sy-ucomm` → `WHEN 'BACK' OR 'EXIT' OR 'CANCEL'. LEAVE TO SCREEN 0.`，不靠 `AT EXIT-COMMAND`。
- `adt_screen read` 的标题行写着 `N GUI status(es)`：为 `0` 就说明这个程序没有 CUA，此时任何 `SET PF-STATUS` 都指向空气。
