---
name: abap-form-output
description: 打印 / 渲染表单 —— SmartForm / SAPscript / Adobe form 输出到 PDF 或 spool。用户说「打印这个单据」「生成 PDF」「套表单输出」「做个打印程序」时用。含渲染取数与报错分诊。导出 Excel / CSV 用 abap-file-io；屏幕上的列表用 abap-report。
block: abap
---

# 表单输出：先有可渲染的函数，再有打印程序

## 1. 触发

- 要出**可打印件**（PDF / spool），不是屏幕列表。
- 不适用：只是屏幕列表 → `abap-report`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **表单类型** | SmartForm / SAPscript / Adobe | 三种取数接口不同 |
| **表单名与打印程序名** | 命名流程；表单放哪个包 | 建错包 ⇒ 传输带不走 |
| **输出目标** | 前台预览 / spool / PDF 落盘 / 邮件 | 决定调用参数与权限 |

## 3. 步骤（变更/交付按序，不跳步）

1. **确认可渲染**：拿表单名 × 语言调 `SSF_FUNCTION_MODULE_NAME` 取函数名（不是硬编码函数名）。
2. **建 / 改表单**：
   - SmartForm：先读现有 XML；写只在 `$TMP` 的 `Z`/`Y` 表单上可行，且拒绝覆盖非本地表单。
   - SAPscript / Adobe：本包无写通道 ⇒ 读现状就行，改动让用户在 ADT / 事务里做，你在程序侧适配。
3. **写打印程序**：取数 → 组 `SSF` 接口结构 → 调用生成的函数 → 处理输出参数（`job_output_info`）。
4. **前台预览 / 后台 spool**：`spool` 用 `PRINT_PARAMETERS`；PDF 落盘用 `SSFCOMPOSER` 转换。
5. **写入 → 检查 → 激活 → 回读**（同 `abap-object-build`）。

## 4. 产物

- 可执行的打印程序（激活）。
- 表单名 / 语言 / 生成的函数名 / 输出方式。
- 一次真实渲染的产物位置（spool 号或 PDF 路径）。

## 5. 完成判据

- 函数名是 `SSF_FUNCTION_MODULE_NAME` 取的，不是猜的。
- 缺省输出设备只能落在用户主数据（不要写死设备）。
- 一次真实渲染成功，产物能打开。
- 表单与程序的包 / 请求号一致，能一起传走。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `SSFCOMPOSER` 报错 | 输出参数不全 / 设备不对 / 字体缺失 | 按报错补参数；先落 spool 再转 PDF |
| 打印出空页 | 接口结构没赋值 / 循环次数 0 | 先证明取数有行（`abap-verify-data`） |
| `表单 <X> 不存在` | 名字或语言不对 | 用 `SSF_FUNCTION_MODULE_NAME` 并指定语言 |
| 后台无输出 | 前台函数或设备不可用 | 走 spool，不直接开预览 |
| 条码 / 二维码 / 图片打不出来 | SE73 条码类型（`TFO05`）缺项，或样式 `TDBARCODE` 指向的名字不存在 | SE73 补条码类型 / 带传输请求；补完重新激活生成表单（`knowledge/build/print.md` §九） |

## 7. 只读这几册

**必读**：`knowledge/build/print.md` · `knowledge/build/messages.md`（输出提示）。

**按需**：同时要屏幕列表时再读 `knowledge/build/alv-salv.md`。
