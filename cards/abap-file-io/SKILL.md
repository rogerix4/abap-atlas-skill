---
name: abap-file-io
description: 文件与 Excel / CSV 的读写 —— 上传下载、把查询结果导出、按模板生成 Excel、读用户传的模板、后台作业里的文件限制。用户说「导出到 Excel」「导入这个表」「生成个 csv」「读我上传的文件」时用。从零建一张报表走 abap-report。
block: abap
---

# 文件与 Excel：先判在哪一侧，再选通道

## 1. 触发

- 需求里出现「导入 / 导出 / 上传 / 下载 / 附件 / 模板」。
- 不适用：只把 ALV 结果给用户看 → `abap-report`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **服务端还是前端** | 谁发起、跑在前台还是后台 | 后台用前端函数 = 直接不可用 |
| **格式** | `.xlsx`（新）/ `.xls`（老）/ `.csv` / 纯文本 | 拿 `xlsx` 的类去读 `xls` 必然失败 |
| **文件在哪落地** | 应用服务器路径 / 用户本机 / 内容仓库（SMW0） | 路径写死 ⇒ 换系统就断 |

## 3. 步骤（变更/交付按序，不跳步）

1. **判侧**：前台交互 → 前端文件对话框；后台 / 无人值守 → 应用服务器目录或 SMW0 模板。
2. **选格式**：
   - **读 Excel（导入）按这个顺序挑**：`CL_FDT_XL_SPREADSHEET`（`.xlsx` 首选）→ `ALSM_EXCEL_TO_INTERNAL_TABLE`（旧 `.xls`）→ 系统里已有的 `ZALSM_EXCEL_TO_INTERNAL_TABLE`（没有就跳过，别自己建）→ 系统里已装好的 abap2xlsx（`ZCL_EXCEL_READER_2007`）→ **都不行、或单元格格式很复杂才用 OLE**；**先用 `adt_search` 确认在不在**，明细在 `knowledge/build/file-excel.md` §二。
   - 生成 `.xlsx`：`CL_XLSX_DOCUMENT` / `xco_cp_xlsx` 写访问链（先查系统里有没有这套类）。
   - `.csv`：自己拼分隔符 + 引号转义；注意 `;` 与 `,` 与本地化小数点。
3. **模板场景**：模板放 SMW0（与调用程序同名，多份加 `a`–`z`），运行时不改模 板文件本身；系统里模板的读取、上传与删除走 `adt_smw0` / `adt_smw0_write` / `adt_smw0_delete`（参数先问 `adt_help`），可传输包要带传输请求。
4. **落盘路径**：应用服务器用 `PARAMETER` 或自定义表配；本机路径运行时取（`file_save_dialog` 的 `fullpath`），**不写字面量**。
5. **写代码 → 检查 → 激活 → 回读**（同 `abap-object-build` 的第 4–8 步）。

## 4. 产物

- 读 / 写文件的实现 + 路径来源说明。
- 失败时的用户可见提示（文件不存在 / 格式不对 / 无权限）。

## 5. 完成判据

- 后台运行路径可用（没有前台专属函数）。
- 没有把路径、文件名写死在代码里。
- 大文件流式处理（不把整个文件读进一个巨大字符串）。
- 读入的表按模板列顺序映射，不按列名猜。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| 后台跑报 `CALL_FUNCTION_NOT_REMOTE` / 对话框不可用 | 用了前台专属函数 | 换服务端通道 |
| `OPEN DATASET` 权限失败 | 应用服务器目录无权限 | 换目录或让 BASIS 开权限；不改成前端绕 |
| Excel 读出乱码 | 编码（UTF-8 vs 本地码页） | 明确编码；CSV 写 BOM |
| `xls` 读成空 | 用了 xlsx 的类 | 按格式选类或统一要求 xlsx |
| 导出 0 行 | 取数口径或选择屏没生效 | 先用 `abap-verify-data` 证明取数对 |

## 7. 只读这几册

**必读**：`knowledge/build/file.md` · `knowledge/build/file-excel.md`（Excel / OLE）· `knowledge/build/conversion.md`（单位 / 金额转换）。
