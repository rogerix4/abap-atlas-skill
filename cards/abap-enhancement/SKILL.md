---
name: abap-enhancement
description: 给标准功能加校验或改行为 —— BAdI 定义与实现、隐式增强点、用户出口、BTE。用户说「标准程序不够用」「采购订单保存时要多校验一步」「这个标准功能要改」时用。含挂点选择、实现类生成与实施案例库。调标准 BAPI 建单改单用 abap-interface；改自家 Z 程序用 abap-object-edit。
block: abap
---

# 增强：先选挂点，再写实现，最后证明被调到

## 1. 触发

- 要改**标准**行为，且不能改标准源码。
- 不适用：Z 对象自己的逻辑 → `abap-object-edit`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **挂点类型** | BAdI / 隐式增强点 / 用户出口 / BTE | 选错挂点 ⇒ 写完了不被调用 |
| **增强点或 BAdI 名** | `adt_enhancement action=spot_list` / `badi_definition_list` / `hook_options_list` | 名字猜不出来，也不该猜 |
| **实施类名** | 命名流程；`adt_enhancement` 会生成类名 | 类没实现 BAdI 接口 ⇒ SE19 里显示「没有类」 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判 Clean Core 扩展层级与 released 扩展点；不得改标准对象。

1. **列挂点**：
   - 按名找：列增强点 / 实现 / BAdI 定义。
   - 按程序找：列这个程序的隐式增强选项，拿那个可用的完整名字。
2. **读契约**：看接口方法、已有实现、上下文可用字段（增强点 / 实现 / 源码三个维度）。
3. **建实现**（先把「挂点 + 实施类名」给用户确认，`contracts/10-naming.md` §2；同名命中就停）：
   - BAdI：建实现时指挂点、BAdI、实施类与实现名。实施类**必须已存在且实现接口** —— 框架只绑定名字，不编译。
   - 隐式增强：建时给程序、选项与源码（一行一条语句，不写 `ENHANCEMENT … ENDENHANCEMENT`）。
4. **写逻辑**：增强源码单独存；BAdI 实现类就把方法体当普通源码写。
5. **检查 → 激活**：先检查再激活。
6. **证明被调到**：在实现里放一条可观察痕迹（日志 / 消息 / 测试数据），跑一次标准事务，或直接查到结果。
   - （有 abap-atlas 时：`adt_enhancement` · `adt_object_write` · `adt_object_check` · `adt_object_activate`）

## 4. 产物

- 挂点说明：程序 / 增强点 / BAdI / 方法 / 行位置。
- 实现类或增强源码 + 激活状态。
- **一次真实调用的证据**（不是「应该会调到」）。

## 5. 完成判据

- 挂点名字来自工具回读，不是记忆。
- 实现类已激活，且 `implementation_get` 能看到它绑定在该 BAdI 上。
- 标准源码一个字符没改（`adt_diff` 在标准对象上无改动）。
- 有一次真实执行证明逻辑生效。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| SE19 显示「实现没有类」 | 类名没实现 BAdI 接口 | 先建类并实现接口，再 `adt_enhancement_write action=implementation_create` |
| 逻辑不生效 | 挂点选错 / 增强没激活 / 过滤器不匹配 | 核激活态与 filter；换挂点前先问需求 |
| `hook_options_list` 找不到位置 | 程序没有可用增强点 | 换程序或换挂点类型；不自己改标准源码 |
| 隐式增强写进去不编译 | 上下文里没有该字段/方法 | 按 `source_get` 里的上下文改 |
| 用户出口（CMOD）改了没反应 | 出口组件没激活 / 项目未激活 | 核 SMOD 组件与 CMOD 项目状态 |
| BAdI 里改了业务数据，保存后表里没有 | 选了通知型 BAdI / 事件时序与数据归属不对 | 读 `knowledge/cases/index.md` 找同类案例，再回 `knowledge/build/enhancement.md` 核规则 |

## 7. 只读这几册

**必读**：`knowledge/build/enhancement.md` · `knowledge/intake/platform-gate.md`（Clean Core 扩展层级）· `knowledge/verify/atlas-evidence.md`。

**按需**：挂点里要调标准 API 而不是改标准逻辑时，再读 `knowledge/build/bapi-rfc.md`。

**案例**：`knowledge/cases/index.md` —— 按需求名 / 表名 / 事件名查具体实施；案例只给落点与踩坑，通用规则仍以 `knowledge/build/enhancement.md` 为准。
