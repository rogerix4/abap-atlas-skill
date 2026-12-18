# 案例：客户信用额度自动扩充（BP 保存 → 角色 UKM000 + 信用段）

> 一句话：**需求是「BP 保存时自动扩 UKM000 角色 + 按销售组织补信用段」；挂点在 BDT 事件 DSAVB，角色用 `BUPA_ROLE_ADD_2`，信用数据只改 UKM 缓冲、交给 DSAVE 落库。**
> 通用增强规则 → `knowledge/build/enhancement.md`；同类案例 → `knowledge/cases/index.md`。

## 一、背景（业务需求）

- 客户主数据维护完销售角色（如标准 `FLCU01`）后，自动加信用角色 `UKM000`
- 风险类：默认 `002`；命中特定销售组织或分销渠道 `10` → `004`
- 信用段按销售组织扩充（一个销售组织对应一个信用段，编码随客户配置；本文以 `信用段1…信用段N` 表示），额度 `0`、限额零 `X`、有效期 `99991231`
- 只补不改：已导入 / 已维护的信用段跳过

## 二、落点（这次选了什么）

| 需求动作 | 落点 | 为什么 |
|---|---|---|
| 加角色 `UKM000` | BDT 事件 **DSAVB** + `BUPA_ROLE_ADD_2` | 角色表 DSAVC 才定稿；该 FM 写 BUP 内存并注册 `data_save ON COMMIT`，不依赖界面缓冲 |
| 风险类 / 信用段 | 同一 FM 里 `CL_UKM_FACADE` 缓冲 | UKM 是独立 BDT 应用，DSAVE 由它自己保存 |
| 事件注册 | `TBZ1F`（SM30 视图 `V_TBZ1F`），`ZTPKT='DSAVB'` | 不注册就不会被 `BUS_DSAVB` 调到 |

**先试过、不行的**：

- `IF_EX_BUPA_ROLES_UPDATE~CHANGE_BEFORE_UPDATE` —— 通知型 BAdI，标准实施只往 TREX / BW / CRM 推数据，不写 BP 数据
- `BUP_BUPA_BPROLES_SET` —— 只写 `gt_bproles`（角色界面 / API 缓冲），对话框保存时没人再读

## 三、事件时序（这次踩坑换来的）

| 事件 | 谁执行 | 做什么 |
|---|---|---|
| **DSAVB** | `BUS_DSAVB` 按 `TBZ1F` 顺序调 FM；`BUP_BUPA_BUT100_GET` 先调它再组装角色 | 我们在这里：`BUPA_ROLE_ADD_2` + 写 UKM 缓冲 |
| **DSAVC** | `BUP_BUPA_EVENT_DSAVC` → `prepare_saving_but100` | 角色表定稿，准备进更新任务 |
| **DSAVE** | `UKM_BUPA_EVENT_DSAVE` → `go_facade->save_all( it_numbers = … )` | 信用数据落库，临时号 `##…` 换真实号 |

- ⚠️ DSAVB 之后加 `gt_bproles` 不会被采用（角色表已组装）。
- ⚠️ `UKM_BUPA_EVENT_ISSTA`（已激活）每次保存开始时建 `go_facade`（单例），所以 DSAVE 时它一定 bound。

## 四、踩坑清单（现象 → 真因 → 处置）

| 现象 | 真因 | 处置 |
|---|---|---|
| 信用段全被跳过 | `GET_BP_CMS_SGM` 默认 `i_check_validity='YES'` 抛 `credit_limit_invalid`，事件管理器 `evaluate_credit_limit` 把额度算进缓冲 | 传 `i_check_validity = abap_false`，或直接 `SELECT` |
| 新建客户信用数据没落库 | 在 DSAVB 自己 `save_all`，没有 `it_numbers` 时 `SAVE_ALL` 删除 `partner CS '##'` 的对象 | 不自己保存，交给 DSAVE |
| 已有客户也丢数据 | `save_all` 默认 `i_with_enqueue='YES'`，BP 已被锁 → `BUPA_ENQUEUE` 失败后**静默删除**已收集变更 | 交给 DSAVE；确实要自己存就传 `i_with_enqueue = abap_false` |
| 角色补了、表里没有 | `BUP_BUPA_BPROLES_SET` 只写界面缓冲 | 改用 `BUPA_ROLE_ADD_2` |
| 内表出现「空行」 | `SELECT vkorg, vtweg INTO TABLE @ls` 到宽结构，按**下标**落进 `MANDT/KUNNR` | 给 select list 建专用结构 |
| 建实施建出「假对象」 | 经典 BAdI（`SXSD/XD`）在 ADT 没有创建资源；增强框架接口建出的是 `ENHO`，运行时标「将不调用实施」 | 用 SE19 建 `SXCI`；实施名 ≤ 20 字符（`EXIT_IMP`） |

## 五、证据（复查时怎么验）

- 事件被调：`TBZ1F` 有 `OBJAP='BUPA' AND ZTPKT='DSAVB' AND FNAME=…` 且 `XAKTV='X'`
- 角色落库：`BUT100` 出现 `UKM000`
- 信用数据：`UKMBP_CMS`（`RISK_CLASS`）、`UKMBP_CMS_SGM`（`CREDIT_LIMIT=0` / `X_LIMIT_ZERO='X'` / `99991231`）
- 实施元数据：`SXC_EXIT` / `SXC_ATTR`（`ACTIVE`）/ `SXC_CLASS`（`IMP_CLASS`）

## 六、可复用结论（回流到规则册）

1. **先分清数据归属**：BP 角色归 BUP、信用数据归 UKM；归属决定挂点与落库时机。
2. **事件里只改内存 / 缓冲，落库交给数据所有者的 DSAVE**。
3. **官方 API 优先**：加角色 `BUPA_ROLE_ADD_2`；信用数据 `CL_UKM_FACADE`。
4. **经典 BAdI ≠ 增强框架 BAdI**：能不能建、名字多长、元数据在哪，先查清再动手。

## 七、补充：CVI/CMD 伙伴功能与创建/修改分支

| 现象 | 真因 | 处置 |
|---|---|---|
| 通过 CVI/CMD 写伙伴功能答 `CMD_API 116`，回读没有伙伴行 | `CMDS_EI_FUNCTIONS-TASK='M'` 的更新映射分支不映射 partner 功能，空的伙伴值也会触发检查 | 已存在伙伴行用 `TASK='U'` 并带 `DATAX`，新增用 `TASK='I'`；空或全 0 的伙伴值直接跳过，不建空行 |
| 只在修改界面保存时触发默认信贷，创建路径没有 | BDT `DSAVB` 事件在创建路径不触发；修改路径可由 BDT 调到 | 创建与修改分支分别验证；创建路径显式处理默认角色 / 信用段，不假设事件一定被调 |
| 未填信贷字段仍建出 `UKM000` 空视图 | 把角色创建与信贷字段有无混在一起 | 信贷五字段全空时不建 `UKM000`；需要默认时仅补 `ZUKM0` 与默认信用段，并逐分支回读验证 |

- ⚠️ 标准表（如 `KNVP`）零直写：伙伴功能走 `CMDS_EI_SALES-FUNCTIONS` / `CMDS_EI_FUNCTIONS` 的标准接口，不用自建 `MODIFY` 绕过。
- ⚠️ 只靠激活与回读只能证明文本落地；CVI/CMD、BDT 类改动必须补一次运行验证，不能运行就写「未验 + 原因」。

→ 通用规则回 `knowledge/build/enhancement.md`；写下一个案例照 `knowledge/cases/index.md` 的骨架。
