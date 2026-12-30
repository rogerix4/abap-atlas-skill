# CDS 访问控制：注解取值 · DCL 模板

> 一句话：**注解默认值是「不检查」，所以必须显式写**；DCL 能不能用工具写以当前 build 的工具目录为准。
> 视图本身 → `cds-modeling.md`；关联 → `associations.md`。

## 一、每个视图必须显式写 `@AccessControl.authorizationCheck`（五选一）

| 取值 | 行为 |
|---|---|
| `#NOT_REQUIRED` | **默认值**。全用户全权；⚠️ 但若已存在访问控制，**仍会被评估** |
| `#CHECK` | 运行时行为与 `#NOT_REQUIRED` **完全相同**，但**没有访问控制时出语法警告** |
| `#MANDATORY` | 必须存在访问控制，否则 ABAP SQL 访问时报**运行时错**（不是语法错） |
| `#NOT_ALLOWED` | 不许有访问控制；已存在的在运行时被忽略；同时**禁用 ABAP SQL 的隐式访问控制** |
| `#PRIVILEGED_ONLY` | **框架专用值**（SADL / RAP）；**ABAP SQL 访问时行为与 `#CHECK` 相同** ⇒ 它不提供「绕开授权」的效果，客户自建视图不用它 |

`Scope` 五值（第二个维度）：`#EXTERNAL_ENTITY` · `#HIERARCHY` · `#TABLE_ENTITY` · `#TABLE_FUNCTION` · `#VIEW`。

**两条边界**：

- ⚠️ 访问控制对 **client-independent 访问不生效** ⇒ 这类实体建议 `#NOT_ALLOWED`；`USING`（及已废弃的 `CLIENT SPECIFIED`）**只在该实体的访问控制关掉时**才能用。
- 调用侧可以关：`FROM` 子句加 `WITH PRIVILEGED ACCESS`；**更新会话里必须关掉**授权检查。

## 二、怎么选

**不确定时写 `#CHECK`，不要写 `#NOT_REQUIRED`** —— 运行时行为相同，唯一差别是 `#CHECK` 在没有 DCL 时会提语法警告，等于白得一个「忘了配权限」的提醒。

## 三、静默坑

注解默认 `#NOT_REQUIRED` ⇒ **漏写注解 + 没挂 DCL = 权限检查完全不生效，而且连语法警告都没有**。所以「必须显式写」是红线。

## 四、DCL 写在哪

**ADT：`File → New → Other → Core Data Services → Access Control`** → 填 Name / Description / Protected Entity → 选模板。

> **写通道现查**：当前 build 有没有 DCL 写通道，以 `adt_catalog_search` 与工具说明为准（能力随 build 裁剪）。没有写通道就人工在 ADT 里建并激活，交付时明说「这件是人工件」，不写成「已用工具建好」。

| 关键元素 | 作用 |
|---|---|
| `@MappingRole: true` | **必需** —— 把角色映射到所有用户；没写角色不成立 |
| `define role` | 建立访问控制对象 |
| `grant select on` | 指定被保护的 CDS 视图 |
| `where` | 定义访问条件 |

- ⚠️ **PFCG 映射的名字必须与访问策略同名**；求值时 PFCG 映射会被转成具体访问条件再判断。
- **运算符**：`=` 只返回**已授权**的值；**`?=` 允许 NULL 与初值通过**（「本人数据」这类可空字段就用它）。
- 条件可 `AND` / `OR` / 括号嵌套，可与字面量条件、日期条件（`$session.system_date`）、`aspect user` 混写。

## 五、权限只在 DCL 里表达

- 视图权限收敛在 DCL 里；调用侧（ABAP / Fiori）**不再**额外拼 `AUTHORITY-CHECK` 或补 `WHERE` 做同一件事。
- 口径与权限纪律一致：**权限配置归 PFCG，代码侧不重复表达**。

## 六、DCL 模板（照抄）

⚠️ **[必须] 每个 `grant select on …` 都要带 `where` 条件** —— 不带 `where` 的 grant = 对所有用户全权读（等于没做访问控制）。

**基础**

```sql
@EndUserText.label: 'Access Control for <视图名>'
@MappingRole: true
define role <DCL 名> {
  grant select on <CDS 视图名>
    where <条件>;
}
```

**按 PFCG 授权对象**

```sql
define role Z_VIEW_DCL {
  grant select on Z_VIEW
    where (bukrs) = aspect pfcg_auth(F_BKPF_BUK, BUKRS, ACTVT = '03');
}
```

**多字段一起授权**

```sql
define role Z_SALES_DCL {
  grant select on Z_SALES_VIEW
    where (vkorg, vtweg, spart) = aspect pfcg_auth(V_VBAK_VKO, VKORG, VTWEG, SPART, ACTVT = '03');
}
```

**授权 + 字面量 + 日期合并**

```sql
define role Z_COMBINED_DCL {
  grant select on Z_VIEW
    where (bukrs) = aspect pfcg_auth(F_BKPF_BUK, BUKRS, ACTVT = '03')
      and status <> 'DELETED'
      and valid_to >= $session.system_date;
}
```

**只给本人数据（`?=` 允许 NULL）**

```sql
define role Z_OWN_DATA_DCL {
  grant select on Z_USER_DATA
    where created_by ?= aspect user;
}
```

## 七、建视图前自查

- 前缀与分层 → `config/defaults.json` 的 `naming.patterns` + `cds-modeling.md` §一。
- 撞名检查 → `contracts/00-nonnegotiables.md` §4（建前查重，CDS 查 `TADIR`）与 `contracts/10-naming.md` §3。
- 授权注解必须写，选值按 §二。
