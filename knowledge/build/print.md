# 表单渲染与打印

> 一句话：**两个必做 —— ① 生成模块名现取（`SSF_FUNCTION_MODULE_NAME`），不写死；② 打印控制逐项显式给，不靠用户缺省。**

## 一、渲染到 PDF 的五步

1. **取模块名**：`SSF_FUNCTION_MODULE_NAME`（exporting 表单名 → importing 模块名）。名字随激活变，**写死会在下次激活后失效**。
2. **动态调**：`CALL FUNCTION lv_fm PARAMETER-TABLE lt_param EXCEPTION-TABLE lt_exc`。接口里 `IOTYPE = 'T'` 的表参数行类型用 RTTS 建（`cl_abap_tabledescr=>create`），值用 `serialize` → `deserialize` 灌进去 —— 手搓结构类型必漏字段。
3. **`CONTROL_PARAMETERS` 三件起**：`NO_DIALOG = 'X'`（不起对话框）· `GETOTF = 'X'`（要 OTF、不打印）· `LANGU`（表单语言）。
4. **`OUTPUT_OPTIONS` 给全**：`TDIMMED` · `TDDELETE` · `TDNOPREV` · `TDNEWID` 各 `'X'`，再加 `USER_SETTINGS = 'X'`。
5. **OTF → PDF**：回传的 OTF 行表交 `CONVERT_OTF`（`FORMAT = 'PDF'`），拿 `BIN_FILESIZE` + 二进制行表；写盘或转 base64 都行。

## 二、`SSFCOMPOSER` 报错分诊

| 现象 | 真因 | 处置 |
|---|---|---|
| `SSFCOMPOSER/010` | 没有可用输出设备：没传 `DEVICE`，用户主数据也没有缺省设备 | 给该用户补缺省设备（§三），**不要**改成传 `DEVICE` |
| `SSFCOMPOSER/016` | `GETOTF` 的同时显式传了设备 | 去掉 `DEVICE` —— 取 OTF 时不接受指定设备 |
| `SSFCOMPOSER/160` | 传了 `NO_OPEN` | 去掉它，`NO_DIALOG` 已经够 |

⚠️ 这三条以**异常 / 短转储**形式回来，判据是 `EXCEPTION-TABLE` 里有没有行 —— 只看 `sy-subrc` 会漏。

## 三、缺省输出设备只能落在用户主数据

- 渲染链路取设备的地方是**用户主数据**（`USR01-SPLD`），不是调用参数。
- 补法：`BAPI_USER_CHANGE`（`DEFAULTS-SPLD = '<设备>'`，且 `DEFAULTSX-SPLD = 'X'`），改完回读 `USR01` 确认。
- ⚠️ 这是**改用户配置**：动之前问一句，验证完能还原就还原。

## 四、老接口不吃的三样

- **实参表不许 `WITH EMPTY KEY`** —— `CONVERT_OTF` / `BAPI_*` 这类 `FORM` 接口不兼容空主键实参，编不过。
- **必填参数漏一个就抛 `CX_SY_DYN_CALL_*`**：把「已给了哪些」记进一张哈希表再判，比逐个 `IF` 可靠。
- **异常文本要翻**：`MESSAGE ID sy-msgid TYPE 'I' NUMBER sy-msgno INTO lv_text`，别把消息号直接抛给使用者。

## 五、别做的事

- 不写死生成模块名 · 不在 `GETOTF` 时指定设备 · 不为「压弹窗」加 `NO_OPEN`。
- 别把要弹对话框的标准功能放后台：内部要传输请求时会弹选择 ⇒ 后台直接短转储；先把对象登记好再调。

## 六、先查系统上有没有现成表单

`STXFADM` 是 SmartForm 的抬头表，全部字段（8.16）：`VERSION` · `FORMNAME` · `FORMTYPE` · `FIRSTDATE` · `LASTDATE` · `FIRSTTIME` · `LASTTIME` · `FIRSTUSER` · `LASTUSER` · `DEVCLASS` · `MASTERLANG`。换版本用 `adt_ddic action=table_fields_get` 复核。

```abap
SELECT FORMNAME, FORMTYPE, DEVCLASS FROM STXFADM WHERE DEVCLASS LIKE 'Z%'   " 只找客户对象
  INTO TABLE @DATA(lt_forms) UP TO 50 ROWS.
```

- ⚠️ **`FORMCLASS` / `CAPTION` 不存在** —— 猜列名会回 `Unknown column name`；不确定就先查 `DD03L`。
- 没有现成表单 ⇒ **如实回报「本系统无可用表单」**，不要为凑完任务自己建一个 SmartForm。

## 七、五类非纯 ADT 产物：屏幕 / CUA / 文本池 / SmartForm / SMW0 MIME

这五类不是 `source/main` 那样的一篇源码，各有自己的通道（部分经 MCP 装在被管系统里的 ABAP 侧组件完成）：

