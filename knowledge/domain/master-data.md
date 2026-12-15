# 主数据与生产链

> 一句话：**每张主表都有自己的「组织层级」键，跨表少一个键就重复行；`BWKEY` 不是工厂号。**
> 键与字段一律现查 → `documents.md` §五。

## 一、物料主数据

**取数套路**：物料全视图 = `MARA + MAKT + MARC + MARD + MBEW + MVKE`（按需 `LEFT JOIN`，**别全挂** —— `MARC` / `MARD` 会把行数放大）。

⚠️ **`BWKEY`（评估范围）不是工厂号**：要按工厂查评估值就**用工厂去查** —— `T001W.BWKEY`（NOT NULL，外键 → `T001K`）就是该工厂的评估范围。

```text
T001W 工厂 ─ BWKEY ─ T001K 评估范围（键 MANDT + BWKEY，带 BUKRS）─ BWKEY ─ MBEW
```

## 二、供应商主数据

```text
LFA1 一般数据 ─1:0..n─ LFM1 采购组织数据
              ├─1:0..n─ LFB1 公司代码数据 ─1:0..n─ LFB5 催款 / LFBK 银行 / LFBW 预扣税
              └─1:0..n─ LFAS 增值税登记号 / LFAT 税务分组
ADRC (ADDRNUMBER) ─1:n─ LFA1.ADRNR        ⚠️ 地址方向是 ADRC → LFA1
BNKA ── LFBK.BANKL / BANKN
```

- **付款条件不在 `LFA1`**：`ZTERM` 在 `LFB1`（公司代码层）与 `LFM1`（采购组织层）；写 `lfa1-zterm` 编译报 `No component exists with the name "ZTERM"`。改公司代码层的付款条件要带 `LIFNR + BUKRS` 两个键。

## 三、客户主数据

```text
KNA1 一般数据 ─1:0..n─ KNVV 销售数据 / KNAS 增值税号 / KNAT 税务组
                └─1:0..n─ KNB1 公司代码数据 ─1:0..n─ KNB5 催款 / KNBK 银行 / KNBW 预扣税
ADRC (ADDRNUMBER) ─1:n─ KNA1.ADRNR；BNKA ─ KNBK.BANKN/BANKL
```

结构与供应商基本对称 —— 差别是 **`LFM1`（采购组织）↔ `KNVV`（销售区域）**。

## 四、生产版本

```text
MKAL 物料的生产版本 ─ MATNR/WERKS ─ MAST(MATNR+WERKS, STLAN/STLAL) / MAPL(MATNR+WERKS, PLNTY/PLNNR/PLNAL)
MKAL.STLAN ─ MAST.STLAN（用途）   MKAL.ALNAL ─ MAPL.PLNAL（备选任务清单）
```

即：**生产版本 = 物料 + 工厂，把 BOM 与工艺路线绑在一起**。

## 五、采购信息记录

```text
EINA 一般数据 ─1:0..n─ EINE 采购组织数据 ─ A017 物料信息记录(指定工厂) / A018
EINA.INFNR ─ EIPA 订购价格历史
A017.KNUMH ─ KONP 条件(项目) ─ KONM 阶梯定价
KONV (ECC) / PRCD_ELEMENTS (S/4) ─ 条件事务数据
```

⚠️ **ECC 与 S/4 的差别就在这**：`KONV` → `PRCD_ELEMENTS`；其余结构一致。

## 六、货源清单 / 配额 / 业务伙伴

- **货源清单**：`EORD` 单表（`MATNR` / `WERKS` / `ZEORD` / `LIFNR` / `EBELN` / `EBELP`）。
  - 键 = `MATNR + WERKS + ZEORD`（一个物料工厂可挂多个货源）；有效性看 `VDATU`（生效日）/ `BDATU`（失效日），**冻结的货源看 `NOTKZ`**，固定供应商看 `FLIFN`；采购组织在 `EKORG`，部分记录带 `EBELN` / `EBELP`（固定到采购凭证）。
  - 「该物料要维护货源清单」的标志是 **`MARC-KZKRI`**（物料 + 工厂级），不是 `T001W`。
  - ⚠️ **拿 `EORD` 做 PO 保存校验前先 `COUNT(*)`**：0 行时新校验会把全部单据拦死；先按 `knowledge/build/enhancement.md` §三 的三选一处理（先补主数据 / 降为 `W` 警告 / 加前置条件）。
- **配额**：`EQUK` 抬头 ─ `QUNUM` ─ `EQUP` 项目；`EQUP.BESKZ` → 采购类型、`EQUP.SOBES` → 特殊采购类型。
- **业务伙伴**（S/4 主数据都走 BP）：

