# 状态、变更历史与状态码

> 一句话：**当前状态在 `JEST`（键里没有 `CHGNR`），「何时变」在 `JCDS`；删除标记读 `I0076`。**
> 键与字段一律现查 → `documents.md` §五。

## 一、当前状态 `JEST`

```text
任何对象：JEST.OBJNR ─ AUFK.OBJNR / AFVC.OBJNR / RESB.OBJNR …
系统状态：JEST.STAT = 'I' + 4 位 ─ TJ02.ISTAT，文本 ─ TJ02T
用户状态：JEST.STAT = 'E' + 4 位 ─ TJ30.ESTAT，文本 ─ TJ30T（TJ30 键 = MANDT + STSMA + ESTAT，**没有 OBJNR**）
```

- **`JEST` 主键 = `MANDT` + `OBJNR` + `STAT`**（**键里没有 `CHGNR`**）：一个对象 × 一个状态 = 一行；`INACT` 与 `CHGNR` 都是**非键字段**。
  ⚠️ 别把 `JEST` 与 `JCDS` 的键搞混 —— **`CHGNR` 进键的是 `JCDS`**。
- **`INACT` 的语义**：该状态**曾经生效过、后来被取消激活** ⇒ 判「当前状态」必须排除 `INACT`。
- **取「当前」还是「曾经」由 FS 决定**：取当前 → 排除 `INACT`；取「曾经发生过」→ **不能**排除。
- 写法：要排除时**显式** `AND inact = @space`，不依赖隐式补空格。

## 二、变更历史 `JCDS`

```text
JCDS 键 = MANDT + OBJNR + STAT + CHGNR
字段：USNAM / UDATE(DATS) / UTIME / TCODE / INACT / CHIND
JCDS.OBJNR 与 JEST 同一个 OBJNR；别再回 JEST 找日期
```

| 需求 | 取法 |
|---|---|
| 该对象**当前**有哪些状态 | `JEST`，`AND inact = @space` |
| 该状态**是否曾经发生过**（含已取消） | `JEST`，**不带** `INACT` 条件 |
| 某状态**当前仍生效时的最近日期** | `JCDS`，`AND inact = @space` → 按 `UDATE` 取最近 |

- 同一对象、同一状态**同日多条**时，单按 `UDATE` 排不出最后一笔 ⇒ 临时结果要带 `UTIME` / `CHGNR`，并按目标系统确认的顺序排。
- 调用方要明确「状态码范围为空」的业务含义：若表示不取任何状态，就显式处理为空结果，不要依赖未说明的空范围行为。

```abap
IF lt_orders IS NOT INITIAL.
  SELECT a~aufnr, b~stat, b~udate
    FROM aufk AS a
      INNER JOIN jcds AS b ON b~objnr = a~objnr
    FOR ALL ENTRIES IN @lt_orders
    WHERE a~aufnr = @lt_orders-aufnr
      AND b~stat  IN @lr_stat_codes
      AND b~inact = @space
    INTO TABLE @lt_stat_change.
  SORT lt_stat_change BY aufnr stat udate DESCENDING.
  DELETE ADJACENT DUPLICATES FROM lt_stat_change COMPARING aufnr stat.
ENDIF.
```

## 三、常用系统状态码

⚠️ **两个「删除」码不是一回事，而且有先后**：

- 官方是**两步**：先 **DLFL（`I0076`，可撤销）**，再 **DLT（`I0013`，不可撤销）**；**有 DLT 必有 DLFL** ⇒ 判「是否已设删除」**读 DLFL 就够**。
- **程序里「设」与「读」必须同码**：`BAPI_PRODORD_SET_DELETION_FLAG` / CO02 设的是 **DLFL**；读时错写 `I0013`，**重跑报表就显示「未删除」**。
- **关闭（CLSD）的官方前置是「`REL` 或 `TECO`」**，另有余额为 0、无未清采购等条件。

> ⚠️ **状态码别凭记忆写** —— 短名 / 文本用 `TJ02T` 现查。

## 四、历史表 `H`

主表有并行历史表，**键相同 + 日期 / 期间维度**：`MARD`/`MARDH` · `MBEW`/`MBEWH` · `MSKU`/`MSKUH` · `MSSA`/`MSSAH` · `MCHB`/`MCHBH` · `MCSD`/`MCSDH` · `MSPR`/`MSPRH` · `MKOL`/`MKOLH` · `MSLB`/`MSLBH` · `QBEW`/`QBEWH` · `EBEW`/`EBEWH` · `MARC`/`MARCH`。

**判据**：当前值取主表，历史值取 `H` 表。

## 五、用 FM 读状态（`OBJNR` 怎么拼）

- `OBJNR` = **对象类型 + 关键字段值**，两条硬规则：**关键字段必须补前导零**；**关键字段为空或是抬头时用 `0` 填充**。对象类型表 = **`TBO00`**。
  - 生产订单 `9120042352` → `OR` + `009120042352`；销售订单 `2700000188` → `VB` + `2700000188` + `000000`。
- **现成 FM**（`OBJNR` 拼错时会返空 / 报错，比手写 SQL 好排）：
  - **`STATUS_READ`** —— 读对象状态（内部读 `JSTO` / `JEST`）
  - **`STATUS_TEXT_EDIT`** —— 把 4 位状态码拼成一行 40 字符文本
  - **`STATUS_CHECK`** —— 只做检查
- **任何单据的「全套状态」都走同一条路**：状态一律在 `JEST`，差别只在**怎么一次拿到该单据所有层级的 `OBJNR` 清单**：
  - **生产工单**：`CO_DB_ORDER_PRE_READ` 一次取回抬头 / 顺序 / 工序 / 子工序 / 检验特性等对象（`TCA11` 的 `FLG_*` 选层级，`T490_IMP` 传 `TCODE` + `AUTYP`，`TRTYP_IMP = 'A'`）。
  - 读到的状态停在函数组 `SAPLBSVA` 的全局缓冲 `JEST_BUF[]` / `JSTO_BUF[]` 里 ⇒ **取完用 `STATUS_BUFFER_REFRESH` 复位**（同组；`i_free = 'X'` 时 `FREE` 而不是 `REFRESH`），否则下次调用拿到脏数据。`CO_BH_DATA_RESET` 复位的是订单联表缓冲（`CAUFV_BT` / `AFPO_BT` …），**不是状态缓冲**。
  - ⚠️ `ASSIGN '(SAPLBSVA)JEST_BUF[]' TO <fs>` 属抄近道 —— 正规做法是按 `OBJNR` 清单自己查。
- **行项目动作用工作区结构标**（BAPI / BDC）：`VBAPVB` / `VBAPD` 的 `UPDKZ`（数据元素 `UPDKZ_D`）—— `U` 更新 · `I` 插入 · `D` 删除。**透明表 `VBAP` 里没有 `UPDKZ`**。
