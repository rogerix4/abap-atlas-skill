# 取数：健康语句 · 语句形状 · 驱动集

> 一句话：**能跑也别用的四条先剔除；一个 `JOIN` 一行 · 显式列名 · 驱动集放进 `WITH`（CTE）再 `INNER JOIN` 补全；带语言的表默认收窄。**
> 单行取数怎么选 / 循环内零 DB → `performance.md`；结果不对 → `knowledge/verify/silent-value.md` §四。

## 一、禁用语句

| 不写 | 为什么 | 替代 |
|---|---|---|
| `EXEC SQL` / Native SQL | 不写日志 · 不同步 buffer · **不自动处理 `MANDT`**（漏写就跨 client 取数）· 不可移植 | ABAP SQL / CDS / AMDP |
| 逻辑数据库（`GET` / `PUT` / `NODES`） | 选择屏幕 · 层次取值 · 权限检查都藏起来；字段选择不一致时屏幕上某些条件**静默消失** | 用 ABAP SQL / CDS 把层次一次取全 |
| `OPEN CURSOR … FETCH … CLOSE CURSOR` | 是 ABAP SQL 游标，不是语法问题而是**没必要**：逐行往返、无法下推 | `INTO TABLE @lt_result` + 内表处理 |
| `SELECT … ENDSELECT` | 逐行 DB 往返、无法下推 | 同上（`performance.md` §二） |

## 二、带语言的表：默认收窄到登录语言

- 代码里已指定语言就用指定的；没指定用 `spras = @sy-langu`。
- 确实要全语言才不写 `spras` —— 否则同一对象每语言一行，调用方得靠排序 / 去重定「取哪一条」。

## 三、一行一事：每个 `JOIN` 另起一行

```abap
" 加一张表 = 加一行
SELECT a~matnr, a~maktx, b~mtart
  FROM makt AS a
  INNER JOIN mara AS b ON b~matnr = a~matnr
  INTO TABLE @DATA(lt_data).
```

- 每个 `JOIN` 与它的 `ON` 同一行，不与 `FROM` 或上一个 `ON` 挤在一起；条件长可续行。
- 为什么：一处一行 = 一处一改（加 / 去一张表就是加 / 删一行，评审与 diff 直接看到）；报错能指到表。
- 只约束 `JOIN`；单表取数写一行不违规。`WHERE` / `GROUP BY` / `INTO` 也各占一行。
- 别名：单字母、按出现顺序、小写。

## 四、显式列名

- **写之前两查**（省三次报错）：表在不在 → `DD02L`（连 `TABCLASS` 一起看）；列叫什么 → `SELECT FIELDNAME FROM DD03L WHERE TABNAME = '<表>'`。⚠️ 字段名**不许**凭「表名 / URL / 习惯」猜：`REPOSRC` 的程序名列是 **`PROGNAME`**（不是 `NAME` / `RELID`），`DD07T` 的语言列是 **`DDLANGUAGE`**（不是 `SPRAS`）。

