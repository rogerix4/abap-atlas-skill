# 取单据数据：定键 → 取头项 → 取状态 → 核真值

> 一句话：**键一律以 `DD03L` 为准**，差一个键字段 = 跨年 / 跨记录串行且不报错。
> 状态语义 → `status.md`；主数据 → `master-data.md`；价格条件 → `cross-objects.md`。

## 一、单据 → 表与键（`DD03L` 核过）

| 单据 | 抬头 | 项目 | 项目键 |
|---|---|---|---|
| 采购申请 | `EBAN` | `EBKN` | `BANFN + BNFPO + **ZEBKN**`（账户分配序号） |
| 采购订单 | `EKKO` | `EKPO` | `EBELN + EBELP`（**5 位**） |
| 预留 | `RKPF` | `RESB` | `RSNUM + RSPOS + **RSART**` |
| 物料凭证 | `MKPF` | `MSEG` | `MBLNR + MJAHR + ZEILE` |
| 发票校验 | `RBKP` | `RSEG` | `BELNR + GJAHR + BUZEI` |
| 生产订单 | `AUFK` / `AFKO` | `AFPO` | `AUFNR`（+ `POSNR`） |
| 会计凭证 | `BKPF` | `BSEG` | `BUKRS + BELNR + GJAHR + BUZEI` |

⚠️ **抬头键不是「公司代码 + 凭证号」的通用形**：`MKPF` = `MBLNR + MJAHR` · `RBKP` = `BELNR + GJAHR`（**键里没有 `BUKRS`**）· `RKPF` 只有 `RSNUM`；`RESB` 比常见写法**多一个 `RSART`**。

**抬头行数 ≠ 项目行数**（核对行数时最常撞上的口径差）：一个抬头挂 N 个项目 ⇒

```text
COUNT(<项目表>) − COUNT(<抬头表>) = Σ(每个抬头的项目数 − 1) ≥ 0
```

- 复核式：`SELECT mblnr, mjahr, COUNT(*) FROM mseg GROUP BY mblnr, mjahr`，拿它与抬头表行数对；**差额不会是负数**，为负就是键写错或被条件截断。
- 所以「报表行数比 SE16 少」先分清在数哪一层：数抬头、数项目、还是按期间 / 年度 `GROUP BY` 后的分组 —— 分组数必然最少。

## 二、骨架（照抄）

```abap
" ① 采购订单：抬头 + 项目
SELECT a~ebeln, a~bukrs, a~ekorg, a~bsart, a~lifnr,
       b~ebelp, b~matnr, b~werks, b~lgort, b~menge, b~meins, b~netpr
  FROM ekko AS a
    INNER JOIN ekpo AS b ON b~ebeln = a~ebeln
  WHERE a~ebeln IN @s_ebeln
  INTO TABLE @DATA(lt_po).

" ② 物料凭证：抬头 + 项目
SELECT a~mblnr, a~mjahr, a~budat, a~usnam,
       b~zeile, b~bwart, b~matnr, b~werks, b~lgort, b~menge, b~meins, b~aufnr, b~rsnum
  FROM nsdm_v_mkpf AS a
    INNER JOIN nsdm_v_mseg AS b ON b~mblnr = a~mblnr AND b~mjahr = a~mjahr
  WHERE a~budat IN @s_budat
  INTO TABLE @DATA(lt_matdoc).

" ③ 评估值：先用工厂查评估范围，再按 BWKEY 关联
SELECT werks, bwkey FROM t001w WHERE werks IN @s_werks INTO TABLE @DATA(lt_valarea).
SELECT b~werks, a~matnr, a~bwtar, a~vprsv, a~stprs, a~verpr, a~salk3
  FROM mbew AS a
    INNER JOIN t001w AS b ON b~bwkey = a~bwkey
  WHERE b~werks IN @s_werks
  INTO TABLE @DATA(lt_valuation).
```

**三条陷阱**

- **`EKPO` 与 `LIPS` 不能直接连**：`EKPO-EBELP` **5 位**、`LIPS-VGPOS` **6 位** ⇒ 先把短的一侧补到同宽，否则永远匹配不上。
- **计划交货日期在 `EKET`，不在 `EKPO`**：`EKET-EINDT`（按计划行，一行订单可有多个交货日期）；`EKPO` 里没有 `EINDT` 这个字段。要「每行一个日期」先决定取最早 / 最晚计划行。
- **币种在抬头的 `EKKO-WAERS`，`EKPO` 没有币种字段**（`DD03L` 查 `EKPO` 的 `%WAER%` 为 0 行）。取采购订单明细时币种要从 `EKKO` 带下来，不能写 `EKPO-WAERS`，也不要在明细里自己拼一个。
- **`BWKEY`（评估范围）不是工厂号** ⇒ 一律用工厂去查（`T001W.BWKEY`）。
- **物料凭证按系统选表**：新 S/4 用 `NSDM_E_MKPF` / `NSDM_E_MSEG`（代理对象，只有高版本有）；否则用兼容视图 `NSDM_V_*` 或新单表 `MATDOC`。**先用 `DD02L` 看哪个在这套系统里**。

## 三、状态与日期

| 要什么 | 怎么取 |
|---|---|
| **当前**有哪些状态 | `JEST` + `AND inact = @space` |
| 该状态**曾经**发生过 | `JEST`，**不带** `INACT` 条件 |
| 某状态**何时生效 / 取消** | `JCDS` 按 `UDATE` 倒序去重（同日多条要带 `UTIME` / `CHGNR`） |
| **最后一次收货** | 物料凭证行 `WHERE bwart IN ( '101', '131' )` → `SORT BY aufnr budat DESCENDING` → `DELETE ADJACENT DUPLICATES COMPARING aufnr` |

- **`INACT` 非空 = 该状态曾被取消激活**；「取当前」与「取曾经」由 FS 决定，不是固定写法。
- **删除标记读 `I0076`（DLFL）就够**，别 OR 上 `I0013`（DLT）；「设」与「读」必须同码。
- `OBJNR` 靠 FM 拼或直接取（单据表本身就有 `OBJNR` 字段）→ `status.md` §五。

## 四、核真值

1. 同一条件换 `COUNT(*)` 再查一次，两个数对得上才算取全。
2. 抽 3 行看**语义**（不是看有没有值）：`EBELP` 位数、`BWART`、状态码是否落在预期集合。
3. **单据表属保护数据**：能改用聚合（`COUNT` / `SUM`）就改。
4. ⚠️ **取数通道有上限**：预览对**每一组不同列集**都新建临时子程序池，同一会话十几次即满（`GENERATE_SUBPOOL_DIR_FULL`）⇒ 合并同列集的查询，或换会话。
5. ⚠️ **开发系统单据表常是空的**（`EKPO` / `MSEG` / `JEST` 0 行）⇒ 在 DEV 只能验**结构**，数据要对到 QAS / PRD 核。

## 五、怎么核键（每一条都能当场验）

1. 表在不在 / 表描述 → `DD02L`（`TABNAME` · `TABCLASS` · `AS4LOCAL`）。
2. 键是哪几个字段 → `DD03L` 的 `KEYFLAG = 'X'`。
3. 字段类型 / 长度（判断能不能直接 join）→ `DD03L` 的 `ROLLNAME` / `LENG`。
4. 外键关系 → `DD05S`（字段级）/ `DD08L`（检查表）。
5. 替代对象 → 读表的替代对象标注。
6. 别人的标准代码怎么连的 → 在标准程序里搜表名。

> 栏位上的日期不算验证；**键写错的后果是不报错、静默取错数据** —— 这一条才是真核。
