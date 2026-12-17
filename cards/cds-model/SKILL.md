---
name: cds-model
description: 新建或修改 CDS 视图（含取数视图、值帮助视图、语义注解、访问控制 DCL、关联）。用户说「建个 CDS」「做个取数视图」「OData 的数据源」「加个值帮助」时用。只建普通视图与授权（含服务数据源），不是 RAP 根视图/投影 —— 后两者走 rap-cds-layer；暴露成服务走 rap-service。
block: cds
---

# CDS 视图：先定层，再写四条必须项，再激活回读

## 1. 触发

- 新建 / 修改一个 `DDLS`（视图或视图实体），需要时配 `DCLS`。
- 不适用：暴露成 OData → `rap-service`；只改表结构 → `abap-object-build`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **哪一层** | 接口视图（沉淀口径）/ 消费视图（投影）/ 根实体（给 RAP） | 分层倒挂 ⇒ 逻辑无法复用 |
| **名字与包** | `naming.patterns.DDLS` + 查重 + 用户确认 | 视图**建成不能改名**，只能删了重建 |
| **形态** | `define view entity`（优先；老 release 不支持）还是经典 `define view` | 经典形态必须给 `@AbapCatalog.sqlViewName`；不支持实体时先问需求 |

> 名字对齐：经典视图的 SQL 视图名（`@AbapCatalog.sqlViewName`）可直接作为名字传给 `adt_object_read` / `adt_object_meta`，工具会在同一次调用里映射到 CDS 视图（`DDLS`）并在回包给 `typeNote`；视图有/无 DDL 源都不需要先猜类型。

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 确认语言版本与系统能力（CDS / DCL / released 视图可用性）。

1. **定层与名字**：按层选前缀；查同名表 / 结构与同名对象；用户确认。
2. **可用性探测**（按需）：让系统验一次这个视图能不能建（要包名与描述）。
3. **建视图**：建的时候就把源码带上、并直接激活；写失败会把壳删掉。
4. **四条必须项一次写全**：
   - 视图与对外字段都有 `@EndUserText.label`。
   - 金额 / 数量带 `@Semantics.amount.currencyCode` / `quantity.unitOfMeasure`，值写**同一视图里**的币种 / 单位元素。
   - select list **不写 client 列**（框架隐式加）。
   - 消费视图只 `as select from` 接口视图。
5. **授权**：`@AccessControl.authorizationCheck` 选 `#CHECK` / `#NOT_REQUIRED`（后者写理由）；要控权限就建 DCL 对象，先读一份现成模板再改。
6. **检查 → 激活**：先检查再激活。CDS 的检查常回 `0 analyzed`，此时以「激活即编译」为准。
   - ⚠️ **每次激活都会重新生成（按秒计）**：同一个视图在一轮里要改多次 ⇒ 前几次只写源码，最后一次带激活。中间态是**非活动草稿**，本轮结束前必须激活并回读。
7. **回读**：读 `active` 版本；再看依赖图与字段类型（名字 · 类型 · 语义）。
8. **复核**：未激活清单里没有本轮未激活的视图（DDIC 删除残留不算 → `knowledge/verify/atlas-evidence.md` §一）。
   - （有 abap-atlas 时：`adt_cds` · `adt_object_create` · `adt_object_check` · `adt_object_activate` · `adt_object_read` · `adt_inactive_list`）

## 4. 产物

- 激活的视图源码 + 字段清单（名字 · 类型 · 语义注解）。
- DCL（如需要）+ 授权对象引用。
- 所在层与下游消费者（谁投影了它）。

## 5. 完成判据

- 视图激活，回读源码 = 你要的那份。
- 四条必须项齐全；`_VH` 值帮助视图带 `#VALUE_HELP`。
- 金额 / 数量没有 `missing CUKY-reference annotation` 类错误。
- 消费视图没有直接读表；接口视图不带消费侧注解。
- 授权状态如实写（`#NOT_REQUIRED` 要写理由）。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `Client field is not allowed in the entity view` | 视图实体里写了 `key v.mandt` | 删掉 client 列，交给框架 |
| `Annotation Semantics.currencyCode is not allowed in view entities` | 视图实体里加了「自身」注解 | 只留 `amount.currencyCode` / `quantity.unitOfMeasure` |
| `missing CUKY-reference annotation` | CURR / QUAN 元素丢了参照（`cast` / 重命名 / 从无参照视图再投影） | 指回同一视图里的币种 / 单位元素 |
| `Reference field <X> does not exist locally` | 注解指向了没选出来的元素 | 把它选出来，或改指已存在的 |
| `No access control exists for entity '<视图>'` | 写了 `#CHECK` 但没 DCL | 补 DCL，或改 `#NOT_REQUIRED` |
| `DDL source could not be saved` | 系统不支持视图实体语法 | 先确认版本；不要自己换成经典视图，先问需求 |
| `Unknown column name` | `where` 用了基表列名，而消费侧只认元素名 | `where` 用 select list 里已暴露的元素 |

## 7. 只读这几册

**必读**：`knowledge/build/cds-modeling.md`（三段 + 三层分工）· `knowledge/build/associations.md` · `knowledge/build/access-control.md` · `knowledge/build/amdp.md`（要在 DB 层算）· `knowledge/intake/platform-gate.md`（语言版本 / 平台能力）。
