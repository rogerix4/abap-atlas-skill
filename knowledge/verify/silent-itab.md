# 静默错：内表 · 字段符号 · 循环

> 一句话：**内表的静默错几乎都在「表类型 × 键 × 工作区」这三样上**；掉程序的那几条也在这里。
> 数据 / 类型 / 字符串 / SQL → `silent-value.md`；内表基础写法 → `knowledge/build/itab.md`。

## 一、表类型 × 键 × 工作区

| 现象 | 真因 | 处置 |
|---|---|---|
| `AT NEW` / `AT END OF` 分组不对 | 分组键 = `compi` **加上它左边全部组件** ⇒ 字段必须在结构**最前面、按使用顺序连续声明**，且 `LOOP` 前**必须按该顺序 `SORT`**（实测：`A,B,A` 未排序 ⇒ 3 组；`SORT BY k` 后 ⇒ 2 组） | 按 `AT` 顺序声明 + 先 `SORT`；整表正好有序时改用 `LOOP AT … GROUP BY` |
| `AT` 混 `WHERE` / `FROM` / `TO` 分组不对 | `AT` 的断点判定**不评估限制条件**（按整表算组）。实测：`A1 A2 B3` 按 `v = 2` 过滤后只处理 1 行，`AT NEW` **一次都没触发** | 先 `DELETE … WHERE`（或收成新内表）再整表 `LOOP`；别混用 |
| 进 `AT` 块后某些字段变 `*` 或 `0` | **仅当 `LOOP … INTO wa`**：`AT` 块内分组键右侧组件 —— 扁平字符型（`c/n/d/t`）**每位填 `*`**；其余（数字 / `x` / `string` / 深类型）→ 初始值（`string` 是空串不是 `*`）。实测：`c` 组件得 `*`、`i` 组件得 `0` | 用 `ASSIGNING FIELD-SYMBOL(<fs>)` / `REFERENCE INTO` 取代 `INTO wa` |
| `LOOP` 里插行 → 死循环 / `sy-tabix` 错位 | 当前行后面插入的行会被后续处理；插前面计数器 +1、删前面 −1 | 循环内只收集、循环外 `APPEND LINES OF`；别依赖 `sy-tabix` |
| `COLLECT` 编译不过 | 硬前提：**非主键分量必须全是数字型**；主键默认 standard key（所有字符 / 字节型字段） | 结构里只留键 + 数字字段；汇总改用 sorted（唯一键）/ hashed 表 |
| 向唯一键表插重复后行为不一致 | 三层：① `INSERT INTO TABLE` 撞**唯一主键** ⇒ 不插、`sy-subrc = 4`（静默）；② 撞**唯一次级键** ⇒ 可捕获 `CX_SY_ITAB_DUPLICATE_KEY`；③ 按索引插单行 / 成块插多行 ⇒ **不可捕获运行时错误** `ITAB_DUPLICATE_KEY_IDX_OP`。`UNIQUE` 主键只能声明在 SORTED / HASHED 表上（`STANDARD TABLE … WITH UNIQUE KEY` 编译期就被拒） | 要覆盖用 `MODIFY TABLE`；要可重复就别用 `UNIQUE`；只有「主键单行」能判 `sy-subrc` |
| `APPEND` 撞唯一键 → 不可捕获异常 | 与 `INSERT` 完全不是一回事（抛 `ITAB_DUPLICATE_KEY_IDX_OP`） | 别照抄 `INSERT` 的容错；先 `line_exists( )` 自查 |
| `APPEND` 到排序表 / 哈希表 | 排序表：只接受「符合顺序且不重复」的行，否则运行期 `ITAB_ILLEGAL_SORT_ORDER`（实测 APPEND 乱序即转储）；哈希表：`APPEND` **编译期**就拒（`Explicit or implicit index operations cannot be used on tables with types "HASHED TABLE" or "ANY TABLE"`）。典型触发是驱动集里先塞「只填部分键」的行 | 排序表按序填、哈希表用 `INSERT INTO TABLE`；只当驱动集就别声明成排序表 |
| `APPEND … SORTED BY` 做排行榜没反应 | 该附加项只在**标准表 + 给了工作区**时有效；⚠️ `INITIAL SIZE` 为 0（默认）时**整条语句被忽略**（实测一行都进不去）；> 0 时按该字段**降序**维护、满员后丢掉末尾（最小值）—— 实测 `INITIAL SIZE 5` 追加 `v = 1..6` ⇒ 留 5 行、末行 `v = 2`，也就是天然的 top-N | 排行榜必须显式 `INITIAL SIZE n`（n > 0） |
| 改排序表 / 哈希表的键字段 ⇒ 不可捕获异常 | 这两类表的（主）键字段**只读**，经字段符号赋值即 `MOVE_TO_LIT_NOTALLOWED_NODATA`；次级键字段只在**该次级键被使用时**只读 | 先 `DELETE` 再 `INSERT`；传整行前先判表类型 |
| `INSERT` / `MODIFY` / `DELETE` 后读 `sy-tabix` | 这三个语句**都不设置** `sy-tabix`（只有 `APPEND` 会设）；哈希表的 `sy-tabix` 恒为 0。实测：`READ INDEX 2` 后为 2，`MODIFY` / `INSERT` / `DELETE` 之后仍为 2；哈希表 `READ` 后为 0 | 需要位置自己记；别拿 `sy-tabix` 判「第几行」 |
| `MODIFY` / `DELETE` 没自动挑键 | 键 / 索引必须写明；不带 `TABLE` 在 `LOOP AT` 里语法合法但语义是「索引访问、隐式改当前行」 | 按某个键改就写 `TABLE` / `USING KEY` |
| 以为 `DELETE` 会把内存还回去 | `DELETE` **不释放**内表内存；删空的表 `IS INITIAL` 为真但仍占内存 | 要还内存用 `FREE`（`CLEAR` 保留 `INITIAL SIZE` 那部分） |
| 带头表行的内表 `CLEAR` 后行还在 | 必须写 `dobj[]` 才删行；`LOOP AT itab` / `MODIFY itab` / `READ TABLE itab` 省工作区时隐式用表头行（⚠️ 这种表在 OO 上下文里直接编译不过：`Tables with headers are no longer supported in an OO context`） | 用 `CLEAR itab[]`； 新代码别用带表头行的类型，一律显式工作区 |

