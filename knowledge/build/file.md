# 文件读写：服务端 · 前端

> 一句话：**先判文件在哪（决定用哪套 API），再写对 `MODE` + `ACCESS` + 编码，写完收尾，最后用异常核而不是 `sy-subrc`。**
> Excel / OLE 另开一册（先问能不能不用 OLE）→ `file-excel.md`。
> ALV 导出 → `knowledge/build/alv-common.md`（选路与公共坑）与 `knowledge/build/alv-salv.md`；打印 → SAPscript / SmartForm / Adobe Form。

## 一、文件在哪

| 位置 | 用什么 | 需要什么权限 |
|---|---|---|
| **应用服务器**（`AL11` 可见） | `OPEN DATASET` / `TRANSFER` / `CLOSE DATASET` | SAP 用户要有 `S_DATASET`；目录要在 `DIR_*` 参数范围内 |
| **用户 PC（前端）** | `GUI_UPLOAD` / `GUI_DOWNLOAD` | 用户自己 PC 的权限 |
| 模板 / 二进制资源 | 先传进系统（SMW0 / `WWWPARAMS`），代码按名取 | — |
| **外部主机（FTP）** | FTP 函数组 | 主机账号 + 网络可达 |
| **SAP 文档库（DMS）** | `BAPI_DOCUMENT_CHECKIN2` | DMS 业务对象权限 |

- **模板 / 二进制资源的存取**：SMW0 的 MIME 对象（`RELID = 'MI'`）在系统里对应 `WWWPARAMS` + `WWWDATA`；经 MCP 维护时读用 `adt_smw0`（`action=info` / `action=download`），建改用 `adt_smw0_write`（`action=upload`），删用 `adt_smw0_delete`（`action=delete`），参数与取值问 `adt_help`。可传输包的写入/删除要带**子任务 task 号**（对象只记在 task，父请求层禁止放对象，传请求号时工具按回包解析/拒绝）；可传输对象的 `TADIR` / `E071` 在请求释放前仍保留，按工具回包核对。

⚠️ **后台作业里不能读写前端**（`sy-batch = 'X'` 时没有 SAP GUI）⇒ 后台一律走服务端文件或 spool。

## 二、服务端七条语句与必输项

`OPEN` · `TRANSFER` · `READ` · `CLOSE` · `DELETE` · `GET` · `TRUNCATE DATASET`。

- ⚠️ **`MODE` 与 `ACCESS` 都是必输项**。
- ⚠️ **`MESSAGE` 总要写**（不写有语法检查警告）：`OPEN DATASET dset FOR OUTPUT IN BINARY MODE MESSAGE FINAL(msg).`；出错时消息只在 trace level ≥ 2 才进 developer trace。

| `MODE` | 用在哪 |
|---|---|
| `IN BINARY MODE` | 内容**原样**进出（UTF-16 文件只能这样开） |
| `IN TEXT MODE encoding [ linefeed ]` | 只有字符型数据对象能读写；默认追加平台行结束标记 |
| `IN LEGACY BINARY / LEGACY TEXT MODE` | 与非 Unicode 系统交换；**字节序或代码页必须显式给** |

⚠️ `LEGACY` 下扁平字符字段写入字节数 = 源字段字符数 ⇒ **东亚文字会被破坏**。

| `ACCESS` | 文件不存在 | 指针 | 备注 |
|---|---|---|---|
| `FOR INPUT` | `sy-subrc = 8` | 起点 | 不能写 |
| `FOR OUTPUT` | 新建 | — | ⚠️ **已存在 ⇒ 内容被删** |
| `FOR APPENDING` | 新建 | 末尾 | ⚠️ 对它 `READ` 返回 `sy-subrc = 4` |
| `FOR UPDATE` | **不打开**、`sy-subrc = 8` | 起点 | 改动已有内容 |

- **定位**：`AT POSITION pos` 单位字节、起点 `0`；文件尾用 `SET DATASET … POSITION END OF FILE`；文件 > 2 GB 时位置别用 `i`。
- **行结束**：写 `WITH { NATIVE | UNIX | WINDOWS | SMART } LINEFEED`，**用 `SMART`**；不写时的回落规则很绕 ⇒ 要可控就自己写明。
- ⚠️ **`TRANSFER` 的操作数必须是数据对象**：直接写字符串模板 `TRANSFER |…| TO ...` 编译报 `Field "|" is unknown` ⇒ 先赋给 `TYPE string` 的变量再 `TRANSFER`。
- **编码**：`ENCODING DEFAULT` **等同 `UTF-8`**；`SKIPPING BYTE-ORDER MARK` 只能配 `FOR INPUT/UPDATE`，`WITH BYTE-ORDER MARK` 只能配 `FOR OUTPUT`。判是不是 UTF-8 用 `CL_ABAP_FILE_UTILITIES=>CHECK_UTF8`。

## 三、错误处理与坑

| 附加项 | 作用 | 限制 |
|---|---|---|
| `IGNORING CONVERSION ERRORS` | 压掉 `CX_SY_CONVERSION_CODEPAGE` | 文本 / legacy 文本 / legacy 二进制；**二进制不行** |
| `REPLACEMENT CHARACTER rc` | 转不了的字符用替换字符（默认 `#`） | 二进制不行；**被替换过仍会抛**，除非同时压掉 |

