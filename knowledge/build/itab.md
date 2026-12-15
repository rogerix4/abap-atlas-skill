# 内表 · 结构 · 元素与域

> 一句话：**表类型用 `TYPE TABLE OF … WITH EMPTY KEY`（当带键表用的除外）；工作区每过程各声明；结构字段逐行写描述；类型只引 DDIC。**
> 声明位置 / 常量 / 全局边界 → `abap-core.md`；内表操作的静默错 → `knowledge/verify/silent-itab.md`。

## 一、内表必须用表类型声明

```abap
DATA lt_order_item TYPE TABLE OF ty_order_item WITH EMPTY KEY.
```

- **不写 `TYPE STANDARD TABLE OF`**（语义相同、多一个词）；排序 / 哈希表照写 `SORTED TABLE OF` / `HASHED TABLE OF`。
- 不用 `BEGIN OF … END OF` 直接当表。表类型**只在实际用到时立**（形参 / 内表声明）；声明了没人用的 `TYPES … tyt_…` 是冗余，删掉。
- ⚠️ **当「带键表」用的表不许 `EMPTY KEY`**：`COLLECT` 与 `READ TABLE … WITH TABLE KEY` 都要键，空主键编译直接拒（`OCCURS` 改 `WITH EMPTY KEY` 后同样被拒）。这类表写 `WITH DEFAULT KEY` 或显式 `WITH NON-UNIQUE KEY <字段…>`；**换键 = 换语义**，存量改造时逐 `FORM` 核。
- ⚠️ **传给老式 `FORM` 接口的实参表同样不许 `EMPTY KEY`**：`CONVERT_OTF` / `BAPI_*` 这类接口按「标准表 + 缺省键」声明形参，空主键实参类型不兼容，编译期就拒 ⇒ 写 `WITH DEFAULT KEY`。

## 二、表型选对，写操作才有意义

- `SORTED TABLE` 不用 `APPEND`（追加顺序与键序不符时运行期抛 `ITAB_ILLEGAL_SORT_ORDER`）；`HASHED TABLE` 只接受 `INSERT`（`APPEND` 到哈希表编译期就拒）。
- 只需当 `FOR ALL ENTRIES` 驱动集、不排序 ⇒ 别用排序表类型。

## 三、工作区

- **每个过程里单独声明**；**禁 `WITH HEADER LINE`**（新增行直接违规）。

## 四、结构字段逐行写描述

- `TYPES: BEGIN OF … END OF` / `CONSTANTS: BEGIN OF … END OF` / `DATA: BEGIN OF … END OF` 的**每个组件**都要行尾 `"` 描述（词义 / 单位 / 来源），不只是自定义字段。
- 字段名**与标准表字段一致**；结构字段按格式对齐。

## 五、内表当整表用时写 `[]`

`LOOP AT lt[]` · `SORT lt[] BY …` · `READ TABLE lt[]` · `APPEND … TO lt[]`。

- ⚠️ `INTO TABLE @DATA(lt_order_item)` **内联声明**出来的表同样算：后续也要写 `[]` —— 内联声明本身不带 `[]`，不构成例外。

## 六、字段符号名跟着它指向的内表

`<fs_order_item>` 对应 `lt_order_item` —— 去掉 `lt_` / `gt_` / `it_` / `ct_` / `et_` 前缀即可；单复数按同词根比：`LOOP AT lt_msg[] ASSIGNING <fs_msg>`，**不写** `<fs_txt>`。循环嵌套时取最末段：`LOOP AT <fs_order>-item[] ASSIGNING <fs_item>`。

## 七、ABAP SQL 里的 `[]` 按位置分

| 位置 | 写法 |
|---|---|
| `IN @范围表[]`（`SELECT-OPTIONS` 当范围条件） | **写 `[]`** |
| `FROM @itab` 当**数据源** | **不写**（写 `FROM @itab[]` 报 `"[]" is not valid here.`） |

## 八、类型来源只引 DDIC

- `TYPES` / `DATA` 的类型来源只能是标准表字段或数据元素（`TYPE <表>-<字段>`）—— 长度、域、转换例程、F1 一次到位。
- 出现裸 `CHAR*` / `NUMC*` / `DATS` / `DEC*` 一律视为违规；确实没有标准字段可引（纯计算中间量）才用内建类型，并在注释里写明来源。
- **同义元素按下游域挑**：同一语义会有多个元素、宽度不同 ⇒ 看这个值最后赋给谁、跟谁比较，取那个字段所在域的元素，**不按中文名意译**。自检：「这个值最后赋给谁？那个字段的数据元素是什么？」
  - 资产 / 过账期间用 `POPER`（NUMC 3）；月份用 `MONAT`（NUMC 2），只在纯展示时用。
  - ⚠️ **宽度选错的代价**：NUMC → NUMC 赋值自动补零、不报错，错处在编译期完全静默，F4 与域校验也跟着错位。
- **布尔量**用 `TYPE abap_bool` + `abap_true` / `abap_false`；不用 `'Y'` / `'N'`（`abap_true` = `'X'`、`abap_false` = 空，`'Y'` / `'N'` 与它们比较**恒为假**）。同一项目统一用 `abap_bool` 或 `abap_boolean` 一个。

## 九、多字段结构：先立类型，再声明对象

- 程序级多字段结构先 `TYPES: BEGIN OF ty_… END OF ty_…,` 立行类型，需要内表再给表类型；`DATA` 只引用类型名。
- 允许：单个 / 两三个字段的**本地**临时结构（`FORM` / 方法内自用）直接 `DATA BEGIN OF`。
- ⚠️ **不落库的单字段临时量不立类型**（局部标量 / 旗标）。
- 结构只要**跨过程用**（全局，或作形参行类型）就先立 `TYPES`。

## 十、元素与域怎么定（落 DDL 前跑完这张清单）

- **客户端字段**：DDL 里字段名就是你写的那串 ⇒ `key client : abap.clnt` 生成的是 `CLIENT` 而不是 `MANDT`，且 `abap.clnt` 是内置类型、**没有 F1 与字段标签**。⇒ 建表写 `key mandt : mandt not null`。
  - ⚠️ 本条只管网表 / 结构 DDL；**CDS 视图相反**：select list 里一个 client 列都不写，由框架隐式加（`knowledge/build/cds-modeling.md`）。
  - ⚠️ 字段**改名**属结构变更（删旧列 + 建新列），**表内已有数据不保证保留** ⇒ 新建时就写对。
- ⚠️ **复用已有元素要两条同时成立**：① 类型一致；② 字段描述与 FS 的字段名一致。缺一（例：借来的元素短文本是「复选框」而 FS 叫「选择」）⇒ **新建数据元素**，不许为省对象留着不匹配的标准名。
- **不为一次性用途自造新元素**：同一语义全系统只该有一个元素 —— 先查标准元素，没有就复用已建的 Z 元素。
- **域只在被表字段引用时才建**：值清单只被报表 / 校验程序用（不落表）⇒ 不建域，值 + 文本放代码侧常量。
- **值文本写在域的「固定值」清单里**（值 + 短文本），不写域自身的简短描述 —— 描述写「这个域是什么」，值文本才随 `DD07T` 被 F4 / F1 取到。
- 取域固定值：`DD_DOMVALUES_GET`（`DOMNAME` + `TEXT = 'X'` 才带文本、`LANGU` 给语言）→ 结果 `DD07V_TAB`（底层 `DD07L` / `DD07T`）。
- 动手顺序：列语义 → 逐个查定数据元素 → 写进设计 → **再**落 DDL。
