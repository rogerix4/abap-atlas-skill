# Excel 与 OLE：先判要不要，再写成对释放

> 一句话：**只有套模板 / 改格式 / 下拉校验 / 打印预览这四类需求真需要 OLE；其余先用标准对象（`CL_XLSX_DOCUMENT` / `CL_FDT_XL_SPREADSHEET`）。OLE 只能前台跑，写完要回读取证，对象成对释放。**
> 文件放在哪、服务端七条语句、前端两件套、目录来源 → `file.md`。

## 一、Excel：只有这四类需求真需要 OLE

**套模板** · **改单元格格式**（字体 / 边框 / 底色 / 合并 / 行高列宽）· **下拉校验与批注** · **打印预览**。

其余先看 §二 —— OLE 的代价是**起一个前端进程**、**必须成对释放**、**后台不能跑**。

## 二、实现选择（先用标准对象）

| 需求 | 用什么 |
|---|---|
| ALV 导出 | `cl_salv_table` 自带导出 |
| **纯数据导出（列头 + 明细，无格式要求）** | **制表符分隔 + `ENCODING UTF-8`**，Excel 双击直接打开 |
| **服务端生成 XLSX**（可后台） | **`CL_XLSX_DOCUMENT`**（`CL_XLSX_*PART` 是它的组件类） |
| **读用户上传的 `.xlsx`** | **`CL_FDT_XL_SPREADSHEET`**（首选，见下面「读 Excel 的顺序」） |
| 读老 `.xls` | `ALSM_EXCEL_TO_INTERNAL_TABLE` / `TEXT_CONVERT_XLS_TO_SAP`（边界见 §四） |
| 把文件发给用户 | 前端下载 + 邮件 / 附件 |
| 打印 | SAPscript / SmartForm / Adobe Form —— **别拿 Excel 当打印引擎** |

⚠️ 老 FM **只认旧 `.xls`**；拿到 `.xlsx` ⇒ 直接用 `CL_FDT_XL_SPREADSHEET`（或自己解字节流），别拿老 FM 去撞。

**读 Excel（导入）：按这个顺序挑，别自己造** —— 先 `adt_search` / `adt_object_bundle` 确认候选在不在这个系统里，查不到就是没有，不要硬写：

1. **`CL_FDT_XL_SPREADSHEET`**（标准类，包 `SFDT_EXCEL_CORE`，`.xlsx` 首选）：纯 ABAP 解 OOXML，不起 Excel/WPS、不用剪贴板，也不受 §四 的 50 字符 / 9999 行限制。
   - 链条：`gui_upload`（`filetype = 'BIN'`）→ `SCMS_BINARY_TO_XSTRING` → `CREATE OBJECT lo_xl EXPORTING document_name = lv_file xdocument = lv_xstring`
   - 表名：`lo_xl->if_fdt_doc_spreadsheet~get_worksheet_names( IMPORTING worksheet_names = lt_names )`（`T_WORKSHEET_NAMES`，`STANDARD TABLE OF string`）
   - 正文：`get_itab_from_worksheet( worksheet_name = … )` 返回 `REF TO DATA`，`ASSIGN` 后逐行 `LOOP`、`ASSIGN COMPONENT lv_col OF STRUCTURE` 取列
   - 列名就是 Excel 列字母（`A`/`B`/`C`…），日期单元格已被转成 `YYYY-MM-DD`
   - **只认 `.xlsx`**；用户传 `.xls` ⇒ 请另存为 `.xlsx`（或退到第 2 条）
2. **`ALSM_EXCEL_TO_INTERNAL_TABLE`**：读旧 `.xls` 的标准 FM；硬边界见 §四（`ROW` 是 `NUMC4` ⇒ 9999 行上限；`VALUE` 是 `CHAR50` ⇒ 50 字符截断，长文本列会被砍）。
3. **`ZALSM_EXCEL_TO_INTERNAL_TABLE`**（ALSM 的 9999 行优化版，各系统自建的 Z 版命名不一）：**先查有没有；有就用，没有就跳过，不要自己新建一个 Z 版**。
4. **abap2xlsx**（`ZCL_EXCEL_READER_2007` 等，包 `ZABAP2XLSX`）：**前提是这套包已经装在系统里**（先查，名字存在不等于装全）；只有前三条都不成时才用它。
5. **OLE**（`CREATE OBJECT lo_app 'Excel.Application'` 逐格 `Cells(行,列)` 读，写法与释放见 §五）：**前四条都不行才用，或者单元格格式本身很复杂**（要读字体 / 边框 / 底色 / 合并 / 批注 / 条件格式这些只有 OLE 才拿得到的东西）时用。代价是只能前台跑、起一个 Excel/WPS 进程、必须成对释放。

**xlsx 不是一步就能写出来的**：`CL_XLSX_DOCUMENT` 只有部件树（`CREATE_DOCUMENT` → `ADD_WORKBOOKPART` → `ADD_WORKSHEETPART`），没有「填表 → 存文件」的方法；要走 `xco_cp_xlsx` 的写访问链：`xco_cp_xlsx=>document->empty( )->write_access( )->get_workbook( )->add_new_sheet( )`，内容用 `get_file_content( )` 取成 `XSTRING` 自己落盘。两边都是多层对象 —— 把「生成 xlsx」当一个独立任务估工时，不当作报表的顺手一步。

