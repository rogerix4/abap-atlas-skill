---
name: rap-behavior
description: RAP 的第二层 —— 建行为定义（BDEF）与行为实现类，让 BO 能增删改、带校验与动作。用户说「这个 BO 要能改」「加个校验/动作」「做 managed BO」「行为实现写不出来」时用。还没建根视图/投影（包括新建 BO 时先做根视图）→ rap-cds-layer；只读需求可跳过本卡，建 SRVD / SRVB 并发布用 rap-service。
block: rap
---

# RAP · 行为层：BDEF → 实现类 → EML 验一次

## 1. 触发

- 业务对象需要**写操作**、校验、determination、action，或需要 EML 调用。
- 不适用：纯查询 → 直接 `rap-service`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **根视图实体名** | 上一层的 `rap-cds-layer` 产物 | BDEF 的 `for` 与实体名对不上，激活报 `Type unknown` |
| **实现类型** | `Managed` / `Unmanaged` / `Abstract` / `Projection` | 选错 ⇒ 要么没有默认 CRUD，要么实现类白写 |
| **要哪些操作** | 需求：create / update / delete / action / 校验 | 声明了却没有实现，运行时报错 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 确认语言版本与 RAP 能力；只使用 released API / BAdI / RAP BO extension point。

1. **定 BDEF 名**：**与根视图实体同名**（`naming.patterns.BDEF` 由根视图推出）；确认根视图已激活，并把名字交用户确认后才建（`contracts/10-naming.md` §2）。
2. **建 BDEF**：`define behavior for <根视图实体名>`—— 实体必须指向根视图，不是 BDEF 自己的名字。（有 abap-atlas 时：`adt_object_create`）
   - ⚠️ 骨架里的实体名是 **BDEF 自己的名字**，必须改成**根视图名**，否则激活报 `Type "<BDEF 名>" is unknown`。
   - `lock master` / `authorization master ( instance )` 写在 `define behavior for` 的**头部**（`{}` 之前）、**不带分号**；写进 `{}` 里会报 `"action | ancestor | ..." was expected, not "lock"`。`strict ( 2 )` 下缺这两句时，激活会报“必须标 lock master / authorization master”。
   - `adt_cds_write action=rap_handler_skeleton_create` 对**未激活**的 BDEF 返回空骨架（`operations: []`）——先把 BDEF 弄到能激活（或手写 handler），骨架才有内容。
   - 只有空 `define behavior for <根视图>`（不声明任何方法）时才不需要实现类。
   - ⚠️ **`No persistency is specified` 的处置是往 BDEF 里加 `persistent table`，不是改视图**（已实测，见第 3 条下的配方）：`managed;` 只说明“谁管 CRUD”，没说“存哪张表”，SAP 不会替你从视图数据源推。
3. **补 `persistent table` + 点实现类**（managed 的最小可激活形状，已实测一次激活通过）：
   ```abap
   managed implementation in class zcl_<池名> unique;
   strict ( 2 );
   define behavior for ZR_<根视图> alias <别名>
   persistent table zt<表>
   lock master
   authorization master ( instance )
   {
     field ( readonly ) <key 字段>;
   }
   ```
   - `persistent table <DDIC 表>` 写在 `define behavior for` 头里（`lock` / `authorization` 之前，不带分号）——缺它报 `No persistency is specified`。参照物：交付态 BDEF `DEMO_RAP_R_M_DEFINE_KEY` 就是这么写的（`persistent table demo_dbtab_root`）。
   - 只写 `managed;` 不点实现类时，报 `Operations need to be implemented … implementation class needs to be specified` ⇒ 换成 `managed implementation in class <池> unique;`。
   - ⚠️ **激活顺序是硬约束**：先激活**行为池类**（`adt_object_activate type=CLAS`），再激活 BDEF。反了就一直回 `implementation class <池> named by the behaviour definition is still inactive after activating it together with the definition`，而 `remainingInactive` 是空的（不给线索）。类单独激活成功、只留 `The operation "INSTANCE AUTHORIZATION <根视图>" is not implemented.` 这个 W 是正常的。
   - `adt_cds_write action=rap_handler_skeleton_create` 只读**已激活**的 BDEF：回空骨架（`operations: []`）说明 BDEF 还没激活，不是通道坏了。
