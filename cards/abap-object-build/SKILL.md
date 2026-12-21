---
name: abap-object-build
description: 新建 ABAP 仓库对象并让它真正可用（程序 / Include / 类 / 接口 / 异常类 / 测试类 / 函数组 / 函数模块 / 透明表 / 结构 / DDIC 视图 / 数据元素 / 域 / 表类型 / 类型组 / 锁对象 / 搜索帮助 / 消息类 / 包）。用户说「建个类」「建张表」「加个数据元素」「做个函数模块」「建个表类型」「建个消息类」时用。只管把对象建出来并激活；写业务代码用 abap-report / abap-object-edit，建视图用 cds-model，建服务用 rap-service。
block: abap
---

# 建对象：先定名，再建壳，再写，再激活

## 1. 触发

- 从零建一个**仓库对象**（列表见 description）。
- 不适用：改已有对象 → `abap-object-edit`；建 CDS → `cds-model`；建 RAP 四件套 → `rap-cds-layer` / `rap-behavior` / `rap-service`；对象清单与路线还没定 → `abap-tech-design`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **系统 id 与可写性** | `adt_system_list` + 系统模式；**写操作点名系统，且它不是只读 / 生产**（不用默认系统兜底） | 建到错的系统或禁写系统上，回滚成本最高 |
| **包与任务（task）** | 用户点名（`$TMP` 本地 / 可传输包 + task）；先 `adt_transport action=preflight`，新建请求用 `adt_transport_write action=create` 读回它的 task | 可传输包缺 task ⇒ 写入被拒，而激活照样回「成功」 |
| **对象名** | 按 `config/defaults.json` 提议 → 查重 → **用户确认**（`contracts/10-naming.md` §2） | 名字错了基本只能删了重建 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判语言版本与 Clean Core 扩展层级；ABAP Cloud 下不得建受限对象类型。

1. **定类型与名字**：查 `naming.patterns[<类型>]` 生成候选；按 `contracts/10-naming.md` §3 查重；把候选 + 查重结果交给用户确认。
2. **可用性探测**（按需）：问系统「这个包、这个类型、这个名字能不能建」—— 它只回答名字能不能用，**不回答名字对不对**。
3. **建壳**：名字、描述、包、task 一次交出去，别分两次建。
   - ⚠️ **建完就是活跃的**（回包 `active: true`，`activate: false` 也不改变）：程序类对象在第一步就会以**空源码**的活跃版存在。所以要么建的时候一并给源码，要么接受中途有一个可运行但空的对象；`$TMP` 里建的一次性对象收工前删掉。
   - 类：类别（行为池 / 行为实现 / 异常类 / 测试类）必须选对，否则 `FOR BEHAVIOR OF` 会被拒。
   - **测试类只能建的时候一起带上** —— 创建是唯一能加 `testclasses` include 的机会，后补不了。
   - **建类时把初始源码一起传**：类建出来主源码是空的，后一步读不到现状就会拒写 —— 而那时只能补 `include`，补不回主源码。
   - 表类型 / 锁对象：用结构化参数建，不拼 DDL。
   - **搜索帮助走专项通道**（建、删各一个动作）：`adt_object_create` 不认这个类型。
   - 锁对象 / 消息类：结构化参数比拼源码稳；CDS 注解定义只能读，要改建 DDLA 对象本身。
   - （有 abap-atlas 时：`adt_object_create` · `adt_ddic`）
4. **写源码**：写完必须回读比对，不一致就当没写成。
   - **数据元素 / 域这类 DDIC 对象的源码是 XML**（读回来就是这个形状），不是 ABAP：建完壳先读一遍，在它的骨架上改；`typeName` 元素必须留着（缺了写入被拒）。
   - 大文件走文件参数；同一次写入带上检查可省一轮。
   - （有 abap-atlas 时：`adt_object_write`）
