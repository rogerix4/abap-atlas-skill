# CDS 视图：建 / 改 SOP

> 一句话：**先定形态与名字（建成不能改名），源一次写全四条必须项，建+写+激活一次做完，再回读核字段。**
> 关联 → `associations.md`；授权 → `access-control.md`；卡片见 `cards/cds-model/SKILL.md`。

## 一、形态与分层

> 名字（前缀 / 后缀 / 长度）一律以 `config/defaults.json` 的 `naming.patterns` 为准，本册不复述。
> 起名走 `contracts/10-naming.md` §2 的四步：提议 → 查重 → 用户确认 → 才建。

- **新建优先 `define view entity`**；系统写不下去才退经典 `define view` —— 经典形态**必须**给 `@AbapCatalog.sqlViewName`（底层 SQL 视图名，上限见 `lengthLimits.sqlViewName`，且唯一）；视图实体**不给**这个注解。
  - 老 release 上 CDS 视图名会长到 SE11 输不全：可以直接拿 `@AbapCatalog.sqlViewName` 作为名字调 `adt_object_read` / `adt_object_meta`，工具会在同一次调用里映射到 CDS 视图（`DDLS`）并回 `typeNote`，不需要自己先去查映射表。
- **三层按前缀分工**：接口视图只读表 / 基础视图并沉淀口径；消费视图只投影接口视图并挂消费侧注解；根视图实体给 RAP 用，行为定义与它同名（前缀表见 `naming.patterns`）。
- **分层不许倒挂**：消费视图直接读底层表 = 违规（评审会拦）。
- **select list 不写 client 列**：`mandt` / `v.mandt` / `key Mandt` 一律不写 —— 框架会隐式加一列。真要暴露只用 `EXPOSE CLIENT AS <列名>`。
  - ⚠️ 验过：视图实体写 `key v.mandt` ⇒ 检查工具直接 **E：`Client field is not allowed in the entity view`**；经典 `define view` 写同一行**能激活**，`DD03L` 里仍是 `MANDT`（与隐式列同一个）⇒ 经典形态写了只是**冗余**，不是修复手段。
  - 别和**表 DDL** 搞反：透明表 DDL **必须**写 `key mandt : mandt not null`；CDS 视图一个都不写。
- **建成后不能改名** —— CDS 只能删了重建，起错名的代价是全量重做。所以查重与确认不能省（`contracts/10-naming.md` §2–§3）。

## 二、源：一次写全（四条必须项）

| 必须 | 写法 | 漏了会怎样 |
|---|---|---|
| **注释文本** | 视图与对外字段都给 `@EndUserText.label` | 激活通过、无警告 ⇒ 用户看到元素名 |
| **金额 / 数量参照** | `@Semantics.amount.currencyCode: '<币种元素>'` / `@Semantics.quantity.unitOfMeasure: '<单位元素>'`，值写**视图元素名**（必须在同一视图里） | 直接投影 DDIC 字段时不写也能激活；**一旦参照丢失（`cast`、从无参照视图再投影）激活前就报** `Element <X>: missing CUKY-reference annotation` |
| **不写 client 列** | 见 §一 | 与框架隐式列重复 |
| **分层对上** | `ZC_` 只 `as select from` `ZI_` | 规则直接拦 |
| **过滤字段选对源字段** | `where` 优先用**已暴露在 select list 的元素**；同名语义多列（物料凭证年度 vs 会计年度）取与 select list 一致的那列 | 用基表列名写 `where` 能激活，但**消费侧 `SELECT` 只能引用元素名**，两套名字混用就互相撞 `Unknown column name` |

⚠️ `@Semantics.currencyCode` / `@Semantics.unitOfMeasure` **只用于经典 `define view`** —— 视图实体里加**激活前就被拒**。
⚠️ 币种 / 单位元素本身**不加**这两条，只由金额 / 数量元素指回来。
⚠️ **币种字段先查再写**：MM 明细（`EKPO`）没有币种字段，SD 的币种字段叫 `WAERK` 不是 `WAERS` ⇒ 写参照前先 `adt_ddic action=table_fields_get` 确认字段名，缺就改从抬头表或关联取。

