# 程序间调用：三条路 · `SUBMIT` · 三种内存 · 坑清单

> 一句话：**有 BAPI 用 BAPI，没 BAPI 但事务支持批量用 BDC，跨系统异步用 IDoc / bgRFC；业务数据不走内存。**
> `SUBMIT` 不带 `AND RETURN` 当前程序就被终止；`SUBMIT` 不返回任何值，回传只能靠内存或列表截留。
> 后台与录屏 → `knowledge/build/batch-bdc.md`；RFC / BAPI → `knowledge/build/bapi-rfc.md`。
> 签名一律现查（源码搜索看本系统同类调用怎么写），本册只留**语义与坑**。

## 一、三条路怎么选

| 语句 | 调用什么 | 何时用 |
|---|---|---|
| `SUBMIT prog [AND RETURN].` | **可执行程序**（报表），带它自己的选择屏幕 | 复用一个报表 |
| `CALL TRANSACTION tcode.` | **事务码**（含会话事务） | 跳到标准事务做业务；配 BDC 做批量 |
| `LEAVE TO TRANSACTION tcode.` | 事务码，且**结束当前程序** | 收尾跳转（「改完就走」） |

**选型一句话**：有 **BAPI** → 用 BAPI；没有 BAPI 但事务支持批量 → **BDC**；系统间异步、可容忍延迟 → **IDoc**。

**IDoc 代码侧只有三件事**：`MASTER_IDOC_DISTRIBUTE` + **必须 `COMMIT WORK AND WAIT`**（少了这句报文根本不发）+ 结果看 IDoc 状态而非 `sy-subrc`（只记两条硬码：**`51` 未过账 / `53` 已过账**）。

## 二、`SUBMIT` 执行语义（决定成败的就这几条）

```abap
SUBMIT zrept_other.                                    " ① 当前程序被终止
SUBMIT zrept_other AND RETURN.                         " ② 被调程序在新内部会话、有自己的 SAP LUW
SUBMIT zrept_other WITH p_bukrs = '1000' AND RETURN.   " ③ 直接给参数值
SUBMIT zrept_other USING SELECTION-SCREEN '1100'       " ④ dynnr 用引号字面量
                 WITH SELECTION-TABLE lt_rsparam
                 AND RETURN.
```

- ⭐ **不带 `AND RETURN`**：当前程序被终止 ⇒ 后面的 `WRITE` / 逻辑**看不到**。带 `AND RETURN`：被调程序在**新内部会话**、有自己的 SAP LUW。
- ⭐ **`SUBMIT` 不结束当前数据库 LUW**（与有没有 `AND RETURN` 无关）；被隔断的只是 **SAP LUW**；被调程序里的数据库提交 / 回滚，效果与在当前程序里相同。
- ⚠️ **`AND RETURN` 的 LUW 陷阱**：它开新 SAP LUW，但**不开新数据库 LUW** ⇒ 被调程序里的 `ROLLBACK WORK` 会**连带回滚被中断的那个 SAP LUW**（含你已用 `IN UPDATE TASK` / `IN BACKGROUND TASK` 登记的条目）⇒ **调用前显式做一次数据库提交**。
- ⚠️ **不带 `AND RETURN` 时若还有登记的更新过程**：那些过程被**终止且既不调用也不回滚** ⇒ 更新函数模块再也不会执行。调用前显式 `COMMIT WORK` / `ROLLBACK WORK`。
- ⚠️ **内部会话数有上限**：一条调用链超过就**程序被终止、整条调用链被删** —— 实测表现是「连调用者一起消失」：自调用的 $TEMP 程序链到 15 层时，整轮单元测试无报告结束（0 条方法），**ST22 里连转储都没有**。具体层数未实测；规矩：不拿 `SUBMIT` 做递归、不堆深层嵌套。
- ⚠️ **`SUBMIT` 没有返回值机制** ⇒ 回传只能靠内存（§四）或列表截留（§五）。
- **授权**：`SUBMIT` 按被调程序的**授权组**做 `S_PROGRAM` 检查 —— 报授权错先确认缺哪个对象，别怀疑自己的代码。
- **写错参数时的 dump 名**（照名字定位）—— 实测过的：`LOAD_PROGRAM_NOT_FOUND`（程序名不存在，或动态名写成小写）· `CONVT_NO_NUMBER`（给数值型参数传非数字，转储归在被调程序里）。以下名字未实测：`SUBMIT_WRONG_TYPE` · `SUBMIT_WRONG_SIGN` · `SUBMIT_IMPORT_ONLY_PARAMETER` · `SUBMIT_IN_ITAB_ILL_STRUCTURE` · `SUBMIT_PARAM_NOT_CONVERTIBLE`。

