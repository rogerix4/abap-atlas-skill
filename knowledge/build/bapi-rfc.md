# 标准接口：BAPI 写标准表 · RFC 跨系统

> 一句话：**BAPI 是写标准表 / 标准业务的合法路径；成败看 `RETURN` 不看 `sy-subrc`；提交一次、失败必回滚。**
> **跨系统要结果能等就同步，不要结果就异步，必须送到且只送一次用 bgRFC；`sy-subrc` 不代表性成功。**
> 程序间调用 → `knowledge/build/program-call.md`；后台与录屏 → `knowledge/build/batch-bdc.md`。

> **兜底**：运行期报错（目标不可达 / 授权不足 / 类型不符）；⚠️ **同步与异步选错不报错**（异步调用看起来一样成功）⇒ 自检门：去**目标系统**里看一眼结果，别只看调用侧 `sy-subrc`。

## 一、BAPI 三段式（照抄）

```abap
" ① 业务调用（只改内存 / 缓冲区，不落库）
CALL FUNCTION 'BAPI_PRODORD_CLOSE'
  EXPORTING number = iv_order_number
  IMPORTING return = ls_return            " BAPIRET2 —— 必须看
  EXCEPTIONS OTHERS = 1.

" ② 先判返回：有 E / A / X 就回滚，别提交
IF ls_return-type CA 'EAX'.
  CALL FUNCTION 'BAPI_TRANSACTION_ROLLBACK'.
  RETURN.
ENDIF.

" ③ 再提交（整批只调一次）
CALL FUNCTION 'BAPI_TRANSACTION_COMMIT' EXPORTING wait = abap_true.   " 建议 WAIT
```

- **`RETURN` 的 `type`**：`S` 成功（不是错误）· `I` 信息 · `W` 警告（算成功，但要记日志）· `E` 错误 ⇒ **不能提交** · `A` 中止 ⇒ **不能提交** · `X` **一出现就按致命处理** · `''` 表示成功。
- ⚠️ **最常见的 bug：只看 `sy-subrc`** —— BAPI 返回 `sy-subrc = 0` 但 `RETURN` 里有 `E` ⇒ **业务其实失败了**。
- **提交只调一次**（**不要放在循环里**）；**失败要 `BAPI_TRANSACTION_ROLLBACK`**。**BAPI 自己不提交** —— 提交 / 回滚由发起事务的一方负责。
- **批量**：优先用 BAPI 自己的分批入参（`it_*` 内表），别循环调单个 BAPI；必须循环时**循环内只收集结果、循环外一次提交**（逐条回滚还是整批回滚**按 FS 定**）。
- **很多 BAPI 支持 `TESTRUN`** ⇒ 批量前先模拟一次；⚠️ **`TESTRUN` 分支里不要调 `BAPI_TRANSACTION_COMMIT`**。
- **找 BAPI**：BAPI Explorer（按业务对象浏览）· 按名搜（`BAPI_<业务对象>_<动作>`）· 已知事务码反查 · **SAP API Business Hub**（公开站点上的 released API；Clean Core 场景优先它）。
- ⚠️ **BAPI 不等于「任何需求都能满足」**：标准校验（前置状态、余额、未清项…）**它一定会拦**。要「跳过校验」时**先报告**，由人决定用标准 FM 还是改需求 —— **不自行变通**。
- **入参易错点**：① **抬头 / 行项目文本**结构（采购订单族的 `POTEXTHEADER` / `POTEXTITEM`，一行文本由 `TEXT_ID` / `TEXT_FORM` / `TEXT_LINE` 构成）—— ⚠️ **结构名 / 字段名 / 长度一律回读该 BAPI 的签名**，别按 FS 里写的猜；② **日期字段不是同一个东西**（`DOC_DATE` / `POSTING_DATE` / 凭证日期 / 创建日期各有含义，**口径由 FS 定、没写就问**）。
- **报错处理链**：`line_exists( lt_return[ type = 'A' ] )` 判错 → `BAPI_TRANSACTION_ROLLBACK` → 用 `C14Z_MESSAGES_SHOW_AS_POPUP` 把 `BAPIRET2` 直接弹窗（比自己拼 `MESSAGE` 稳）。