1. ⚠️ **`GET` / `SET` / `TRUNCATE` 恒把 `sy-subrc` 置 0** ⇒ 用 `TRY … CATCH` 判；判「文件是否已打开」可 `CATCH cx_sy_file_open_mode`。
2. **`TRUNCATE`** 要求已按写 / 追加 / 修改打开、且不能用 `FILTER`；新尾之后内容丢弃、加长用十六进制 `0` 填充；**不改变指针位置**。
3. **`FILTER opcom`** 只在宿主支持管道时可用：管道只存在于当前工作进程，进程一换就 `CX_SY_PIPE_REOPEN`；不能与 `AT POSITION` 同用、不能配 `FOR UPDATE`；⚠️ `opcom` 来自程序外部 = **命令注入风险**，非文件类命令改用 `SXPG`。
4. ⚠️ **`ENCODING` 不给 ⇒ 中文乱码**（「导出文件打不开」最常见的一类）。
5. ⚠️ **忘 `CLOSE DATASET`** ⇒ 句柄泄漏，同程序再开同名文件会失败。
6. ⚠️ **CSV 不能按逗号 `SPLIT`** —— 字段里允许引号包裹的逗号、转义引号、换行 ⇒ 静默错位。要么写带引号状态机的解析，要么确认上传方保证「无引号、无字段内换行」。
7. **路径统一用 `/`**；别硬编码盘符；别拿用户输入直接拼路径（目录穿越）。报错很含糊时先查 `DIR_*` 与授权。

## 四、前端两件套

```abap
CALL FUNCTION 'GUI_DOWNLOAD'
  EXPORTING filename = lv_path
            filetype = 'ASC'        " ASC=文本 / BIN=二进制 / DAT=制表符分隔
            codepage = '4110'       " UTF-8；⚠️ 不给反而容易乱码
  TABLES    data_tab = lt_raw
  EXCEPTIONS file_write_error = 1 OTHERS = 2.
```

- **让用户自己选路径**：`cl_gui_frontend_services=>file_save_dialog( )` / `file_open_dialog( )`；要「读的文件全路径」用 `GUI_FILE_LOAD_DIALOG`（`WS_FILENAME_GET` 已过时）。
- ⚠️ **`GUI_DOWNLOAD` 写的是文本 / 二进制，不是 Excel 格式** —— 当 `.xlsx` 用会让用户看到乱码（真 Excel → `file-excel.md`）。
- ⚠️ 前端每批都要往返 ⇒ 大批量先想清楚是否该放服务端。

## 五、服务端目录从哪来（别硬编码盘符）

**规范用法**

```abap
CALL 'C_SAPGPARAM' ID 'NAME' FIELD 'DIR_HOME' ID 'VALUE' FIELD lv_dir.
```

- 目录**运行时取**；路径用 `/` 分隔。
- 拿到目录后按「可写」三连验：`OPEN … FOR OUTPUT` → `TRANSFER` → `CLOSE` → 再 `FOR INPUT` 读回，行数与内容一致。

**禁止用法**

- 禁止写死盘符 / 绝对路径。
- 禁止把用户输入直接拼进路径（目录穿越）。
- 禁止拿 `TPF02` / `TPF01` 当目录来源 —— 取目录只认 `C_SAPGPARAM`。
- 无 SAP GUI 的场景（后台 / 无前端会话）只能走应用服务器文件或 spool —— 前端两件套一律不碰。
- **后台真跑不了时**（没有提交作业 / 读 spool 的通道）：用静态证据顶替 —— 源码里无 `cl_gui_*` / `GUI_DOWNLOAD` / OLE / `CALL TRANSACTION`，且明细预览已被 `IF sy-batch IS INITIAL.` 分流 —— 并在答复里**明写这是未验项**。


> Excel：需求判断、实现选择、套模板导出、老 `.xls` FM 边界、OLE 写法与释放 → `file-excel.md`。

## 六、标准对象与函数组归属

| 函数模块 / 类 | 函数组 | 说明 |
|---|---|---|
| `GUI_DOWNLOAD` / `GUI_UPLOAD` / `GUI_FILE_LOAD_DIALOG` | `SAPLSFES` | 前端三件套 |
| `ALSM_EXCEL_TO_INTERNAL_TABLE` | `SAPLALSMEX` | OLE 系读 `.xls` |
| `TEXT_CONVERT_XLS_TO_SAP` / `SAP_CONVERT_TO_XLS_FORMAT` | `SAPLTRUX` | TRUX 系，**与上面不是一套实现** |
| `CL_ABAP_FILE_UTILITIES` | 类 | `CHECK_UTF8` / 造带 BOM 的 UTF-8 文件 |
| `CL_XLSX_DOCUMENT` + `CL_XLSX_*PART` | 类 | **存在** ⇒ 服务端生成 XLSX 有标准类（可后台） |
| `CL_FDT_XL_SPREADSHEET` | 类 | **存在** ⇒ 读 `.xlsx` 有标准类 |