```text
BUT000 ─1:0..n─ BUT001(一般II) / BP001(组织属性) / BUT100(角色→TB003) /
                 BUT020(地址→ADRC) / BUT021(地址用法) / BUT0BK(银行→BNKA) /
                 BUT0CC(付款卡→CCARD) / BUT0ID(ID号) / DFKKBPTAXNUM(税号)
BUT000.BPKIND ─ TB004 类型；BU_GROUP ─ TB001 分组
客户 / 供应商 ↔ BP 的桥：CVI_CUST_LINK.CUSTOMER ─ KNA1.KUNNR、
                          CVI_VEND_LINK.VENDOR ─ LFA1.LIFNR（PARTNER_GUID → BUT000）
```

## 七、BOM

```text
MAST BOM 链接 ─ STLNR ─ STKO 表头 ─ STLNR/STLKN ─ STPO 项目 ─ STLKN ─ STPU 子项目
STAS BOM 项选择（大宽表）；KDST / EQST / PRST ─ STLAL/STLNR ─ STKO
更改号：STKO/STPO/STAS.AENNR ─ AENR ─ AENV ─ TCC01
```

⚠️ **BOM 有三层键**：`STLNR`（BOM 号）+ `STLKN`（项目节点）+ `STLAL`（备选 BOM）；跨表 `JOIN` 少一个就重复行。

## 八、工艺路线 / 主配方

```text
MAPL ─ PLNNR/PLNAL/PLNTY ─ PLKO 表头 ─ PLNNR ─ PLPO 工序 ─ PLNTY/PLNKN ─ PLPH 子工序
PLKO ─ PLFL 顺序 ─ PLAS / PLNFL / PLNKN ─ PLAB 关系、PLMZ 分配 BOM 项目
PLFH 生产资源；PLFT 工艺指令；PLFV 特性/子工序参数值
PLMZ ─ STAS 串到 BOM；PLKO.AENNR ─ AENR ─ AENV ─ TCC01
```

## 九、工作中心 / 资源

```text
CRHD 工作中心表头（OBJTY/OBJID）─1:0..n─ CRCA 能力分配（KAPID）、CRTX 文本
CRID CIM 资源 ─ OBJTY/OBJID ─ CRHD / CRTX
CRCO 分配工作中心到成本中心 ─ KOKRS/KOSTL ─ CSKS/CSKT
CRHD.KAPID ─ KAKO 能力表头；CRHH ─ CRHS 层次
```

⚠️ 工作中心在工序里是 **`PLPO.ARBID`（对象号）→ `CRHD.OBJID`**，**不是按名称字段关联**。

## 十、计划订单 / 生产订单 ★ 最常用

```text
PLAF 计划订单 ─ RSNUM ─ RESB 预留（PLAF 由 MRP 产生）
PLAF.PLNUM ─ AFPO.PLNUM（转生产订单后的对应关系）
```

**生产订单六个常踩的坑**

1. **`AFPO` 没有 `WERKS` / `DISPO`** —— 工厂取 `AUFK.WERKS`，MRP 控制者取 `AFKO.DISPO`。
2. **工序的完整键是 `AUFPL + APLZL`**（只给 `AUFPL` 会多行）。
3. **`AFPO` 是「项目」级**（键 `AUFNR + POSNR`）：数量看 `PSMNG` / `WEMNG`。
4. **订单日期字段在 `AUFK`**：`ERDAT` / `ERNAM` 创建 · `IDAT1` 释放 · `IDAT2` 技术关闭（TECO）· `IDAT3` 关闭 · `LOEKZ` 删除标志；`PDAT1~3` 是**计划**日期，别当实际日期。
5. **「某状态何时发生」看 `JCDS`**；**「最后一次收货」**从物料凭证行取（`BWART` 101/131）后按 `AUFNR` 倒序去重。
6. **S/4 上不要直读 `MSEG` / `MKPF`**（用 `NSDM_E_*` / `NSDM_V_*` / `MATDOC`，按系统里有的选）。

## 十一、独立需求 / 报工

- **独立需求**：`PBIM` ─ `BDZEI` ─ `PBED`；`PBHI` 历史 ─ `BDZEI` ─ `PBIM` / `PBIC` / `PBID` / `PBIV`。
  ⚠️ 串的是 **`BDZEI`（需求索引）**，不是 `MATNR`。
- **报工 / 确认**：`AFRU` 是核心，`RUECK + RMZHL` 串 `AFWI` / `AFFW` / `AFFWPRO` / `AFRP0~4` / `BLPP`；`BLPK 凭证日志抬头 ─ PRTNR ─ BLPP`；`AFVC.OBJNR ─ JEST`。
