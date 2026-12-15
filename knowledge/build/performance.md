# 性能相关写法

> 一句话：**取数一次到位、循环里不碰 DB、内表读用二分或哈希、就地改行用字段符号。**
> 语句形状 / 驱动集 / 禁用语句 → `sql.md`。

## 一、单行取数：`SELECT SINGLE` ↔ `UP TO 1 ROWS`

| 要什么 | 用哪个 | 为什么 |
|---|---|---|
| 一份被**完整指定**的行（主键字段全在 `WHERE` 里） | **`SELECT SINGLE`** | 可按单行读优化；行指定完全时比只指定部分主键更快 |
| 从一组行里**最多取一行** | **`SELECT … UP TO 1 ROWS` + 必须带 `ORDER BY`** | `SINGLE` 不能与 `ORDER BY` 同用 ⇒ 非唯一选择时取到哪行**不确定**（文档原话 *at random*） |
| 只判「有没有」 | `SELECT SINGLE` + 只选一个常量 | 不开口循环、不必导进内表 |

- `SINGLE` 与不带 `ORDER BY` 的 `UP TO 1 ROWS` 结果集相同；差别只在能不能定顺序 / 能不能按单行读优化。性能差可忽略（文档原话 *in practice…usually be ignored*）。
- 系统自带计时对比程序 **`DEMO_SELECT_SINGLE_VS_UP_TO`**（包 `SABAPDEMOS`）—— 跑一遍拿本系统的数字，不用背结论。
- ⚠️ 扩展程序检查（SLIN）会对「没定位到唯一行」的 `SINGLE` 报警告：那是提醒 `WHERE` 没写全主键，不是语法错。

## 二、禁止的取数写法

| 禁止 | 改成 |
|---|---|
| `SELECT … ENDSELECT.` + `EXIT` 取一条 | `SELECT SINGLE`（全主键）或 `UP TO 1 ROWS` + `ORDER BY` |
| 循环里 `CHECK` 过滤 | 条件放 `WHERE`（数据库才用得上索引） |
| `SELECT *` | 只列需要的字段 |
| 逐行 `SELECT` 再 `APPEND` | `SELECT … INTO TABLE` |
| 循环里 `INSERT` / `UPDATE` 单行 | 数组操作（`INSERT … FROM TABLE` · 列更新） |
| 嵌套 `SELECT` 读逻辑关联的表 | 一层连接，或走视图 |
| `FOR ALL ENTRIES` 前不判空 | 先 `IF lt[] IS NOT INITIAL`（实测：空驱动集不回空，而是把条件丢掉、返回**全表**） |
| 求和 / 最大 / 计数在应用层循环算 | 聚合函数（`SUM` / `MAX` / `COUNT`） |
| 只读表 `BYPASSING BUFFER` | 让表缓冲生效 |
| 无过滤条件全表取 | **按驱动集取**：`WHERE`（主键 / 索引）· `FOR ALL ENTRIES`（先判空）· `UP TO n ROWS`。小配置表一样不许裸取 |

- `UPDATE` 建议列更新（`SET f = …`），不要整行 `UPDATE … FROM wa`。
- `WHERE` 优先主键、其次索引字段，用 `AND` 连接；别写过于复杂的条件。

## 三、内表操作

