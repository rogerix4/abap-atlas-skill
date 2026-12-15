# AMDP 与 CDS 表函数

> 一句话：**AMDP 不给客户端过滤、不给 `USING` 白名单外的表、也不替你做下推判据 —— 三条都得自己写。**
> 官方语法的全量细节（`AMDP OPTIONS` 各附加项 · 客户端处理各变体 · `USING SCHEMA`）不抄 —— 写下去，语法检查会告诉你；本册只留「不写就会踩」的那几条。

> **兜底**：无机器兜底（下推边界与调用姿势判不了）—— 靠评审 + 交付门（检查零报错 · 真激活 · 拿真实数据核一次）。

> 衔接 → 下推判据与量级：`knowledge/build/performance.md`；CDS 侧的调用与注解：`knowledge/build/cds-modeling.md`。

## 一、AMDP 方法骨架

AMDP = ABAP 管理数据库过程：方法体用 **SQLScript** 写。类**必须实现标记接口 `IF_AMDP_MARKER_HDB`**（接口名规则 `IF_AMDP_MARKER_<DB>`）。

```abap
CLASS zcl_amdp_demo DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_amdp_marker_hdb.
    CLASS-METHODS get_flight IMPORTING VALUE(iv_mandt) TYPE spfli-mandt
                             EXPORTING VALUE(et_spfli) TYPE spfli_tab.
ENDCLASS.
CLASS zcl_amdp_demo IMPLEMENTATION.
  METHOD get_flight BY DATABASE PROCEDURE FOR HDB LANGUAGE SQLSCRIPT
                    OPTIONS READ-ONLY USING spfli sflight.
    et_spfli = SELECT t1.mandt, t2.carrid, t2.connid, t1.countryfr
                 FROM spfli AS t1 LEFT OUTER JOIN sflight AS t2
                   ON t1.carrid = t2.carrid AND t1.connid = t2.connid
                WHERE t1.mandt = :iv_mandt;
  ENDMETHOD.
ENDCLASS.
```

- 入参在 SQLScript 里是**宿主变量**：`:` **不能省**。
- 出参直接接 `SELECT` 结果。
- ⚠️ **`USING` 是硬白名单**：实现里用到的数据库对象**必须全列在 `USING` 后**（不写模式名）；**列进去的也必须真被用到**；**只能访问列出来的**。显式列 `USING` 是 where-used / 包检查的前提。
- ⚠️ **引用别的 AMDP 类方法**：`USING` 后写 `class=>meth`；SQLScript 里必须写 **`"CL_MY_CLASS=>MY_METHOD"`** —— **双引号 + 全大写**（含命名空间斜杠时同样强制）。

## 二、CDS 表函数三件套

**CDS 侧**：

```cds
@EndUserText.label: 'flight via AMDP'
@ClientDependent: true
define table function ZCDS_AMDP_FLIGHT
  with parameters @Environment.systemField: #CLIENT ip_clnt : abap.clnt, fltype : s_fltype
  returns { mandt : abap.clnt; carrid : s_carrid; fltype : s_fltype; }
  implemented by method zcl_amdp_demo=>get_flight;
```

**ABAP 侧**：声明用 `FOR TABLE FUNCTION`，实现用 **`BY DATABASE FUNCTION`**（与 §一 的 `PROCEDURE` 不同），出参用 **`RETURN`**：

```abap
CLASS zcl_amdp_demo DEFINITION PUBLIC FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    INTERFACES if_amdp_marker_hdb.
    CLASS-METHODS get_flight FOR TABLE FUNCTION zcds_amdp_flight.
ENDCLASS.
CLASS zcl_amdp_demo IMPLEMENTATION.
  METHOD get_flight BY DATABASE FUNCTION FOR HDB LANGUAGE SQLSCRIPT
                    OPTIONS READ-ONLY USING spfli.
    RETURN SELECT t1.mandt, t1.carrid, t1.fltype FROM spfli AS t1 WHERE t1.mandt = :ip_clnt;
  ENDMETHOD.
ENDCLASS.
```

- **客户端过滤要自己写**：`:ip_clnt` 就是 `@Environment.systemField: #CLIENT` 传进来的 `sy-mandt`。
- **`@ClientDependent: true`** 打开 Open SQL 的自动客户端处理（对应 `ip_clnt` 参数）。