4. **建实现类**：
   - 建一个行为池 / 行为实现类，`FOR BEHAVIOR OF` 指向 BDEF，并声明它的 `behaviorDefinition`。
   - （有 abap-atlas 时：`adt_object_create` · `adt_cds`）
5. **写实现**：校验 / determination / action 各自落到对应 handler 方法；不要把所有逻辑塞进一个方法。
6. **检查 → 激活**：先检查、再激活，**通过 BDEF 激活**（不是只激活类）。（有 abap-atlas 时：`adt_object_check` · `adt_object_activate`）
7. **验一次**：先看实体结构，再 EML 读一条、写一条、再读回（事务边界见 `rap-eml.md`）。（有 abap-atlas 时：`adt_cds`）

## 4. 产物

- BDEF 源码（`for` 的是根视图名）。
- 实现类 + handler 方法清单（哪个方法处理哪种操作）。
- 一次 EML 读写的证据（读到的值 / 提交后能再读到）。

## 5. 完成判据

- BDEF `for` 的名字 = 根视图实体名，且激活。
- 实现类的类别与 BDEF 匹配（行为池 / 行为实现），`FOR BEHAVIOR OF` 编译通过。
- 声明的每个操作都有实现；没实现的在 BDEF 里删掉，不留空声明。
- EML 能读回数据；`COMMIT ENTITIES` 后能再读到。
- 只读需求：明确说明「本需求不需要行为层」，而不是建了空 BDEF。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `Type "<BDEF 名>" is unknown` | 骨架实体名没改成 根视图名 | 改成根视图名再激活 |
| `The referenced STOB object does not exist` | 该系统的 BDEF 通道不可用 | 让用户在 ADT 里建并激活；如实说「带行为的 BO 本轮交不出」 |
| `FOR BEHAVIOR OF` 编译失败 | 类的 `classCategory` 不对 | 用 `behaviorPool` / `behaviorImplementation` 重建 |
| 声明的 action 运行时找不到 | handler 没生成 / 没写 | 重跑 `rap_handler_skeleton`，或手写对应方法 |
| 想知道 BDEF 为什么激活失败，`adt_cds action=bdef_validation_check` 却回「已经存在」 | 那个动作校验的是**新建一个同名 BDEF**，不是既有草稿 | 直接看 `adt_object_activate` 的消息：`No persistency`、缺 `lock master` / `authorization master` 都在那里逐条列 |
| `No persistency is specified for "<根视图>"` | BDEF 没写 `persistent table <表>` | 在 `define behavior for` 头里补 `persistent table`，别去改视图数据源 |
| `implementation class <池> … is still inactive`，而 `remainingInactive` 为空 | 激活顺序错：BDEF 带着未激活的类一起激活 | 先 `adt_object_activate type=CLAS` 激活池类，再激活 BDEF |
| `Operations need to be implemented … implementation class needs to be specified` | 只写了 `managed;` | 改成 `managed implementation in class <池> unique;` |
| `adt_cds_write action=rap_handler_skeleton_create` 回空骨架（`operations: []`） | 它读的是**已激活**的 BDEF | 先把 BDEF 激活；激活前没有真实 op 可生成 |
| EML 写入后读不到 | 没 `COMMIT ENTITIES` / 事务边界错 | 按 `rap-eml.md` 的边界补提交 |

## 7. 只读这几册

**必读**：`knowledge/build/rap.md` · `knowledge/build/rap-eml.md` · `knowledge/intake/platform-gate.md`（RAP / 平台能力）· `knowledge/verify/atlas-evidence.md`。