- **不 `SELECT *`**（少传字段，表结构一变不受影响）；只有临时调试可以。
- **禁 `INTO CORRESPONDING FIELDS OF TABLE`**（迁移 / 复刻同样禁）。
- ⚠️ `INTO @ls_result`（结构）与 `INTO TABLE @lt_result`（结构内表）**都按位置匹配**，不看字段名 ⇒ 列顺序必须与目标组件顺序一一对应。
- ⚠️ 类型不同报 `The data type of the component "X" of "LT" is not compatible …`（实测原文带 `(see long text)`）；**类型相同、语义不同则 0 错、激活也过，静默错位**（`WERKS` 与 `EKGRP` 都是 `CHAR`；目标行类型是整张表而只选了两列时，`WERKS` 会拿到 `NAME1` 的截断值。实测：`SELECT SINGLE mwaer, mandt FROM t000 INTO @ls`，目标两个 CHAR3 组件 ⇒ 0 错，first 拿到 `EUR`、second 拿到 `000`）。目标带 `UNIQUE KEY` 时错位直接变成运行期 `ITAB_DUPLICATE_KEY` —— **全绿也拦不住**。
- 修法只两条：**列顺序调成与目标组件一致**，或**让目标结构由选择列决定**（`INTO TABLE @DATA(lt_result)`）；要中转就先读进缓存内表再 `LOOP` 落地（§八）。
- ⚠️ **新增的 ABAP SQL 必须用 `@` 转义宿主变量**：`INTO TABLE @lt_result` / `WHERE bukrs = @lv_bukrs`。不写 `@` 是旧写法，ATC 报 obsolete，严格模式下直接语法错。
- ⚠️ **CHAR 列的等值条件要看存储对齐**：定长字面量补**尾**空格，库里存成 `'    1'`（右对齐）时 `WHERE 列 = '1'` 静默 0 行。判据与处置 → `knowledge/verify/silent-value.md` §四 第 13 条；改造存量时只改比较写法，不动取数形状。
- ⚠️ **一用 `@` 就进严格模式，选择列表必须逗号分隔**：`SELECT bukrs, butxt FROM …`。旧写法 `SELECT bukrs butxt FROM …`（空格分隔）在严格模式下报 **`The elements in the "SELECT LIST" list must be separated using commas.`**（实测原文一致）。据原样：存量老语句别顺手改，新增一律逗号。
  - ⚠️ **一句里出现 SQL 表达式 / `IS INITIAL`，整句按严格模式校**：子句顺序固定，`INTO` 必须在**最后**（查询通道的改写与拒收规则以工具回包为准，本册不复述）。
- `MOVE-CORRESPONDING` / `CORRESPONDING #( )` 在**取数之后**的搬移里可以用（本条只禁 SQL 的 `INTO CORRESPONDING FIELDS`）。

## 五、驱动集：`WITH` + CTE 取键，右边 `INNER JOIN` 补全

```abap
WITH +cte_data AS ( SELECT DISTINCT a~matnr FROM @gt_items AS a WHERE a~matnr <> '' )
  SELECT b~matnr, b~maktx
    FROM +cte_data AS a
    INNER JOIN makt AS b ON b~matnr = a~matnr
    INTO TABLE @DATA(lt_makt).
```

- ① CTE 体内只取**取数键**；② 名字固定 `+cte_data`（多个时第二个起 `+cte_<用途>`）；③ CTE 放 `FROM` 左边，补全表在右边 `INNER JOIN`；④ **内表可以出现在 CTE 体内但必须带别名**（`FROM @gt_items AS a`）—— 不写报 `An alias must be specified for 'GT_ITEMS'`。
- **不再**写「拷驱动集 → `SORT` → `DELETE ADJACENT DUPLICATES` → `FOR ALL ENTRIES`」：`SELECT DISTINCT` 已在取键侧做完去重。
- 为什么：判空问题从根上消失（空驱动集 ⇒ 结果为空； 不像 `FOR ALL ENTRIES` 那样空表 ⇒ 条件被忽略 ⇒ 全表查 —— 实测：驱动集空时 `SELECT … FOR ALL ENTRIES` 返回 3 行 / 表里 3 行，一行不少），且少一次落地。
- ⚠️ **行数语义要对齐**：`FOR ALL ENTRIES` 的结果等同 `DISTINCT`，JOIN **不等同** ⇒ 去重必须在**驱动集那一侧**做完，否则重复键会把结果放大（实测：同一份含两条重复键的驱动集，`FOR ALL ENTRIES` 返 1 行，`INNER JOIN @lt` 返 2 行）。内表作 JOIN 伙伴时，驱动集的主键声明会被忽略（编译警告 `The primary key of "LT_DRV" is ignored …`）。
- ⚠️ **驱动集必须是不带表头行的内表**（带表头行报 `Tables with headers are not allowed.`）。
- ⚠️ 取键的 `WHERE` 只排除「本不该参与匹配」的空键；字段本身允许空值时**不要**加条件 —— 加了就静默少数据。
- ⚠️ **版本门槛**：`WITH` + 内表作 JOIN 表只在较新版本支持（不背版本号）。做法是**写下去让语法检查与 ATC 判**；目标系统不支持时，取键那一步回到老写法（驱动集转 range，或 `FOR ALL ENTRIES` + 先 `SORT` / `DELETE ADJACENT DUPLICATES`）—— **去重仍必须在驱动集那一侧**。
- ⚠️ **老 release 的三条语法边界（7.50 实测）**：① `@` 宿主变量不能与未转义宿主变量混用 —— 同一语句要么全用 `@`，要么全用经典写法；② `IN <range>` 之后不接 `UP TO n ROWS`（报 `"UP" 在此处无效`）—— 把 `UP TO` 留给不带 range 的查询，或把区间改成 `BETWEEN`；③ `SELECT … INTO <结构>` 的列序 / 类型不匹配：7.50 只警告，8.16 报错 —— 用局部结构按 select list 列序声明。三条都在激活时才报，先按目标 release 的写法写完再激活。

