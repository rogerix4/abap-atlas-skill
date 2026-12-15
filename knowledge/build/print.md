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
