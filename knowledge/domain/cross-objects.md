# 跨对象：条件技术 · 地址 · 类特征 · 通用日记账

> 一句话：**条件记录走 `KONH → KNUMH → KONP → KOPOS`；地址主线是 `ADRC → 业务表`；S/4 的 CO 实际数据在 `ACDOCA`。**
> 键与字段一律现查 → `documents.md` §五。

## 一、销售价格 / 条件（14 表）

```text
KONH 条件抬头 ─ KNUMH ─ KONP 条件项目 ─ KOPOS ─ KONM 数量等级 / KONW 一维值比例
T685 条件类型 ─ KSCHL ─ T685A 附加数据、T681A 应用、T682/T682I/T682Z 存取顺序
T681V 条件使用；KNTYP 条件类别 ─ T685A；A304/A305 条件表（物料 / 客户物料，带审批状态）
```

即通用链：**`A***` / `KONH` → `KNUMH` → `KONP` → `KOPOS` → `KONM` / `KONW`**。

## 二、地址（ADRC 体系）

```text
ADRC 地址 ─ ADDRNUMBER ─ LFA1.ADRNR / KNA1.ADRNR / EKKO.ADRNR / T001.ADRNR / T001W.ADRNR / BNKA.ADRNR
ADRP 个人地址 ─ ADDRNUMBER ─ ADRC（PERSON 标记）
ADR2 电话 / ADR3 传真 ─ ADDRNUMBER ─ ADRC
```

⚠️ 主线是 **`ADRC` → 业务表**（`ADRC` 是「一」，业务表是「多 / 一」），**别写反**。

## 三、类与特征（17 表）

```text
对象 → 内部号：INOB（OBJEK = 对象号如 MATNR/OBJNR，CUOBJ = 内部配置号）
          ├─ INOB.CUOBJ ─ AUSP.OBJEK（特征值）
          └─ INOB.OBJEK ─ KLAH.CLINT（类）/ KSSK.OBJEK（分配对象到类）
类与特征定义：KLAH ─ CLINT ─ KSML ─ IMERK ─ CABN ─ ATINN ─ CABNT
特征值：KSML.IMERK ─ AUSP.ATINN；KSSK.OBJKL 决定对象类型
相关性：CUCO ─ KNOBJ ─ { CABN, KUOB, STPO }；KUOB ─ KNNUM ─ CUEX ─ CUKB/KNBKL
BOM 侧：MAST ─ STKO ─ STAS ─ STPO（见 `master-data.md` §八）
```

## 四、条件技术（跨 MM / SD）

```text
配置：T681A 应用 / T681V 使用 / T682+T682I+T682Z 存取顺序 / T685+T685A 条件类型 / KNTYP 条件类别
数据：KONH(抬头) ─ KNUMH ─ KONP(项目) ─ KOPOS ─ KONM(数量等级) / KONW(比例)
事务：ECC 用 KONV → S/4 用 PRCD_ELEMENTS
采购条件表：A017(物料信息记录-工厂)、A018；销售侧：A304 / A305 等（A*** 按存取顺序编号）
```

## 五、会计 / CO 实际数据：`ACDOCA`（S/4HANA）

- 通用日记账把 FI / CO 行项目合并到 **`ACDOCA`**：**`COEP` / `COSS` / `COSP` 的「实际数据」已完全包含在 `ACDOCA` 里**；只有**统计性过账与目标数据**仍留在它们。
- `BSEG` 仍存在（源凭证 + 未清项管理）；`BKPF` 未变。
- `ACDOCA` **在数据库上没有主键**（DDIC 里标了键，但禁止建库级主键）⇒ 取数**必须自带足够过滤**，否则既慢又容易重复。

**取数要点**

- CO 金额的借贷方向字段是 **`CO_BEKNZ`**（`S` / `H`）；另有通用借/贷标识 **`DRCRK`**（数据元素 `SHKZG`）。**必须按分类账 `RLDNR` 过滤**（主导分类账 `0L`），否则多分类账行成倍重复。
- ⚠️ **`RLDNR + RVERS` 是 `GLT0` / `FAGLFLEXT` 的老写法，不是 `ACDOCA` 的**：`ACDOCA` 没有版本字段，记录类型用 `RRCTY`（实际 = `0`）。禁止把 GL 总表的过滤条件照搬到 `ACDOCA`。
- 与凭证抬头关联：`ACDOCA.RCLNT` / `BUKRS` / `BELNR` / `GJAHR` → `BKPF`（键 = `BUKRS + BELNR + GJAHR`）。
- 常用字段：`OBJNR` · `CO_BEKNZ` / `DRCRK` · `RLDNR`（键）· `RRCTY`（实际 = `0`）· 金额 `HSL`（公司代码货币）/ `KSL`（全球货币）。
- **`ACDOCA` 没有「控制范围货币总额」字段** —— 直读时要自己选定币别。
- CO 子账字段挂在 include `ACDOC_SI_CO` 上：`adt_ddic action=table_fields_get` 的顶层清单看不到它们，查单字段用 `adt_element_info`（`ACDOCA.CO_BEKNZ`）。
- **Clean Core**：`ACDOCA` 等级 C（notToBeReleased）；released 入口是 CDS 视图 `I_GLACCOUNTLINEITEM` / `I_JOURNALENTRYITEM`。

**替代对象**

- `COEP` 在 S/4 是 **proxy object**：DDIC 里看是透明表，但代理到 `ACDOCA`；官方替代对象标注指向兼容视图族 `V_COEP_*`（名字随版本变，**以 DDIC / ADT 标注为准，别照抄**）。
- 同理 `MBEW` 带替代对象 `MBV_MBEW`。
- ⚠️ S/4 里用 `COEP` 取「订单实际投入 / 产出」已不是官方推荐口径 ⇒ 改 `ACDOCA` + `RLDNR` + `CO_BEKNZ`。**用哪个源属功能口径，改代码前先与 FS / 业务确认。**
