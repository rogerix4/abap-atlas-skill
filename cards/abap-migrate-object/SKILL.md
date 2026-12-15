---
name: abap-migrate-object
description: 把一个对象搬到另一套系统，或照老程序复刻一套新的（复制程序改名 / 跨系统迁移 / 老程序重建）。用户说「照这个再做一个」「从别的系统搬过来」「把这套逻辑复制过来」时用。含依赖顺序与差异核对。从零建新对象用 abap-object-build；只改现有对象用 abap-object-edit。
block: abap
---

# 迁移 / 复刻：先摸依赖，再搬，再逐项核对

## 1. 触发

- 同一套逻辑要出现在另一个系统或另一个名字下。
- 不适用：改本系统里的一个对象 → `abap-object-edit`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **源与目标是哪两套系统** | `adt_system_list` | 从 A 读、往 B 写，写错方向 |
| **依赖闭包** | `adt_where_used`（谁引用它）+ 源码里的 `TYPE` / `CALL FUNCTION` / `INCLUDE`；**再加两样不在源码里的**：GUI 状态（CUA）与文本元素 | 漏依赖 ⇒ 目标上激活报 `Type unknown`；漏 CUA / 文本元素 ⇒ 激活全绿但按钮全无、屏上 `?...` |
| **目标上的名字** | 命名流程 + 目标系统查重 | 目标已有同名 ⇒ 冲突 |

## 3. 步骤（变更/交付按序，不跳步）

1. **读源**：先确认源系统与对象名（未点名先问用户）；对象检索按 `contracts/00-nonnegotiables.md` §3。确认后只看**活跃版**，草稿不算；大对象分页读全。
2. **列依赖**：上游看谁引用它；下游在源码里搜 `TYPES` / `TYPE` / `CALL FUNCTION` / `INCLUDE` / `PERFORM`；再补两样**源码里没有**的：本程序自己的 CUA 状态（`adt_gui_status action=list`）与文本元素（`adt_ddic action=text_elements_get`）。
3. **定顺序**：域 → 数据元素 → 表 / 结构 → 类 / 接口 → 程序。子先父后建，父先子后删。
4. **在目标系统查重与确认名字**：按类型查占用；名字撞了就停下问用户。
5. **逐件搬源码**：建、写、检查、激活四步走完一个再下一个；源文件大时从本地文件读。
6. **搬源码之外的三样**（漏了就是「激活成功、功能全无」）：
   - **GUI 状态 / 标题**：CUA 不在 `source/main` 里。`adt_gui_status action=list` 为空 ⇒ 从源系统同族程序 `adt_gui_status_write action=copy` 整份复制（功能码 + 功能键一起过来，最稳），或按清单 `adt_gui_status_write action=create`。`SET PF-STATUS` 指向的名字在目标不存在 = 运行时 *Undefined GUI status*，按钮零提示消失。
   - **文本元素 / 选择文本**：`adt_ddic action=text_elements_get` 读源 → `adt_ddic_write action=text_elements_set` 写目标。选择文本要在**程序激活后**写（条目由激活生成），没写就显示 `?...`。
   - **包与请求**：目标对象的包在写入时就定，事后挪包会连带搬所有权。
7. **逐项核差异**：源与目标的活跃版做比对。**等价判据用回包里的哈希**：写工具回的 `sha256` 与读回值一致 ⇒ 逐字节一致。⚠️ **别拿本地文件哈希直接比**：BOM / 换行 / 编码各算各的，同一份源码也会「不等」；要么用回包值比，要么两边文本归一换行后逐行 diff。
8. **跑一次**：目标系统上真跑或单测，证明行为等价。
   - **先问用户业务数据在哪**：同一 system id 下不同 client 的数据可以完全不同（ADT 连的那个常常是空的）。问清 client / 有没有测试或只读环境；`adt_system_list` 里已有该 client 的条目就用它，没有就让用户提供连接，**不自己改配置、不凭空造条目**。
   - 拿不到数据时做**代码层核对**（谓词与字段表示、值域与检查表、驱动集空转、联接唯一性）→ `knowledge/verify/atlas-evidence.md` §四.4；结论写「行数未验」，不写「等价」。
   - （有 abap-atlas 时：`adt_object_read` · `adt_where_used` · `adt_object_create` · `adt_object_write` · `adt_object_check` · `adt_object_activate` · `adt_gui_status` · `adt_ddic`）

## 4. 产物

- 依赖清单与迁移顺序。
- 每件的目标系统激活状态 + 回读证据。
- **源码之外三样的回读**：CUA 状态名（`adt_gui_status action=read`）· 选择文本（不是 `?...`）· 包与请求号。
- 源 vs 目标的差异清单（期望：只有名字）。

## 5. 完成判据

- 目标系统上每个对象都活跃。
- **源码之外的三样都到位**：GUI 状态非空（`adt_gui_status action=list`）、选择文本不是 `?...`、对象在对的包与请求里。
- 差异清单里没有**逻辑**差异，只有名字 / 包 / 传输相关差异。
- 目标系统上跑通一次（**注明跑在哪个 client**）。
- 目标系统的命名与项目层规则一致（不是把源系统的名字原样搬过去）。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| 激活报 `Type "<X>" is unknown` | 依赖没搬或没激活 | 回到依赖清单，先搬依赖 |
| 激活成功、按钮全无 / 运行时 *Undefined GUI status* | CUA 不在源码里，没搬 | `adt_gui_status_write action=copy` 从源系统同族程序整份复制；再 `adt_gui_status action=read` 核功能码与功能键 |
| 选择屏文字显示 `?...` | 文本元素没搬，或搬在激活之前 | 激活后 `adt_ddic_write action=text_elements_set` 写 selections |
| 目标系统里同一个查询 0 行 | 数据在另一个 client（或目标确实没数） | 按红线 §3 三步分诊：换谓词 → 换 client → 才判环境 |
| 源里用了目标没有的函数模块 / 类 | 两套系统版本或插件不同 | 明说差异；不要伪造同名对象 |
| 名字在目标被占 | 目标已有同名 | 停下问：换名 / 就是要改它 / 放弃 |
| 搬过去行为不同 | 配置 / 自定义表 / 编号范围不同 | 列配置差异，交给用户决定是否同步 |
| 源码里硬编码了源系统的常量 | 迁移前就没抽象 | 先抽成参数或配置，再搬 |
| 源上只是警告，目标激活报错 | 两套 release 严格度不同（7.50 警告、8.16 报错） | 按目标 release 修类型 / 列序，把差异写进差异清单，不原样硬搬 |
| 同名程序的文本池，目标侧 selections / headings 有内容而源侧为空 | 8.16 激活会为选择屏生成文本池条目，7.50 不生成（实测同名、同源码） | 按**内容**比文本元素，不按「有没有这个文件」判漏搬；要一致就把源侧真正维护的条目抄过去 |

## 7. 只读这几册

**必读**：`knowledge/intake/dev-process.md`（需求边界与最小实现）· `knowledge/deliver/deliver.md` · `knowledge/build/abap-style.md`（存量照原样）· `knowledge/verify/proof-protocol.md`（两套系统分别取证）。