| 产物 | 通道 |
|---|---|
| 屏幕 | `adt_screen action=list` / `read`；`adt_screen_write action=create` / `update`；`adt_screen_delete action=delete` |
| GUI 状态 / 标题（CUA） | `adt_gui_status action=list` / `read`；`adt_gui_status_write action=create` / `update` / `copy`；`adt_gui_status_delete action=delete` / `function_delete`；标题 `adt_gui_title` 读，`adt_gui_title_write` / `adt_gui_title_delete` 写删 |
| 文本元素 / 选择文本 / 列表标题 | `adt_ddic action=text_elements_get` 读；`adt_ddic_write action=text_elements_set` 写 |
| SmartForm 存取 | `adt_smartform action=xml_get` 读；`adt_smartform_write action=save` / `activate`；`adt_smartform_delete action=delete` |
| SMW0 MIME 对象（模板 / 附件） | `adt_smw0 action=info` / `action=download` 读；`adt_smw0_write action=upload` 建改；`adt_smw0_delete action=delete` 删 |

组件由 MCP 自己安装，不要手工建、也不要手工改。

**判据（一次调用可证伪）**：同一系统里读一个 Z 对象成立，而这五类调用全部失败 ⇒ 组件侧缺口，与你传的参数无关、与对象是否存在无关；只有某一个对象失败 ⇒ 那个对象的问题，按失败信息处理。

**处置**：如实报「环境缺口 + 缺的是哪一类产物」给用户，组件补齐后重试同一次调用。禁止这时去自建一个 SmartForm、或改流逻辑绕开 —— 环境缺口不能改成代码负担。受管系统不可写时这类产物做不了，同样如实回报。

## 八、表单本身的存取走 `adt_smartform`

| 动作 | 得到什么 | 注意 |
|---|---|---|
| `adt_smartform action=function_module_get` | 生成的打印函数模块名 | 每次激活会变 ⇒ 运行时仍用 `SSF_FUNCTION_MODULE_NAME` 现取，不写死 |
| `adt_smartform action=xml_get` | 整个表单的 Form Builder XML（分页读） | 这是**读**；改表单要读全文再整体写回 |
| `adt_smartform_write action=save` | 把 XML 导入 `$TMP` 里的 Z/Y 表单 | 只碰本地包；已存在于其他包的表单直接拒；覆盖已有表单要确认 |
| `adt_smartform_delete action=delete` | 删除 `$TMP` 表单 | 要先确认；且先 `adt_smartform action=function_module_get` 确认是哪一个 |

- ⚠️ 生成的 FM（`/1BCDWB/SF…`）**不是可读的 ADT 源码资源**：`adt_object_read` 读它没有意义，不要试。
- ⚠️ **本包不产 PDF**：把表单渲染成 PDF 是运行期的事（`CONVERT_OTF`），不是仓库操作。要在 SAP 里真跑一次，就把结果当「运行证据」；本地文件不能证明表单已生效。

## 九、显示项缺失（条码 / 二维码 / 图片）跨系统排查

> 判据一句：**表单、样式、SE73 条码类型是三个独立配置源；缺哪一层补哪一层，不改表单。**

**定位链**（上一步拿到的名字交给下一步；tcode 不是仓库对象，不拿去搜对象名）：

1. tcode → 程序：`TSTC`（`TCODE` → `PGMNA`）；只有中文名时搜 `TSTCT` 的 `TTEXT`。用户给的映射先核对，不一致先回报再继续。
2. 程序 → 表单：在程序源码里搜 `SSF_FUNCTION_MODULE_NAME` / `FORMNAME`。
3. 表单 → 样式：表单 XML 里的 `STDSTYLE` / `STYLE_NAME`。
4. 样式 → 条码类型：Smart Style 的**字符格式**（`SSFSTRINGS`）带 `TDBARCODE`；段落（`SSFPARAS`）不带。表单文本 `<TDLINE>` 里的 `<XX>`（如 `<T2>`）是字符格式名，`TDFORMAT` 是段落格式。
5. 位置：文本节点 `OUTATTR` 的 `T_LINENR`（行）/ `T_CELLNR`（列）。

**SE73 条码类型在两张跨 client 表**（`CONTFLAG = 'E'`，可传输）：`TFO05`（`TDBARCODE` · `TDTEXT` · `TDBCMINC` · `TDBCMAXC` · `TDBCSIZE` / `TDBCHEIGT` + 单位 · `TDBARCROT` · `TDBARCTYPE` · `TDBARCAUX`）与 `TFO06`（按设备类型的前后缀）。`TDBARCTYPE` 认条码族：`BRLC` = Code 128（一维），`BRLQ` = QR —— 用户说的「二维码」先看这一列再认定。

**对比顺序（命中即停，先便宜后贵）**：

| 比什么 | 看哪里 |
|---|---|
| 条码类型有无 | `TFO05` / `TFO06` 两边各一条 SELECT |
| 表单抬头 | `STXFADM`：`LASTUSER` · `LASTDATE` · `DEVCLASS` · `MASTERLANG` |
| 表单指纹 | `STXFCONT`：`SRTF2` 行数 + 末行 `CLUSTR` 长度（不读 XML 就判同不同） |
| 样式 | `adt_smartform action=style_get` |
| 原传输请求 | `E071K`（`OBJNAME = 'TFO05'` + `TABKEY`）；`E070` 的 `TARSYSTEM` 看目标系统 |

表单 XML 只在指纹不同、或已定位到节点时才读：`adt_smartform action=xml_get` 分页要多次调用，先只取头一段读 `HEADER` 与样式名，再只取要的那段，不整份拼装。

**处置**：SE73 里照源系统的行补建缺的条码类型，或把原传输请求带过来；补完重新激活生成表单（`adt_smartform action=function_module_get` 无 FM ⇒ 表单未生成，先激活生成）。表单与样式不动 —— 引用的名字没变。
