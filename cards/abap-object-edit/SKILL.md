---
name: abap-object-edit
description: 改一个已存在的 ABAP 对象（程序 / 类 / 接口 / 函数模块 / Include / 表结构等）。用户说「老程序加个字段」「改个逻辑」「修个 bug」「这段代码改一下」「加个校验」时用。改的是存量：先读再改、只动该动的行；从零建对象用 abap-object-build。
block: abap
---

# 改存量：先读，再最小改动，再激活回读

## 1. 触发

- 目标对象**已经存在**，要改它的源码或结构。
- 不适用：新建 → `abap-object-build`；只查数据 → `abap-verify-data`；标准功能不够用 → `abap-enhancement`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **改哪个系统、能不能写** | `adt_system_list` + 系统模式；写操作点名系统并确认可写 | 以为在 DEV，实际连到只读系统或别处 |
| **当前活跃版长什么样** | `adt_object_bundle`（元数据 + 源码 + 大纲 + 草稿态） | 按记忆改 ⇒ 覆盖别人的改动 |
| **这次只改哪几处** | 用户描述 / 报错原文 / 需求条目 | 顺手重构 = 返工来源 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判语言版本与 Clean Core 扩展层级；ABAP Cloud 下不得写受限语法。

0. **先定 task（传输预检）**：`adt_transport action=preflight` —— 回包是第四个事实；能直接用就照回包给 task，否则按回包提示走（字段与错误以工具说明为准）。规则 ：**本轮对象只记在子任务 task，父请求层禁止放对象**；号能不能用只看**未释放** + **当前开发者自己的**，能用就看有没有当前 user 的未释放子 task（有直接用，没有就新建一个再写）。
   - 回包已给出本人未释放 task ⇒ 直接用，不问、不新建。
   - 没挂在任何未释放请求（哪怕系统里有别的未释放请求）、或不存在 ⇒ **问用户要不要新建 TR**；没问过不许挂到已有请求上（每个修改需求独立）。
   - 挂在别人名下 ⇒ 按 `knowledge/intake/dev-process.md` §六 的问题清单问用户后决定（要同意才写别人名下）；`$TMP` 仅测试。
   - 现有请求层挂靠（历史/他人）只当事实报出，不清理、不挪、不因此停下。
   - 写后核归属：可传输对象须在未释放 task 里（工具回读/回包为准）；不自动制造第二个请求、不静默写他人、不替用户释放。
1. **读现状**：拿到当前活跃版（元数据 + 源码 + 大纲 + 草稿态）。有未激活草稿时先问清楚：是别人的半成品，还是上一轮的。
   - 本地另存的那份**不是真源**：写之前以读回的活跃版为准（或先比哈希）。文件被撤销 / 被别人改过时，按旧副本整份写 = 覆盖别人的改动。
2. **定改法与写前 lint**：
   - 局部改（一行、一个条件、一个方法体）→ 按行区间或文本替换，改完回读一次。
   - 大段重写 → 整份写，大文件可以从本地文件读。
   - **写前必跑本地 lint**：把完整目标源码保存到临时文件，在包根执行 `node tools/lint.mjs <文件> --warn-as-error`；0 error 才允许 `adt_object_write` / `adt_object_patch`，答复里带这条 lint 证据。命中标准表直写等红线时改走标准接口，不用写入工具绕过去。
3. **批量写 → 检查 → 单次激活**：
   - 多处改动先用 `adt_object_patch` / `adt_object_write` 的 `activate: false` 批量写入未激活草稿；不要每改一处就激活。
   - 全部写完后 `adt_object_check` 零错误，再**单次** `adt_object_activate`；类的主源码**保存即活跃**，写完读 `active` 就是新的；类的 include 不随保存生效 —— `testclasses` 写完不激活，跑单测只会报「没有测试」。
4. **回读与验证**：读 `active` 版本，与本地归一换行后比对；接口 / BAPI / BDT / 批量导入类改动还要补接口语义证据与一次运行验证，不能运行就写明「未验 + 阻塞原因」。
5. **存量照原样**：不顺手统一风格、大小写、缩进，不动无关行。
   - 发现无关缺陷（老条件写反了、判断颠倒）：**报告，不顺手改** —— 列进答复的「需要你定」，改了就是本轮无授权的范围扩张。
   - （有 abap-atlas 时：`adt_object_bundle` · `adt_object_patch` · `adt_object_write` · `adt_object_check` · `adt_object_activate` · `adt_object_read`）

## 4. 产物

按这个骨架给：

```text
改动点
1. <文件 / 方法 / 行> — 改了什么 — 回读证据（active 版的哪一行）

受影响调用方（改了接口或表结构时必须列）
- <对象> ← 用 where-used 查出来的引用
```

- 每一点都要能对上 active 版的某一行；对不上就是没改上去。
- 改了签名 / 表结构却不列调用方 = 没交完。

## 5. 完成判据

- 活跃版内容 = 本地那份（哈希或逐行 diff 为空）。
- `adt_object_check` 零错误（Include 除外，见 §6）。
- `adt_inactive_list` 里没有它。
- 没改的面：`adt_diff`（active vs inactive）只显示你打算改的那些行。
- 改了接口 / BAPI / BDT / 批量导入类行为时，附接口语义证据与运行验证结果；没跑就写「未验 + 原因」，不得写成已通过。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| Include 检查永远报「程序类型是 INCLUDE」 | 检查工具不按 Include 判 | 由主程序编译覆盖；别为它改代码 |
| `User X is currently editing` | 真有编辑锁，或上一次写入后同侧仍持锁 | `adt_lock probe`；等一拍再激活；不删锁 |
| `CTS_WBO_API 020`：对象已在用户 … 的请求 `<X>` 中锁定 | 写传的号不是它已记在的那个 | **这次写入没落地**（回包写明没存什么）。处置：① 属主是你 ⇒ 按 `adt_transport action=preflight` 回包给的 task 再写一次；② 属主不是你 ⇒ 先问用户，同意后按回包说的加确认再写；③ 要换请求只能先 `adt_transport_write action=release`（释放不可逆，会把 `<X>` 里**所有**东西一起运走） |
| 你正准备为已锁定对象新建请求 | 新建的请求**装不进去**它 | 停：对象只落 task，用 `adt_transport action=preflight` 拿它已记在的 task（属主不是你 ⇒ 先问人）；换请求/换任务先问人（释放不可逆） |
| 改一行却显示整篇 diff | 换行 / 编码差异 | 归一 CRLF→LF、去末尾空行再比 |
| 只改一个字段，别的字段却被改了 | 更新工具把没给的字段写成默认值（7.50 事务码实测：程序被扔到 `$TMP`） | 改前读原行；改后回读整份，核未提到的字段没变 |
| `maximum line length` / `超过 255` | 单行超长 | 拆行，不改语义 |

## 7. 只读这几册

**必读**：`knowledge/build/abap-style.md`（存量照原样 / 注释与变更标记）· `knowledge/verify/atlas-evidence.md`（怎么证明改上去了）· `knowledge/build/sql.md`（老 SQL 别顺手改）· `knowledge/intake/platform-gate.md`（语言版本 / Clean Core）。

**按需**（只在改到对应代码结构时读，别通读）：`knowledge/build/exceptions.md`（异常）· `knowledge/build/string.md`（字符串）· `knowledge/build/subroutine.md`（`FORM` / `PERFORM`）· `knowledge/build/itab.md`（内表 / 分组 / 排序）· `knowledge/verify/proof-protocol.md`（单点 → 单测 → 全量的取证顺序）。