5. **检查**：0 错才往下走。（有 abap-atlas 时：`adt_object_check`）
6. **激活**：写入时带了激活就以回读为准，否则单独激活一次。（有 abap-atlas 时：`adt_object_activate`）
7. **回读**：读 `active` 版本的真值（字段、类型、长度），不看自己刚传的那份；DDIC 尤其要看。（有 abap-atlas 时：`adt_object_read` · `adt_ddic`）
8. **补源码之外的产物**（只对用得到的类型做，不做就是「建好了但不好用」）：
   - **程序**：选择文本 / 文本符号在激活之后写（条目由激活生成），否则屏上是 `?...`；`SET PF-STATUS` 用到的 GUI 状态要单独建或 `adt_gui_status_write action=copy`（CUA 不在源码里）。
   - 按钮 / 功能码、屏幕、SmartForm → `knowledge/build/print.md` §七 的通道表。
   - （有 abap-atlas 时：`adt_ddic` · `adt_gui_status`）
9. **复核**：未激活清单里没有本轮**未激活**的对象；DDIC 删除残留不算（`knowledge/verify/atlas-evidence.md` §一）。（有 abap-atlas 时：`adt_inactive_list`）

## 4. 产物

按这个骨架给，不写成一句话：

```text
对象清单
| 类型 | 名字 | 包 | 激活 | 回读证据 |
|---|---|---|---|---|
| DTEL | ZE_... | ... | ✓ | adt_object_read active 一致 |

DDIC 真值（不是自己写的清单）
- <对象>：<字段 / 类型 / 长度 / 数据元素> ← adt_ddic table_fields / dtel_info
```

- 每个对象一行，缺哪列都算没交。
- DDIC 对象附的是 `table_fields_get` / `dtel_get` 的**真值**，不是凭记忆默写的清单。

## 5. 完成判据

- 每件都激活过（写入带 `activate: true`，或单独调 `adt_object_activate`），且回读内容 = 你要的那份。
- `adt_inactive_list` 里没有本轮**未激活**的对象（DDIC 删除残留除外）。
- **程序类**：选择文本不是 `?...`；`SET PF-STATUS` 用到的状态存在（`adt_gui_status action=list` 非空）。
- 透明表：`key mandt` 在，且每个字段都引**数据元素**（不是 `abap.char` 这类初始类型）。
- 数据元素：长度不超 `lengthLimits.dataElement`；域固定值写在域的「固定值」清单里。
- 表 / 结构 / 视图：名字第 2、3 位没有下划线。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `已存在名为 <X> 的程序或 include` | 名字被占（先查是谁建的：`E071` / 请求头） | 停下列给用户；不盲改名字、不先删后建 |
| `已在用户 <U> 的请求 <TR> 中锁定` | 别人的在途请求占着这个名字（**新建对象才撞**） | 新建 ⇒ 换号或停下来问；**改已有对象不适用**：那是认领那个请求（`abap-object-edit` §3 第 0 步）；请求查法 → `knowledge/intake/dev-process.md` §六 |
| `不允许底线位于第二或第三库位` | 表 / 结构名前两位带了下划线 | 改成 `<前缀><模块码>…` 的形状 |
| 激活报 `Type "<X>" is unknown` | 依赖对象没建或没激活 | 先激活依赖，再回来 |
| `行中的最大字符数超过 255` | 单行超长 | 拆行（ABAP 可在任意 token 间断行） |
| 建完立刻是 `active`，以为自己还没写 | 创建即激活（`activate: false` 也不改变） | 建时一并给源码，或收工前删掉 `$TMP` 的空壳 |
| 激活返回成功，却没有活跃版本 | 个别类型激活器只点头不产出（7.50 搜索帮助实测：`DD30L` 只有 `AS4LOCAL=N`） | 判据换成权威读：活跃版读得到才算激活；做这类对象前先声明这一限 |

## 7. 只读这几册

**必读**：`knowledge/verify/atlas-evidence.md`（证据口径）· `knowledge/intake/platform-gate.md`（语言版本 / Clean Core）· `contracts/10-naming.md`（命名流程）。

**按需**（按要建的对象类型选，别通读）：

| 建什么 | 再读 |
|---|---|
| 表类型 / 结构 / 带内表组件的对象 | `knowledge/build/itab.md`（表型与键怎么选） |
| 类 / 接口（要写声明段与方法体） | `knowledge/build/abap-core.md`（声明位置与全局边界） |
| 透明表 / 数据元素 / 域 / 视图 | 这两册都不需要；字段语义查 `adt_ddic`，不要凭印象 |

要写业务逻辑（取数 / 循环 / 输出）⇒ 转 `abap-report` / `abap-object-edit`，语言细节在那两张卡的册里。