## 三、从 ABAP 调用：先守门再调

AMDP 依赖数据库特性 ⇒ **先问系统支不支持**，再决定走 AMDP 还是退回普通 Open SQL / CDS：

```abap
IF cl_abap_dbfeatures=>use_features(
     EXPORTING requested_features = VALUE #( ( cl_abap_dbfeatures=>call_amdp_method )
                                             ( cl_abap_dbfeatures=>amdp_table_function ) ) ).
  zcl_amdp_demo=>get_flight( EXPORTING iv_mandt = sy-mandt
                             IMPORTING et_spfli = DATA(lt_spfli) ).
ENDIF.
```

按参数取 CDS 表函数（句尾 `##db_feature_mode[…]` 是**给 ATC 的特性声明**，不是普通注释）：

```abap
" 显式列名（不写 SELECT *）；字段按本视图实际所需替换
SELECT carrid, connid, fldate FROM zcds_amdp_flight( ip_clnt = @sy-mandt, fltype = 'X' )
  INTO TABLE @DATA(lt_res) ##db_feature_mode[amdp_table_function].
```

调用数据库过程（`CALL DATABASE PROCEDURE`）前的**双守卫**：`cl_abap_dbfeatures=>use_features( … call_database_procedure … )` 为真 **且** `cl_shdb_hc=>is_hana_cloud( )` 为假。

## 四、边界清单（下推前先过一遍）

- **AMDP 不能在 Eclipse / HANA Studio 里 Debug** —— 排错靠读 SQLScript 结果集 + ABAP 侧断点。
- **不能用 `MSEG`**：S/4 里物料凭证行项目已归 `MATDOC`，AMDP 里用兼容视图 `NSDM_V_MSEG` 代替（选表口径 → `knowledge/domain/documents.md`）。
- **参数类型只能是表类型或标准类型**（`INT` / `CHAR` / `DEC` …），**不能传任意结构**。
- **传 Select-option 必须先转换**：ABAP 侧用 `cl_shdb_seltab=>combine_seltabs` 归并条件，SQLScript 侧再用 `APPLY_FILTER` 施加到结果集。
- ⚠️ **AMDP 不自动带客户端**：类里必须把 `sy-mandt` 显式传进去（表函数靠 `@Environment.systemField: #CLIENT` 参数），否则**会把所有 client 的数据取回来**。
- 抽公共子集用 **`WITH`**，写在 `RETURN` 的 `SELECT` 之前。
- **`FOR …` 的四种声明变体**（`FOR TABLE FUNCTION` · `FOR SCALAR FUNCTION` · `FOR DDL OBJECT` · `FOR SQL SERVICE`）**只能用 `CLASS-METHODS`（静态）**、**只能写在 AMDP 类的 `PUBLIC SECTION`**、**不能写在接口里**，且**签名与实现必须同属一个类**。形参由 CDS 定义**自动生成**；表函数出参名固定 **`result`**。
- ⚠️ **CDS 表函数要能用，前提是它指定的 AMDP 函数实现必须已存在且已激活**。
- ⚠️ **表函数的客户端安全靠注解强制**：`@ClientHandling.clientSafe` 且 `@ClientHandling.algorithm: #SESSION`。

## 五、参照 ABAP 元素与排错

- SQLScript 里可直接引用字典类型：`DECLARE mytab TABLE ( datum "$ABAP.type( syst_datum )" );`；CDS 表函数字段也能锚到字典元素 ⇒ 改字典类型时两侧一起动。
- 下推后**按 SQLScript 语义求值**：Open SQL 的客户端自动过滤**在这里不再兜底**。
- ⚠️ **权限不足会表现成语法错误**：当前 AS ABAP 若没有在其数据库系统里管理数据库过程 / 函数的足够权限，AMDP 里报语法错误 ⇒ 用事务 `SICK` 查缺哪些权限。
- ⚠️ **换到别的数据库系统的 AS ABAP 上就不做语法检查**（语言级检查只在「该数据库系统充当标准数据库」的 AS ABAP 上做）—— 别以为别处能编译就等于在目标系统能跑。