## 六、表有替代对象时改用替代对象

- 检查报 `has a replacement object` ⇒ 按 **entity 名**取数（别写过时的 SQL 视图名）；`TYPES` 里的字段引用不动，换后核对字段名与语义。
- 此条**只告警、不阻断激活** ⇒ **「能激活」≠「不用改」**。
- **FS / 设计文档指定了旧表** → 交用户裁决，不自己换。

## 七、候选值：追字段的「检查表 / 值表」

判据是 DDIC 声明：**字段级检查表（`DD03L-CHECKTABLE`）→ 空则数据元素 / 域的值表（`DD04L-ENTITYTAB`）**；两者都空 = **无定义表**，改用固定域枚举或有界窗口。

- **不许**用「哪张表有数据 / 数据量大」挑表 —— 业务表按量增长，为凑候选做 `DISTINCT` = 大范围扫描 + 排序去重；定义表是配置量级。语义上业务表只给「恰好有数据」的集合，而候选要表达**定义域**（没有数据的会计年度同样合法）。
- **必须按「具体表 + 字段」查**：同名字段可挂不同数据元素 —— 例如某表的 `WERKS` 用的是外部工厂元素（检查表为空），别处的同名键字段检查表也为空。
- 两条都空 ⇒ 无定义表：固定域（期间 01–12）直接枚举；无边界域（会计年度）给有界窗口并留兜底。
- **值表只是「参考表」**，不等于业务上最合适的取值源：真要「只列有数据的值」属业务口径 → 交人工确认。
- 最省事的落地 = `SELECT-OPTIONS ... FOR <表>-<字段>` （参考字段自带值帮助 → `knowledge/build/selection-screen-dynamic.md` §二）。

## 八、缓存表增强流

1. 主取数 → 缓存表（**不带表头行**）。
2. 缓存表补附加字段：批量取（CTE 直接 `FROM @缓存表`），**不重复上游已有限制**。
3. `LOOP` 缓存表 → 输出表：`APPEND INITIAL LINE` + `MOVE-CORRESPONDING`。

```abap
LOOP AT lt_base ASSIGNING FIELD-SYMBOL(<fs_base>).
  APPEND INITIAL LINE TO gt_items ASSIGNING FIELD-SYMBOL(<fs_new>).
  MOVE-CORRESPONDING <fs_base> TO <fs_new>.
ENDLOOP.
```

- **不许整表赋值式搬运**（`lt_drv = CORRESPONDING #( itab_items[] )`，连带自造中转结构与类型）。
- **不许补字段时重复上游已有限制**（上游已限 `s_werks` ⇒ 取文本表不再限）。
- **每个取数过程各自成立**；不许在 `FORM` 里另立「先收窄驱动集 + 二次整表搬入」的形状。
- 附加主数据**直接按业务键关联**，不绕多层。
- 内联 `DATA(...)` 只给无关紧要、随取随用的值；核心 / 复用数据显式声明。