## 三、套模板导出：先取证三件

| 取证 | 怎么取 | 踩过的错 |
|---|---|---|
| 模板**真实扩展名** | 优先 `adt_smw0 action=info`（或直接读 `WWWPARAMS` 的 `RELID = 'MI'` + `OBJID = <模板名>`）的 `extension` / `filename` / `filesize` | 按 `.xlsx` 写死、实际是 `.xls` ⇒ 打开报损坏 |
| `SAVEAS` 的**格式号** | `XlFileFormat` 枚举：`.xls` 用 **56**（xlExcel8） | 写 `1` 不是合法值 ⇒ 变形 / 打不开 |
| 写完**回读一次** | 第一个单元格写完立即 `GET PROPERTY OF <cell> 'VALUE'`，空 ⇒ 报错退出 | 静默出一份只有模板的文件 |

- 导出文件名 / 目录是**业务口径**：先看原程序怎么命名，用户指定过就按用户的，都没有再问。
- 目录一律运行时取（从 `file_save_dialog` 的 `fullpath` 推导）；**写死盘符会被评审拦**。

## 四、老 `.xls` FM 的硬边界 + 两个必做

| 硬边界（`ALSM_EXCEL_TO_INTERNAL_TABLE`） | 后果 |
|---|---|
| **单元格最多 50 字符** | 超出被截断 ⇒ 复制 `ALSMEX_TABLINE` 加长字段，或连 FM 一起复制改参数 |
| **单次最多 9999 行** | 超了要分段循环调用 |
| **一次只能读一个 Sheet** | 多 Sheet 按名 / 按序分开调 |

- ⚠️ **两族不同实现**：`TEXT_CONVERT_XLS_TO_SAP` 属 TRUX（配 `TYPE-POOLS TRUXS`），`ALSM_EXCEL_TO_INTERNAL_TABLE` 属 OLE 系（`alsmex_tabline`）⇒ 读数不一致时先确认用的是哪族。
- ⚠️ **`TEXT_CONVERT_XLS_TO_SAP` 的 `I_FILENAME` 不吃 `string`** ⇒ 先搬到 `rlgrap-filename` 类型的变量。
- 读取**按块**、有**最大列数**、**遇空行即结束** ⇒ 中间空行会静默少读。

**两个必做**

1. ⚠️ **跳过第一行表头 + 丢掉空行**；不做的话表头 / 空行会被当数据带进校验与列表。
2. ⚠️ **数字前导零**：`000123` 存成数值就变 `123` ⇒ 导入后按目标字段长度补零（`CONVERSION_EXIT_ALPHA_INPUT`）。

## 五、OLE：语句 · 释放纪律

```abap
CREATE OBJECT lo_excel 'Excel.Application'.
CALL METHOD OF lo_excel 'Quit'.
FREE OBJECT lo_excel.
CLEAR: lo_excel-handle, lo_excel-header.
```

- 方法名是**字符型数据对象** ⇒ 可按变量拼接；位置参数用 `#1`、`#2` 命名（`EXPORTING #1 = lv_path`）。
- ⚠️ **`SET PROPERTY OF` 只有 `NO FLUSH`、没有 `QUEUE-ONLY`**；`GET PROPERTY OF` 的接收变量类型由属性决定（`Visible` 是整数，别一律 `TYPE c`）。
- ⚠️ **`FREE OBJECT` 会把 `NO FLUSH` 攒下的调用一起送出**；释放后引用不能再用。
- ⚠️ **`sy-subrc` 也置位**：`0` 成功 · `2` 与 GUI 通信出错 · `4` 调用出错；除 `TRY … CATCH` 外也要看它。
- **每开一个对象就关一个**，先子后主；**只有 `Quit` 才真结束进程**（`Visible = 0` 只是隐藏）。
- **异常路径也要释放**：收口到一个释放过程。
- ⚠️ **前台专属**：OLE / `CL_GUI_FRONTEND_SERVICES` / `CL_GUI_ALV_GRID` / `CALL TRANSACTION` 在 `sy-batch = 'X'` 时全要绕开（`IF sy-batch IS INITIAL.` 分流）。

| 要什么 | 写法 |
|---|---|
| 单元格 / 区域 | `Cells(行,列)` · `Range(cell1, cell2)` · `Range("A1:C3")` |
| 强制文本 | `NumberFormatLocal = '@'`（防编号变科学计数、保前导零） |
| 对齐 | 用 `XlHAlign` 常量；⚠️ 数字 `1`–`4` 是老 XLM 映射，`1` = General **不是靠左** |
| 边框 | `Borders(1–4)` 逐边；`Weight` **只对 `Borders` 有效** |
| 颜色 | `Interior.Color` = 十进制 RGB；`ColorIndex` = 调色板 1–56 —— 语义不同 |
| 保存 / 关闭 | `Workbook.SaveAs(路径, 格式)` · `Workbook.Close(0)` = 不保存关闭 · `Quit` ≠ 释放对象 |
| 性能 | **区域一次设属性**；`AutoFit` 先 `Select` 那一行；批量写优先整块贴 |


> 函数组归属（哪族 FM 属哪个函数组）→ `file.md` §六。