## 二、家族判据（选哪个）

| 业务 | 用哪个 / 关键点 |
|---|---|
| 销售订单 | 三个按业务对象选：`BAPI_SALESORDER_CREATEFROMDAT2`（限 `BUS2032`）· `BAPI_CUSTOMERRETURN_CREATE`（限 `BUS2102` 退货）· `SD_SALESDOCUMENT_CREATE`（**不限**，可覆盖询价 / 报价 / 合同 / 贷项 / 借项） |
| 工单维护 | `BAPI_ALM_ORDER_MAINTAIN`：方法表 `BAPI_ALM_ORDER_METHOD`（`CHANGE` / `SAVE`）+ 抬头 + **变更标志 `…_HEADERS_UP`** + 长文本 `BAPI_ALM_TEXT`；⚠️ **改组件要先 `BAPI_ALM_ORDER_GET_DETAIL` 取旧值** |
| 货物移动 | `BAPI_GOODSMVT_CREATE`：`GM_CODE` 与事务码一一对应（`01` MB01 · `02` MB31 · `03` MB1A · `04` MB1B · `05` MB1C · `06` MB11 · `07` MB04）；⚠️ **退料 262 必须 `XSTOB = 'X'`**；⚠️ **它不替你挡重复收货**（标准 MIGO 会拦）⇒ 收货前先调 `SD_DELIVERY_ITEMS_RECEIVE`，**该 DN 已 101 收货时它返回空** |
| 物料主数据 | `BAPI_MATERIAL_SAVEDATA`：⚠️ 报 `MG046` ⇒ `MATERIALLONGTEXT` 里必须传**带前导零**的 MATNR；⚠️ 写扩展字段（`BAPI_TE_MARA` / `BAPI_TE_MARAX`）**必须置对应视图的更新标志**，否则「返回成功但主数据没更新」 |
| 发票冲销 | `BAPI_INCOMINGINVOICE_CANCEL`（MR8M）：冲销原因 —— 当月 `'03'`（过账日期取原发票日期）· 跨月 `'04'`（取当前日期）；⚠️ 贷项凭证必须把抬头 `INVOICE_IND = 'X'` 设上（否则报 `M8476`） |
| 交货单 | 改数量 / 拆批次用 `BAPI_OUTB_DELIVERY_CHANGE`；**过账收货用 `WS_DELIVERY_UPDATE_2`**（别拿前者当过账） |
| BP 主数据 | 批量用 `cl_md_bp_maintain=>maintain( … )`；⚠️ **批量不能用 `COMMIT WORK AND WAIT`，必须 `BAPI_TRANSACTION_COMMIT`**（否则只落一部分）；⚠️ `FS_API_BP001_CHANGE` 的 `VBUND` **必须带前导零**；⚠️ `RFC_CVI_EI_INBOUND_MAIN` 自 S/4 已废弃 |
| 采购信息记录 | ⚠️ **别用 `ME_DIRECT_INPUT_INFORECORD`**；走 `ME_INFORECORD_MAINTAIN` / `_MULTI`（`t_eina` / `t_einax` + `t_eine` / `t_einex`，X 结构只标**要改的字段**） |
| 读汇率 | `BAPI_EXCHANGERATE_GETDETAIL`（出参 `EXCH_RATE_V`）；⚠️ **逆向汇率由间接值换算，有精度风险**；换汇口径见 `knowledge/build/conversion.md` |
| 用户密码 / 状态 | 先 `BAPI_USER_UNLOCK` 再 `BAPI_USER_CHANGE`；`PRODUCTIVE_PWD = 'X'` 可设成生产密码 |