**经典形态骨架**：

```sql
@AbapCatalog.sqlViewName: 'Z<短名>'
@AbapCatalog.compiler.CompareFilter: true
@AbapCatalog.preserveKey: true
@AccessControl.authorizationCheck: #CHECK
@EndUserText.label: '<视图描述>'
define view Z<视图名> as select from <主表> as s
  left outer join <文本表> as t on s.<键字段> = t.<键字段>
                                 and t.spras = $session.system_language
{
  key s.<键字段>,
      t.<文本字段> as Description,
      @Semantics.currencyCode: true
      s.<币种字段>,
      @Semantics.amount.currencyCode: '<币种字段>'
      s.<金额字段>
}
```

**视图实体形态**（去掉 `@AbapCatalog.*` 与两条「自身」注解）：`define view entity ZI_<描述> as select from <主表> as s { … }`。

**参数化**：经典用 `:p_xxx` + `with parameters`；实体把 `:p_xxx` 换成 `$parameters.p_xxx`，语言参数类型 `spras` 换成 `abap.lang`，日期 `abap.dats` 不变。

## 三、建 + 写 + 激活（一次做完）与报错真因

一次调用完成建壳 → 写源 → 激活；任一步失败**自动删壳**。改已存在的视图走 `Update*`，**不要先删再建**（建类调用不是原子的）。

| 现象 | 真因 | 处置 |
|---|---|---|
| `Annotation Semantics.currencyCode is not allowed in view entities.` | 视图实体里加了「自身」注解 | 删掉；只留 `amount.currencyCode` / `quantity.unitOfMeasure` |
| `Element <X>: missing CUKY-reference annotation …` | CURR / QUAN 元素没有参照（重命名、`cast`、从无参照视图再投影都会丢） | 加语义注解指向**同一视图里**的币种 / 单位元素 |
| `Reference field <X> does not exist locally` | 注解指的是本视图没选出来的元素 | 把它也选出来，或改指已存在的元素 |
| `sqlViewName` 长度 / 重名 | 经典形态底层视图名不合规 | 缩到 ≤ 16 且唯一 |
| 字段名被拒（保留字 / 非法字符） | 直接用了 SQL 关键字 | 起别名（`select` → `SelectionField`） |
| `No access control exists for entity '<视图>'` | 写了 `#CHECK` 但没挂 DCL | 补 DCL；不需要权限就明写 `#NOT_REQUIRED`（别留警告） |
| 基数不匹配警告 | 关联声明的基数与真实数据不符 | 按真实基数写 `to one` / `to many` |
| DCL 编译失败 | `grant select on` 视图名拼错 / 授权对象不存在 / `where` 用了视图里没有的字段 | 逐个核 |

## 四、回读（核真值）

| 形态 | 怎么核 | 结果 |
|---|---|---|
| **视图实体** | 读回源，核 `@EndUserText.label` 与 `@Semantics` 在位、字段数与预期一致 | `DD03L` **0 行** —— 实体不进 DDIC 字段目录 |
| **经典视图** | 查 `DD03L` 里 `TABNAME = <sqlViewName>` | 有行，且**第一列是框架加的 `MANDT`** |
| 两者 | `TADIR`（`OBJECT = 'DDLS'`）确认对象在 / 删干净 | 删除后 0 行 |

## 五、建模口径

- 视图要**聚焦、可组合**：一只视图只解决一件事，复杂需求靠拼接。
- 每个字段都给别名；关联要暴露出来（`_别名` 列在 `{ }` 里）。
  - ⚠️ 别名之后搜索帮助**不再从基对象继承**（警告 `Search help assignment for field '<别名>' is not inherited from base object`）⇒ 仍要 F4 就显式挂值帮助。
- 给全语义注解（金额 / 数量 / 管理字段）与 `@EndUserText`，前端才接得上。
- 授权检查要设（`access-control.md`）。