## 三、`SUBMIT` 传值：三条路 · 层次 · 时机

- 三条路：`WITH p = …`（单值）· `WITH SELECTION-TABLE rspar`（整张条件表）· `USING SELECTION-SET 'VAR1'`（变式；`USING SELECTION-SETS OF PROGRAM prog` 用**别的程序**的变式，`prog` 必须是可执行程序）· `WITH FREE SELECTIONS`（逻辑数据库的动态选择）。
- **`RSPARAMS` 硬规格**：标准表、行类型 `RSPARAMS` 或 `RSPARAMSL_255`（值 >45 位时用后者）、字段**全是 `CHAR`**、**不能带二级表键**；`selname` 必须是被调程序里**参数 / 选择项的名字且大写**（实测：写小写 `p_num` 时这一行**静默被忽略**，程序按初始值跑、不报错）；`kind` = **`P`**（参数）/ **`S`**（选择条件）。
- ⭐ **传值层次**（后者覆盖前者）：`USING SELECTION-SET` 变体 → `WITH SELECTION-TABLE` → `WITH sel value`。同一参数重复 `WITH` ⇒ **最后一个生效**；同一选择条件重复 ⇒ 传进去是一张行数相当的 ranges table。
- ⭐ **传值时机**：值是在选择屏幕事件 **`INITIALIZATION` 与 `AT SELECTION-SCREEN OUTPUT` 之间**送进选择屏幕的。
- `USING SELECTION-SCREEN 'dynnr'`：省略或写 `1000` ⇒ 调**标准**选择屏幕；≠ `1000` ⇒ 调那个**独立**选择屏幕；⚠️ 被调程序里**没有该 dynnr** ⇒ **不可捕获异常**；⚠️ 被调程序**根本没定义标准选择屏幕** ⇒ **不调任何屏幕**（静默、不报错）。这两条分支未验：单元测试里带 `USING SELECTION-SCREEN` 的 `SUBMIT` 会让整轮测试无报告结束（0 条方法、无转储），只能在对话会话里人工试。
- ⭐ `VIA SELECTION-SCREEN`：给了就**显示**屏幕；不给走**后台选择屏幕处理** —— **选择屏幕事件照样触发**，只是屏幕不显示。
- **动态调用**：`SUBMIT (lv_prog) AND RETURN.` —— ⚠️ 名字**必须大写**（小写名实测 `LOAD_PROGRAM_NOT_FOUND`，系统不会自动转大写）；⚠️ 名字变量必须是字符型 `c/n/d/t`（`string` 编译期就拒）；有注入风险，用 `CL_ABAP_DYN_PRG` 做白名单 / 转义；⚠️ 程序不存在是**不可捕获异常** `LOAD_PROGRAM_NOT_FOUND`。

## 四、传值：三种「内存」，别用错

| 载体 | 作用域 | 用途 |
|---|---|---|
| **ABAP Memory**：`EXPORT obj TO MEMORY ID 'K'.` / `IMPORT obj FROM MEMORY ID 'K'.` | 当前**内部会话**（同一调用链：`SUBMIT` / `CALL TRANSACTION` 之内） | 程序互调之间传数据 ✅ |
| **SAP Memory**：`SET PARAMETER ID 'XXX' FIELD lv.` / `GET PARAMETER ID 'XXX' FIELD lv.` | **整个用户会话、跨事务** | **屏幕字段默认值**（`PARAMETERS … MEMORY ID xxx`）；ID 见表 `TPARA`，用户参数值落表 `USR05` |
| 老式 `EXPORT … TO DATABASE`（cluster 表 `INDX` 等） | 跨会话 / 持久 | **不要用** ⇒ 换自己的 Z 表 |