- ⚠️ **反直觉判据**：`BAPI_MAT_BOM_EXISTENCE_CHECK` —— **`RETURN` 表为空 = BOM 存在、非空 = 不存在**（别按「有返回就是成功」的习惯写）。
- ⚠️ 写 `Z*` / `Y*` 自建表**不需要** BAPI（直接 `MODIFY` / `INSERT`，见 `knowledge/build/abap-core.md`）。

## 三、跨系统五种形态

| 形态 | 语法要点 | 语义 |
|---|---|---|
| **同步 sRFC** | `CALL FUNCTION 'Z_FM' DESTINATION lv_dest …` | 等对方跑完，结果直接回来 |
| **异步 aRFC** | `… STARTING NEW TASK 'T1' DESTINATION lv_dest PERFORMING frm ON END OF TASK` | 不等结果；在**回调**里 `RECEIVE RESULTS FROM FUNCTION` 取 |
| **事务 tRFC** | `… IN BACKGROUND TASK DESTINATION lv_dest` + **`COMMIT WORK`** | 进队列，**`COMMIT WORK` 才真正发**；保证「最多执行一次」 |
| **并行 pRFC** | `… STARTING NEW TASK 'T1' DESTINATION IN GROUP grp` | 走 **RFC 服务器组**（`RZ12` 建组）并行 |
| **远程会话** | `CALL FUNCTION func IN REMOTE SESSION session …` | 仍是同步，但目标是**通信目标对象**（瞬态 / 有状态 + `AUTO_REOPEN`） |

- ⚠️ **官方：tRFC 已被 bgRFC 取代**（强烈建议改用 `CALL FUNCTION … IN BACKGROUND UNIT oref`）。bgRFC 的 `oref` 须实现 `IF_BGRFC_UNIT`；**同一对象上的多次调用进同一个 unit**，队列名 / 目的地名不同才并行。⚠️ **在对话模块里登记的 bgRFC，若没在那里 `COMMIT WORK`，调用方再提交也不会启动它**；⚠️ **一个 unit 内部不得 `COMMIT WORK` / `ROLLBACK WORK`、也不得触发隐式提交**；⚠️ bgRFC 的参数附加项**只有 `EXPORTING` / `TABLES`**。

**选型判据**：要**结果**且能等 → 同步 · 不要结果 / 要提速 → 异步（⚠️ **并行只推荐 `DESTINATION IN GROUP`**，自己用不同 task ID 造并行会在客户端与服务端都造成资源瓶颈）· **必须送到且只送一次** → bgRFC。

## 四、三条硬约束（跨系统参数不能随便传）

1. **参数要「扁平」**：⚠️ **引用变量（`TYPE REF TO`）不能直接传、也不能作深结构组件** —— 但**深行类型内表、结构、字符串可以传**；`string` / `xstring` 在**排队式（tRFC / qRFC）**里限制最多。`TABLES` 只能传**扁平行类型、无二级表键**的内表，且**已有的表头行不传**。
2. **目标系统必须有同名 FM 且接口签名一致** ⇒ 建议两边同版本传输，或用 **BAPI** 这类稳定标准接口。
3. **`DESTINATION` 里的目标名必须在 `SM59` 配好**（`'NONE'` = 本系统，⚠️ 但它**仍走 RFC 接口、会开新会话**，全局变量与内存**不共享**）。

## 五、最容易看不出错的几条

