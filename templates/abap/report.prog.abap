*&---------------------------------------------------------------------*
*& Report {{PROG}}
*&---------------------------------------------------------------------*
*&程序名称/Program Name         : {{PROG}}
*&程序描述/Program Des.         : {{DESC}}
*&作者/Author                   : {{AUTHOR}}
*&完成日期/Completion Date      : {{DATE}}
*&---------------------------------------------------------------------*
*&变更记录 / Change History
*&---------------------------------------------------------------------*
*&  ChangeID | Date       | Developer | Descriptions
*&-----------+------------+-----------+--------------------------------*
*&---------------------------------------------------------------------*
REPORT {{PROG}}.

*&---------------------------------------------------------------------*
* TYPE-POOL 引入类型池/Introduce type pool
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
* TYPES 定义数据类型/defines a standalone data type
*&---------------------------------------------------------------------*
TYPES: BEGIN OF ty_out,
         bukrs TYPE bukrs,
         gjahr TYPE gjahr,
         poper TYPE poper,
       END OF ty_out.

*&---------------------------------------------------------------------*
* CONSTANTS 申明常量/declares a constant data object
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
* DATA 申明全局变量/declares a variable of any data type
* Declaration type：var, ref, struc, comp, itab, and range_tab
*&---------------------------------------------------------------------*
DATA: gt_out TYPE TABLE OF ty_out WITH EMPTY KEY,
      lo_alv TYPE REF TO cl_salv_table.   " SALV 引用放程序全局声明区

*&---------------------------------------------------------------------*
* DEFINE 定义全局宏/Define global macro
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
* CLASS DEFINITION 定义类/Definition class
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
* CLASS IMPLEMENTATION 实现类/Implementation class
*&---------------------------------------------------------------------*

*&---------------------------------------------------------------------*
* SELECTION-SCREEN 定义选择屏幕/Define selection screen
*&---------------------------------------------------------------------*
SELECTION-SCREEN BEGIN OF BLOCK b01 WITH FRAME.
PARAMETERS: p_bukrs TYPE bukrs OBLIGATORY,
            p_gjahr TYPE gjahr OBLIGATORY,
            p_poper TYPE poper OBLIGATORY.   " 会计期间(POPER)；日历月才用 MONAT
SELECTION-SCREEN END OF BLOCK b01.

*&=====================================================================*
* PRE-EXECUTION EVENTS/程序执行前事件
*======================================================================*

INITIALIZATION.                     " 初始化事件：运行事务代码后执行一次

AT SELECTION-SCREEN OUTPUT.         " PBO事件：屏幕输出前处理逻辑

*&=====================================================================*
* PROGRAM EXECUTION EVENTS/ 程序执行事件
*======================================================================*
START-OF-SELECTION.                                           " 数据处理
  PERFORM frm_select_data.

END-OF-SELECTION.                                             " 数据执行
  PERFORM frm_output_data.

*&=====================================================================*
* DEFINE SUBROUTINE/定义子程序
*======================================================================*
FORM frm_select_data.
  " 取数：显式列名；WHERE 从索引前缀写起；多表用 JOIN 或先取主表再 FOR ALL ENTRIES
  " SELECT bukrs, gjahr, poper
  "   FROM <表名>
  "   INTO TABLE @gt_out
  "   WHERE bukrs = @p_bukrs
  "     AND gjahr = @p_gjahr
  "     AND poper = @p_poper.
  RETURN.
ENDFORM.

FORM frm_output_data.
  DATA: lo_ex   TYPE REF TO cx_root,
        lv_text TYPE string.
  IF gt_out IS INITIAL.
    MESSAGE 'No data selected' TYPE 'S'.   " 正式代码改成消息类 / 文本元素
    RETURN.
  ENDIF.
  TRY.
      cl_salv_table=>factory(
        IMPORTING r_salv_table = lo_alv
        CHANGING  t_table      = gt_out ).
      lo_alv->get_functions( )->set_all( abap_true ).
      lo_alv->get_columns( )->set_optimize( abap_true ).
      lo_alv->get_layout( )->set_key( VALUE #( report = sy-repid ) ).   " 布局保存三句都在 display 之前
      lo_alv->get_layout( )->set_save_restriction( if_salv_c_layout=>restrict_none ).
      lo_alv->get_layout( )->set_default( abap_true ).
      lo_alv->display( ).
    CATCH cx_root INTO lo_ex.
      lv_text = lo_ex->get_text( ).
      MESSAGE lv_text TYPE 'S' DISPLAY LIKE 'E'.
  ENDTRY.
ENDFORM.