## 二、循环与匹配

1. **标准表 `BINARY SEARCH` 前必须先 `SORT`**：没排序就二分，结果错且不报错（实测：`A,C,B` 上找 `B`，二分 `sy-subrc = 4` 找不到，线性搜索 `sy-subrc = 0`）。
2. **`DELETE ADJACENT DUPLICATES USING KEY` 的访问顺序看键类型**：排序次级键按该索引行号升序；**哈希次级键按插入顺序** ⇒ 靠先 `SORT` 再 `USING KEY` 的做法在次级哈希键下静默失效。
3. **动态分量名只含空格 ⇒ 该分量被静默忽略**：少一个键分量就删错 / 改错行。
4. **「按 A 去重、按 A 的子集匹配」⇒ 取错、取不全**：汇总表按 `LIFNR + WERKS + EKGRP` 去重、消费处只按 `LIFNR + EKGRP` 匹配 ⇒ 同一供应商跨两个工厂时两行都被追加，抬头行数翻倍且不报错。判据：**匹配用的键集合必须等于去重 / 排序用的键集合**。
5. **`COLLECT` 只适合「也用 `COLLECT` 填充」的表**：标准表的临时哈希管理一旦被别的写操作失效就退化成线性查找；要压缩就 `LOOP AT … MODIFY … TRANSPORTING`。
6. **`LOOP` 里改整个表体**：同一个过程里直接 `CLEAR` / `FREE` 被循环的那张表，**编译期**就被拒（`The table "LT" cannot be deleted or overwritten within a LOOP across itself`）；绕开编译器（经字段符号 / 跨例程）则不报错，**循环当场结束** —— 实测三行表在第一次迭代里清空，结果迭代 1 次、表空。循环内不整表写。
7. **`ASSIGN` 的访问权限只在语句处检查一次**：之后字段符号可传出去、在任何位置访问该对象而不再复查。类外不要发布 `private` / 只读属性的字段符号；`CONSTANTS` / 只读输入参数 / `FINAL` 变量无法经字段符号变可写。
8. **`SUM` 的求和范围是「当前组」**：在 `AT … ENDAT` 内是对该组求和；**不在 `AT` 里时按整表求和**（LOOP 里直接 `SUM` 得到全表合计，不是当前行）。结果写回工作区的**每个数值型非键组件** ⇒ 读错组件会看到 0；行类型含嵌套内表组件时不能用。
9. **`LOOP` 的表引用在进循环时锁定**：用引用变量给表时整个循环都用进入时那张表；表若是方法返回值 / 构造表达式 / 表表达式，语句之后不能再访问。
10. **整表赋给 `WITH UNIQUE KEY` 的哈希表 ⇒ 源键重复当场 dump**（`ITAB_DUPLICATE_KEY`）：`lt_map = lt_std` 是整表复制，源里一旦有重复键（尤其空键）就终止且**不给行号**。要么声明 `WITH NON-UNIQUE` / `EMPTY KEY`，要么先滤掉空键。
11. **`INSERT INITIAL LINE INTO TABLE <唯一键哈希表> ASSIGNING <fs>` 后不能给键字段赋值**：指向行的键字段只读，赋值即 `MOVE_TO_LIT_NOTALLOWED_NODATA`。用 `INSERT VALUE #( key = … ) INTO TABLE … ASSIGNING <fs>` 一次带键插入。
12. **别拿类型名当变量名用**：`TYPES: tyt_keys TYPE SORTED TABLE OF …` 再 `DATA lt_keys TYPE tyt_keys`，看 `APPEND lt_keys` 很容易漏判 ⇒ 判「是不是有序表」要顺着 `TYPE` 再走一层。