- ⭐ `EXPORT` 的 `id` **大小写敏感、≤60 字符**；**同 ID 已存在的数据簇被完全覆盖**；⚠️ 数据簇的二进制内容**随存储方式不同而不同** ⇒ **导入要用与导出匹配的 `IMPORT` 变体**（跨平台转换由 ID 里带的字节序 / 文本环境信息自动完成）。
- ⭐ `FREE MEMORY ID id` **等价于 `DELETE FROM MEMORY ID id`**；⚠️ **不带 `ID` 的 `FREE MEMORY` 会删掉 ABAP Memory 里所有数据簇**且官方已标 obsolete ⇒ **统一用 `DELETE FROM`**（`ID` 必填）；读不到时的判据是 **`sy-subrc = 4`**。
- ⚠️ **铁律**：**业务数据不要走内存** —— 用户随手改一个 `SET PARAMETER`、或换会话就取不到；**要持久化就写 Z 表**。
- **共享内存（`SHMA`）**：跨会话跨程序，比 Z 表轻。做法：事务 `SHMA` 建区域 → 写实现类（勾「共享内存启用」+ 实现 `IF_SHM_BUILD_INSTANCE`，构造器里 `attach_for_write( )` 拿写锁后写）→ 取数侧连上去读；⚠️ **用完要 detach**，否则锁不释放。

## 五、拿被调报表的列表

```abap
SUBMIT zrept_other WITH p_x = '1' EXPORTING LIST TO MEMORY AND RETURN.   " ⚠️ 必须与 AND RETURN 一起
CALL FUNCTION 'LIST_FROM_MEMORY' TABLES listobject = lt_list EXCEPTIONS not_found = 1 OTHERS = 2.
" 之后 WRITE_LIST（写进当前列表）/ DISPLAY_LIST（单开一屏）/ LIST_TO_ASCI（转文本）
```

- ⚠️ `EXPORTING LIST TO MEMORY` 与 `TO SAP-SPOOL` **互斥**；都不写 ⇒ 基本列表当**屏幕列表**显示。
- ⚠️ 这些列表附加项**只在被调程序「第一次执行」时生效**；若它**显示了选择屏幕**，运行框架会在它结束后**再调一次**并**忽略**这些附加项 ⇒ 想稳定截留，就别让它同时带屏幕。
- ⚠️ 要截留的是 **SALV** 结果时走**另一条路**（上屏开关 + 取引用），不在 `LIST TO MEMORY` 这条里；ALV 侧见 `knowledge/build/alv-salv.md`。

## 六、坑清单（照着躲）

1. `SUBMIT` 不带 `AND RETURN`，后面还写代码 ⇒ 不执行（当前程序已被终止）。
2. 以为 `SUBMIT` 能返回值 ⇒ 不能；回传只能走内存或列表截留。
3. `EXPORTING LIST TO MEMORY` 没跟 `AND RETURN` ⇒ 白写。
4. `WITH SELECTION-TABLE` 的 `selname` 没大写 ⇒ 匹配不上，**静默不生效**。
5. 动态 `SUBMIT (lv_prog)` 的变量小写 ⇒ 找不到程序。
6. 用 `SET/GET PARAMETER ID` 传业务数据 ⇒ 它只是「屏幕默认值」机制，不是数据通道。
7. `MODE 'N'` 忘了看 `MESSAGES INTO` ⇒ `sy-subrc = 0` 不等于业务成功（BDC 侧见 `knowledge/build/batch-bdc.md`）。
8. 批量里用 `MODE 'A'` ⇒ 屏幕会弹出来，无人值守时卡死。
9. 循环里直接 `CALL TRANSACTION` 做大批量 ⇒ 用**会话方式**（可单笔重跑）。
10. `CALL TRANSACTION` 到会话事务（某些维护事务）⇒ 要 `SET/GET PARAMETER` 预置上下文，返回后 `sy-subrc` 语义不同 ⇒ **先小样本试**。
11. **在 `UPDATE TASK` 里做「不能回滚」的事**（发邮件、调外部系统、写文件）⇒ 更新任务会重复执行；这类动作放 `COMMIT WORK` 之后。

> RFC 侧的坑（`COMMUNICATION_FAILURE` / `SYSTEM_FAILURE` 没声明、异步调用后立刻读结果、tRFC 忘 `COMMIT WORK`、`DESTINATION 'NONE'`、BAPI 的 `RETURN` 与提交 / 回滚纪律）已归到 `knowledge/build/bapi-rfc.md` 的 §一 与 §五，本册不重复。

