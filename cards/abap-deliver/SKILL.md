---
name: abap-deliver
description: 说「做完了 / 激活了 / 可以上生产了」之前走这一遍。用户问「能交了吗」「传请求号了吗」「上生产要准备什么」「还有没清的东西」时用。含传输、残留清理、证据与答复形状。单点改动或修一个错用 abap-object-edit；要审查结论用 abap-review。
block: abap
---

# 交付：四件一起满足才算完

## 1. 触发

- 任何「本轮工作要收尾」的时刻，尤其是要说「完成」之前。
- 也适用于用户直接问交付状态。
- 不适用：还在写、没到收尾 → 回对应的建设卡；只要一个数据答案 → `abap-verify-data`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **本轮碰过哪些对象** | 本会话里 `adt_object_create` / `write` / `patch` / `delete` 的调用记录（**只能来自工具调用，不能靠回想**） | 漏一个就是线上事故 |
| **对象该在哪个请求里** | `adt_transport get` / `adt_object_meta` 的包 | 交付了但传不走 |
| **系统处在什么模式** | `adt_system_info` / `adt_system_list` | 在 prd 上尝试写 = 被拒 + 浪费时间 |

## 3. 步骤（变更/交付按序，不跳步）

> 质量门：按 `knowledge/verify/quality-gates.md` 核 ATC / ABAP Unit / where-used / 授权 / 传输；未过项写阻塞。

1. **先列清单**：把本会话里建过、写过、改过、删过的对象全部列出来（名字 + 类型）。**只认调用记录，不靠回想。**
2. **逐个过「激活三连」**：先判草稿态 —— 以未激活清单为准；读 inactive 版本总会有内容，不能当「有草稿」的证据 → 有草稿就激活 → 读 active 版本，与你要交的那份逐项比对。写过却没激活的就在这一步补上 —— **没有钩子替你记这件事**。
3. **扫残留**：未激活清单里本轮**未激活的对象**一个都不许留（要么激活，要么删除）；DDIC 删除留下的工单行不算（`knowledge/verify/atlas-evidence.md` §一）。
4. **核归属**：看每个对象的包；可传输包的对象确认挂在**未释放、属主是你的 task（子任务）**里（以 `adt_transport action=preflight` 回包为准）。对象只落 task，父请求层不允许放对象；号能不能用只看**未释放** + **当前开发者自己的**，能用时没有子 task 就新建一个再写；请求层的行不是我们写的就不管，对象没挂任何未释放请求就问用户要不要新建 TR。
5. **看差量**：请求里的改动是否都属于本需求。
6. **清临时件**：本轮在 `$TMP` 建的一次性对象删净（应答 + 再读 404 + 目录表 0 行）。
7. **给答复**：结论 / 做了什么（每条带证据）/ 已验与未验分栏 / 需要用户定的事 / 下一步。
   - （有 abap-atlas 时：`adt_edit_review` · `adt_inactive_list` · `adt_object_activate` · `adt_object_read` · `adt_object_meta` · `adt_transport`）

## 4. 产物

按这个骨架给，五块缺一块就不算交：

```text
交付
| 对象 | 类型 | 包 | 任务号(父请求) | 激活 | 证据 |
|---|---|---|---|---|---|

已验：<每条一行证据>
未验：<缺什么才能验>
清理：<删了什么 + 再读 404>
需要你定：<选项 / 建议 / 影响面>
```

- 「已验」的每一条都要能指到一个工具名或一行回读，不能只写结论。

## 5. 完成判据

- 本轮写过的每个对象都**调用过激活**（或写入时带 `activate: true`），且 active 回读与提交内容一致。
- 测试 / 验证对象落在**指定的包与请求**里，名字带约定前缀；不建到默认包就算完事。
- `adt_inactive_list` 里没有本轮**未激活**的对象（DDIC 删除残留除外）。
- 请求里的对象与需求一一对应；没有夹带别人的改动。
- 本轮临时对象删净。
- 答复里没有「应该」「大概」「理论上」。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| 对象在 `$TMP` 但要交付 | 建到了本地包 | 要么重建成可传输包对象，要么说明「只在本机可用」 |
| 对象在可传输包但不在请求里 | 写入时没给 `transport` / 被自动登记到别的请求 | `adt_transport action=check` 里查，必要时 `adt_transport_write action=arm` 到正确请求 |
| `adt_transport action=diff_get` 里有不认识的改动 | 请求被多人共用 | 挑出来问用户，别一起传 |
| 释放请求报错 | 有对象未激活 / 有语法错 | 先激活；`adt_transport_write action=release` 前必须先 `adt_transport action=diff_get` |
| 释放被拒，回包点名 `allowReleaseTransport` 没开 | 配置里释放开关默认关 | 请用户开 `allowReleaseTransport`；不是权限问题，别重试 |
| 明明激活了，inactive 列表还有 | 同名对象有草稿版本 | 再激活一次吞掉草稿；不是重试报错 |
| 写完了但忘了激活，自己没发现 | 收工前没做「激活三连」（已无钩子记账） | 回到 §3 第 1–2 步：列清单 → 逐个激活 → 回读 active |
| 删了对象，搜索里还看得到 | 删除记在请求里，目录行随请求释放才消失 | 以「对象读不到」为删除判据；别去改目录行 |

## 7. 只读这几册

**必读**：`knowledge/deliver/deliver.md` · `knowledge/verify/atlas-evidence.md` · `knowledge/deliver/habits.md`（答复形状）· `knowledge/verify/quality-gates.md`（质量门）· `contracts/00-nonnegotiables.md` §4–§5。

**按需**：要按层放大验证范围时 → `knowledge/verify/proof-protocol.md`。