- **循环体内零 DB 访问**：先批量取进内表，循环里只 `READ TABLE`；要补齐的字段先在取出的内表上做完，再落输出内表。
- 记录多（> 20）别线性查找：先 `SORT` + `BINARY SEARCH`，或用 `SORTED TABLE` / `HASHED TABLE`。单条读用哈希表（O(1)）；按部分键循环用排序表。
- **嵌套循环内层**按序选：① `GROUP BY` → ② `USING KEY` → ③ 二分块式扫描（顺序不得颠倒）。
- **就地改行用 `ASSIGNING FIELD-SYMBOL(<fs_…>)`**，不要 `INTO ls_` 改完再 `MODIFY`。
- **只读也一样**：`LOOP AT` / `READ TABLE` 默认 `ASSIGNING FIELD-SYMBOL(<fs_…>)`；只有必须拿副本才 `INTO ls_`（典型只有 `COLLECT` 的工作区）。
- 更新内表用 `MODIFY … TRANSPORTING f1 f2`；汇总用 `COLLECT`（字符字段在前、数值字段在后）。
- 整表追加 `APPEND LINES OF lt1[] TO lt2[]`；整表复制 `lt2[] = lt1[]`；新造一行 `APPEND INITIAL LINE TO lt2[] ASSIGNING FIELD-SYMBOL(<fs_new>)` 后直接填。
- `SORT` **必须指定字段**，不许裸排。
- 嵌套内表从上往下填（先填外层，再 `LOOP … ASSIGNING` 直填内层）。

## 四、其他语句

- 多分支用 `CASE`（清晰且略快），**必须带 `OTHERS`**。
- 能用 `WHILE` 替 `DO` + `EXIT` 就用。
- 比较的两个操作数建议类型相同（字符 vs 字符快于字符 vs 数字）。

## 五、跨客户端读取：用 `USING …`

| 加法 | 含义 | 限制 |
|---|---|---|
| `FROM <源> USING CLIENT <clnt>` | 按指定 client 读 | `clnt` 必须 `c` 长 3；`sy-mandt` 不能直接写 |
| `USING CLIENTS IN @<range_tab>` | 按 range 读 | **range 为空 = 读所有 client**；`low` / `high` 须 `c` 长 3 |
| `USING CLIENTS IN T000` | 按系统表 `T000` 的 `MANDT` 读 | — |
| `USING ALL CLIENTS` | 不看 client 列，全读 | 不能用于 CDS 视图实体 |

- **位置固定**：单数据源时紧跟数据源；`JOIN` 时跟在最后一个 `ON` 之后。
- 每个查询只能切一次，作用于该查询里所有 client 相关数据源。
- 静态数据源且无 client 相关对象时写 `USING` 是语法错；动态数据源则被忽略。
- `USING CLIENT` 不能用于带 CDS 角色 / 启用了访问控制的实体（除非 `#NOT_ALLOWED` 或 `WITH PRIVILEGED ACCESS`）。
- 访问「没有 client 列的 client 相关 CDS 实体」要加 `EXPOSE CLIENT AS <列名>`。
- ⚠️ **`CLIENT SPECIFIED` 已废弃、不要再用**：它完全关掉隐式 client 处理。要换 client 就用 `USING`。

## 六、版本状态

- `BINARY SEARCH` · `UP TO 1 ROWS` · `SELECT … ENDSELECT` · `COLLECT` **都还能编译** —— 禁与不禁是口径选择，不是编译器拦。
- ATC（`DEFAULT`）对「大表无 `WHERE`」报 **Error**（检查项 *Analysis of WHERE Condition for SELECT*）⇒ 无 `WHERE` 的全表读在评审里过不去。

## 七、`LOOP AT … WHERE` 一律按未优化处理

- **顶层同样适用**：`LOOP AT itab WHERE …`（不在任何循环里）也是全表扫 —— `WHERE` 不参与二分。
- 循环里再写 `LOOP AT itab ASSIGNING <fs> WHERE …` 是 O(外层行 × 内表行)。
- 做法：按 `WHERE` 条件先把子集**单独建一张表** + `SORT` 成完整键序 + `READ TABLE … BINARY SEARCH`；「取第一条」用 `READ TABLE`，不用 `LOOP … EXIT`。
- 同一内表若被两处按**不同键**读 ⇒ 各建一份排序副本。
- ⚠️ **条件正好是已 `SORT` 键序的前缀时**，`LOOP … WHERE` 与 `READ … BINARY SEARCH` 等价 —— 此时本节只是提醒：用户明确要保留、或这段只为挑少数非空行，就照写并在答复里说明。条件落在排序键之外仍要按上面改。
