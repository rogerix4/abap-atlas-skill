# RAP：视图实体 · 行为定义 · 服务定义 · 服务绑定

> 一句话：**先按「四件套」顺序建，每件建完回读再激活；「带行为的 BO」能不能交付由系统当场判，不预先按版本分支。**
> 视图语法与注解 → `cds-modeling.md`；DCL → `access-control.md`；ABAP 侧 EML / handler → `rap-eml.md`；工具怎么调 → 工具自己的说明。

## 一、四件套与建序

| 顺序 | 对象 | 建 | 检查 / 激活 |
|---|---|---|---|
| 1 | 根视图实体 | `adt_object_create`（`DDLS`）+ `adt_object_write` | `adt_object_check` → `adt_object_activate` |
| 2 | 行为定义 | `adt_object_create`（`BDEF`，名字 = 根视图名）+ `adt_object_write` | 同上 |
| 3 | 服务定义 | `adt_object_create`（`SRVD`） | 同上 |
| 4 | 服务绑定 | `adt_object_create`（`SRVB`，`serviceDefinition` + `bindingType`） | `adt_object_meta` 回读 + `adt_release_service publish` |

- ⚠️ **`adt_validate_name` 是建前名字可用性校验，不是对象校验**：建成后再跑必回不可用，**别当失败**；要证据用 `adt_object_read` / `adt_object_meta`。
- 服务绑定**无源码**，回读比元数据：是否 active · 绑定类型 · 所引服务定义；**发布是额外写操作**（`adt_release_service`），未发布就说未发布。

**根视图**必须用 `define root view entity`（比 `define view entity` 多 `root`）：

```abap
@AccessControl.authorizationCheck: #CHECK
@EndUserText.label: 'probe root view'
define root view entity ZR_SALES_ORDER
  as select from mcha
{
  key matnr,
  key werks,
      hsdat as shelf_life_date
}
```

⚠️ `#CHECK` 不等于运行时授权保护 —— 业务视图要按需求配 DCL，别把探测用的根视图当成已完成授权的生产对象。

**行为定义**（最小 managed；不声明任何方法 ⇒ **不需要实现类**）：

```abap
managed;
strict ( 2 );

define behavior for ZR_SALES_ORDER alias Root
lock master
authorization master ( instance )
{
}
```

⚠️ **`strict` 下 `lock master` 与 `authorization master` 强制**：缺哪条就报 `The behavior definition is "strict", which means that every entity must be flagged …`，激活直接取消。

⚠️ **`managed` 还要声明持久化**：只有 `managed;` 时激活报 `No persistency is specified for "<根视图>"`——处置是在 `define behavior for` 头里补 **`persistent table <DDIC 表>`**（`lock` / `authorization` 之前，不带分号），不是去改视图数据源。参照交付态 BDEF `DEMO_RAP_R_M_DEFINE_KEY`（`persistent table demo_dbtab_root`）。最小可激活形状（实测一次通过）：

```abap
managed implementation in class zcl_<池> unique;
strict ( 2 );
define behavior for ZR_SALES_ORDER alias Root
persistent table zt<表>
lock master
authorization master ( instance )
{
  field ( readonly ) OrderId;
}
```

⚠️ **激活顺序**：先激活**行为池类**，再激活 BDEF。反了一直回 `implementation class <池> named by the behaviour definition is still inactive after activating it together with the definition`，`remainingInactive` 为空、不给线索。

**服务定义**（`expose` 一个**已激活**的实体即可，不需要 BDEF）：

```abap
@EndUserText.label: 'probe RAP service'
define service ZUI_SALES_ORDER {
  expose ZR_SALES_ORDER as Root;
}
```

## 二、能力边界（先看这张再动手）

| 件 | 规范做法 | 禁止 / 替代 |
|---|---|---|
| 根视图实体 | `define root view entity` + 激活 | 报 `DDL source could not be saved` ⇒ 该系统不支持视图实体：**停下来问需求**，禁止自己退成经典 `define view` |
| 行为定义（BDEF） | 工具可建（`adt_object_create`）；实体名需改成根视图名；managed 要带 `persistent table <表>` 与 `managed implementation in class <池> unique;`，类先激活、BDEF 后激活 | 报 `The referenced STOB object does not exist` ⇒ 本系统这条通道不可用，如实说「带行为的 BO 本轮交不出」；报 `No persistency is specified` ⇒ 补 **BDEF 里的 `persistent table`**，不是查视图；报 `Operations need to be implemented … implementation class needs to be specified` ⇒ 只写了 `managed;` |
| 服务定义（SRVD） | `adt_object_create` + 激活；`expose` 的实体必须先激活 | 实体不存在时激活报 `Entity '<名>' does not exist`（实测，`SDDIC_ADT_SRVD 004`）；补上实体并激活后，SRVD 再次激活即通过 |
| 服务绑定（SRVB） | 建 + 激活 | ⚠️ 定制客户机上发布 V4 被拒（实测原文：`(Un-)Publishing of SRVB <名> in Customizing Client not allowed`）⇒ 要在这类客户机上能被调，就建 **V2** 绑定（实测同一天内 V2 建完就能发：`Local Service Endpoint of service … is activated locally`） |

**带行为的 BO 交付前必须实测一遍**（建 BDEF → 激活 → 生成 handler → EML 读写）；只读服务（视图实体 + `SRVD` + `SRVB`）按上表直接交付 —— 这一条已实测：`define root view entity` 建完即激活，SRVD 与 V2 绑定依次激活，V2 发布返回 `Local Service Endpoint … is activated locally`。

⚠️ **BDEF 建出来带的是骨架**：`unmanaged;` + `define behavior for <BDEF 自己的名字>` —— 建工具**不会**把它指到根实体，**必须手工把实体名改成根视图名**，否则激活报 `Type "<BDEF 名>" is unknown`（另带 `The field SUBC of the TRDIR entry … contains the incorrect value 'B'`）。

## 三、服务定义：暴露 · 扩展 · provider 契约

- **`define service` 至少要暴露一个对象**（CDS 实体或 AMDP 过程实现）—— 这是把它按 `C0` 契约发布给可扩展性的前提。
- **被扩展的服务定义必须显式允许扩展**：注解 `@AbapCatalog.extensibility.extensible` 置 `true`，否则扩展语句不成立。
- **`PROVIDER CONTRACTS ODATA …`** 声明 provider 契约；契约类型各有一套必须遵守的规则（类型不同、检查不同）。

