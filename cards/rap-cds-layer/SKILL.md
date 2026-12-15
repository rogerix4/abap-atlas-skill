---
name: rap-cds-layer
description: RAP 的第一层 —— 建根视图实体与投影视图（`define root view entity` + `as projection on`），让业务对象有可用的数据模型。用户说「建个 RAP BO」「根视图 + 行为（先建数据层）」「先做 BO 的数据层」「根视图 + 投影」时用。只做普通 CDS 视图（含服务数据源，不是 RAP BO 根视图）→ cds-model；已建好根视图再改行为 → rap-behavior；只读需求可直接接 rap-service 跳过行为。
block: rap
---

# RAP · 数据层：根视图实体 + 投影

## 1. 触发

- 要建 RAP BO 的数据模型，或给已有接口视图加一张根视图。
- 不适用：只做取数视图（不是 BO）→ `cds-model`；已经能激活就直接进 `rap-behavior` / `rap-service`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **根实体名** | `naming.patterns.DDLS`（`ZR_`）+ 查重 + 用户确认 | 行为定义要与它同名，名字错了三件一起重做 |
| **语义与键** | 业务键（`key` 标在哪）、有没有子实体 | 键标错 ⇒ 后面对 one/to many 全错 |
| **要不要写操作** | 只读 / 要增删改 | 决定后面要不要 `rap-behavior` |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 确认语言版本与 RAP / CDS 能力；只在 ABAP Cloud 或支持 RAP 的版本上走本卡。

1. **定名**：根视图 `ZR_<描述>`；查同名表 / 结构与同名对象；用户确认。
2. **可用性探测**（按需）：让系统验一次能不能建。
3. **建根视图**：建时带源码并直接激活。
   - 源码用 **`define root view entity`**（不是 `define view entity`）。
   - 必须给 `@AccessControl.authorizationCheck` 与 `@EndUserText.label`；金额 / 数量带语义注解。
   - 子实体用 `composition of` 组织，键写清楚。
4. **建投影视图**：源码 **`define root view entity ... as projection on ZR_<描述>`**——投影也要 `root`，写成 `define view entity` 会被系统拒（`SDDL_PARSER_MSG401: ROOT keyword missing`，因为根视图带 root 属性）；消费侧注解（`@UI.*`）放这一层，再补一行 `provider contract transactional_query`，否则 8.16 激活带警告 `SDCDS_PC_NA 001`。⚠️ `provider contract` **只能放投影视图**：写在根视图上报 `SDDL_PARSER_MSG 501 Syntax "PROVIDER CONTRACT" is supported in projection views only`。
5. **检查 → 激活**：先检查再激活。两层分别激活，根视图先。
6. **回读**：读 `active` 版本；再看根实体被谁引用。
7. **复核**：未激活清单里没有这两张**未激活**的视图（DDIC 删除残留不算 → `knowledge/verify/atlas-evidence.md` §一）。
   - （有 abap-atlas 时：`adt_cds` · `adt_object_create` · `adt_object_check` · `adt_object_activate` · `adt_object_read` · `adt_inactive_list`）

## 4. 产物

- 根视图实体源码（含键、组合、语义注解）。
- 投影视图源码（含消费侧注解）。
- 键与子实体的关系说明（一对多写在哪）。

## 5. 完成判据

- 根视图是 `define root view entity`，且激活。
- 投影视图 `as projection on` 根视图，且激活。
- 键标在正确的元素上；组合关系与实际基数一致。
- 金额 / 数量没有缺参照的注解错误。
- 授权注解在位（`#CHECK` 就配 DCL）。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `DDL source could not be saved` | 系统不支持视图实体语法 | 先问需求，不要自己退成经典视图 |
| 激活报 `Element <X>: missing CUKY-reference annotation` | 金额 / 数量丢了参照 | 指回同一视图里的币种 / 单位元素 |
| 基数警告 | `to one` / `to many` 与真实数据不符 | 按真实基数写，别为了消警告乱改 |
| 投影视图激活失败 | 根视图没激活 / 元素名写错 | 先激活根视图，再核元素名 |
| `No access control exists for entity` | `#CHECK` 但没 DCL | 补 DCL 或改 `#NOT_REQUIRED` 并写理由 |

## 7. 只读这几册

**必读**：`knowledge/build/cds-modeling.md` · `knowledge/build/associations.md` · `knowledge/build/access-control.md` · `knowledge/intake/platform-gate.md`（RAP / 平台能力）。