## 三、赋值与转换

1. **`MOVE-CORRESPONDING` 的内表变体会给出「半截数据」**：不写 `KEEPING TARGET LINES` 时目标表先被删空、再插入与源同数的初始行；**若某行至少一个组件转换出错 ⇒ 该行不赋值，且其后所有行也都不赋值**，同时补初始行 ⇒ 后半段全是初始行且不报错。
2. **自己赋给自己 = 语句被完全忽略**：`MOVE-CORRESPONDING itab TO itab` 不是「先删空再填」。
3. **带表头行的内表作操作数时，用的是表头行**，不是表体。
4. **`PERCENTAGE` 三条静默行为**：① 任一侧不是字符型 ⇒ 附加项被忽略（退化成整串赋值）；② `perc ≤ 0` ⇒ 一个字符都不赋；③ `perc ≥ 100` ⇒ 整串赋值。要按比例截取改用子串函数。⚠️ 这条只在过程式代码里成立：OO 上下文里 `MOVE ... PERCENTAGE` 直接编译不过。
5. **`PACK` / `UNPACK` 与基本类型转换规则相反**：都**完全忽略 `source` 的小数分隔符**；`UNPACK` 目标多余位在左侧补 `0`、长度不足从左边截断。别拿它们做通用格式转换。

## 四、没命中时怎么定位

1. **编译期** → 把系统里那份源码读回来（报错文本指向别处）；诊断一次常只报第一条。
2. **运行期 dump** → 看 ST22 的**原文**与归属（`adt_dump`）。
3. **慢 / 超时** → `adt_trace` / `adt_application_log` / `adt_dump` + `knowledge/build/performance.md`。
4. **结果不对但没报错** → 按「最近改过什么」逐条对；用搜索找同类写法对照，再回本册逐现象对号。
5. **追「我写的 `MEMORY ID` 谁在读」** → 在 `EXPORT … TO MEMORY ID` 处设语句断点，再在 `IMPORT` 上设断点。
6. **新增真实报错** → 原文 + 归属 + 处理补进本册对应段，别只留异常名。