- ⚠️ **`sy-subrc` ≠ 业务成功**：`COMMUNICATION_FAILURE` / `SYSTEM_FAILURE` **必须在 `EXCEPTIONS` 里声明并处理** —— ⚠️ **没被接住的 RFC 失败会以运行时错误结束**（目的不存在 `CALL_FUNCTION_NO_DEST` · 被调 FM 未放开 RFC `CALL_FUNCTION_NOT_REMOTE`），不会安静留在 `sy-subrc` 里。
- ⚠️ **sRFC 成功返回即在调用方触发一次数据库提交**（**更新处理期间例外**）⇒ **别把同步 RFC 夹在「数据还没改完、不能提交」的过程里**。⚠️ **aRFC 同样触发一次提交**，且 **`WAIT FOR ASYNCHRONOUS TASKS … UP TO n SECONDS` 会切换工作进程并触发提交** ⇒ **绝不能夹在「打开 / 关闭游标」的 ABAP SQL 之间**。
- ⚠️ **aRFC：`IMPORTING` 不能收值**；**`CHANGING` / `TABLES` 只传出去、不回传** ⇒ 要结果只能回**回调**里 `RECEIVE` 取。结果**不能**在紧跟着的下一行读。
- ⚠️ **aRFC 回调能否执行有前提**：远程函数结束那一刻**调用程序必须仍存在于自己的内部会话中**，回调在**下一次工作进程切换**时执行 ⇒ 程序已结束 / 还压在调用栈上 ⇒ **回调静默不执行**。同一段里注册的多个回调**执行顺序未定义**。
- ⚠️ **回调里漏写 `RECEIVE`** ⇒ 连接被保留、行为**等同写了 `KEEPING TASK`**（官方明确这是编程错误）。只在**用了回调且 `RECEIVE` 带 `KEEPING TASK`** 时，同 task ID + 同目的地的重复调用才落到**同一 RFC 会话**。
- ⚠️ **`EXCEPTIONS` 短式（只列异常名、不写 `= n`）官方明令别用**：`CALL FUNCTION func EXCEPTIONS = 4.` 语法正确却几乎抓不到异常 —— 短式把它读成「异常名 `=` 与异常名 `4` 各配隐式返回码 `1`」，而作者想要的是 `EXCEPTIONS OTHERS = 4`。
- ⚠️ 形参名写错时 **sRFC 里绑定被静默忽略**；但 **FM 名或形参写错是运行时错误**（动态调用尤其）—— **FM 名来自程序外部（用户输入 / 自建表）时是严重安全风险，必须用 `CL_ABAP_DYN_PRG` 校验**。
- ⚠️ **RFC 里不能做类基异常处理**：远程 FM 抛类异常时**不传送**，改为抛经典 `SYSTEM_FAILURE`。
- ⚠️ **`IN REMOTE SESSION` 不支持** `SYSTEM_FAILURE` / `COMMUNICATION_FAILURE` 那套 `EXCEPTIONS` 写法，且**非类基异常不能配返回值**；`WSSELF` 下与 SAP GUI 之间的调用、用 `BACK` 的 RFC 回调**不可用**。
- ⚠️ **pRFC 的 `RESOURCE_FAILURE` 配返回码时不允许用 `MESSAGE`**（该异常 = 所有 AS 实例资源都不够）；**一个程序里只能用一个 RFC 服务器组**，官方建议**别用 `DEFAULT`**（用 `RZ12` 里显式定义的组）。
- ⚠️ **`IN BACKGROUND TASK` 之后忘了 `COMMIT WORK`** ⇒ 请求永远排队不发送；**`ROLLBACK WORK` 会删掉当前 SAP LUW 的全部登记**；⚠️ **`IN UPDATE TASK` 之后 `sy-subrc` 未定义** —— 注册成功的判据不是它。
- **目的地管理**：静态用 `SM59`（可编程维护：`RFC_MODIFY_R3_DESTINATION`）；⚠️ **动态目的地只用 `CL_DYNAMIC_DESTINATION` 创建**，且**绝不要把程序里的动态目的地抄到程序外**。
- ⚠️ **RFC 调报表报 `CNTL_ERROR`**：报表里读 ALV 控件对象（`CL_SALV_TABLE` 一类）在 RFC / 无前端场景取不到 `CNTL_HANDLE` ⇒ 要**按调用方式分支**，别无条件下控件路径（ALV 侧见 `knowledge/build/alv-common.md`）。
