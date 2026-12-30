# Gotchas 症状索引

> 一句话：**先按症状查册子，只读命中段落，不把整套知识册通读；真实失败优先补进对应册子或卡片失败表。**
> 衔接 → `knowledge/route/modes.md`；平台门禁 → `knowledge/intake/platform-gate.md`；质量门 → `knowledge/verify/quality-gates.md`。

| 症状 | 先看哪里 | 关键判据 |
|---|---|---|
| RAP 激活报 `Type "<BDEF 名>" is unknown` / `No persistency` / 实现类仍不活跃 | `knowledge/build/rap.md` · `knowledge/build/rap-eml.md` | 实体名等于根视图名；managed 需 `persistent table`；先激活行为池类再激活 BDEF |
| 选择屏文本空 / ALV 列显示技术名 | `knowledge/build/skeleton.md` · `knowledge/build/alv-common.md` | 补文本元素与三档 `SELTEXT`；文本元素在激活后写 |
| 取数条件写了值却 0 行 | `knowledge/verify/silent-value.md` · `knowledge/build/sql.md` | CHAR 定长右对齐；先换谓词与字段表示核对 |
| `SUM` / 聚合看起来没有负号 | `knowledge/verify/query.md` | 判正负用 `WHERE 字段 < 0` 数行数 |
| 不报错但少行 / 金额差一点 / 条件不生效 | `knowledge/verify/silent-flow.md` · `knowledge/verify/silent-itab.md` · `knowledge/verify/silent-value.md` | 先列可推翻假设，再按证据链取证 |
| 删除后未激活清单仍有一行 | `knowledge/verify/atlas-evidence.md` | 删除判据用权威读 404/空与目录表；DDIC 删除残留不算 |
| 激活回包成功但工具说激活没执行 / 激活了 active 还是旧内容 | `cards/abap-object-edit/card.md` §6 · `knowledge/verify/atlas-evidence.md` | 激活没执行 ≠ 成功；工具自己会给两版比对（两版相同 ⇒ 这次写入没带来改动；两版不同 ⇒ 改动只在非激活版）；**先看回包是否说已自动恢复**：说已恢复（工具已用工作台那条路把正文激活）⇒ 直接继续；说没清掉 ⇒ 读回包给的恢复步骤与工作台答复，再请用户在 SE38 新开的编辑器里按一次激活（旧编辑器会把旧版写回） |
| 传输请求报对象已在别的请求 / 请求锁定 | `knowledge/intake/dev-process.md` | 认领已有请求；属主不是本轮用户先问；释放不可逆 |
| 目标系统是 ABAP Cloud，却要写经典报表 / 屏幕 / 直接 SELECT | `knowledge/intake/platform-gate.md` | 先判语言版本与 Clean Core 层级；改走 CDS / RAP / 分析 / released API |
| ATC / ABAP Unit 没跑、空结果、执行被禁 | `knowledge/verify/quality-gates.md` · `knowledge/verify/unit-test.md` | 认运行回包与结果；环境限制写未验，不写成通过 |
| 改接口/表结构前不知道影响面 | `knowledge/verify/quality-gates.md` | 先 where-used 列引用方，再定回归范围 |
| 老 release（7.50 等）语法边界报错 | `knowledge/build/sql.md` | 以目标系统语法检查/ATC 为准；混用 `@`、range 后接 `UP TO`、结构列序按老边界处理 |
| 标准表直写 / `EXEC SQL` / 绕过 Open SQL | `contracts/00-nonnegotiables.md` · `knowledge/cases/bp-credit-auto-expand.md` | 红线 §1；写前跑 `tools/lint.mjs`；走 BAPI / released API / 标准接口（如 CVI/CMD 伙伴功能） |
| CVI/CMD 写伙伴功能报 `CMD_API 116` / 伙伴行没落 | `knowledge/cases/bp-credit-auto-expand.md` | 更新分支 `TASK='M'` 不映射 partner；已有用 `'U'` + `DATAX`，新增用 `'I'`，空值跳过 |
| 命名族不对 / 重名 | `contracts/10-naming.md` · `config/defaults.json` | 提议 → 查重 → 用户确认 → 才建；正则只在 defaults |
| ALV 字段目录 / 布局 / 事件表写进 FORM | `knowledge/build/abap-core.md` | ALV 结构按全局边界处理；传出内表与对象引用硬性全局 |
| 程序抬头 / 事件块 / 段落序不对 | `knowledge/build/skeleton.md` | 套模板；四个事件块保留；变更记录按规则 |
| 增强点找不到 / 实施类没被调用 | `knowledge/build/enhancement.md` | 先用 where-used 与增强查询列挂点；再证明被调到 |
| Excel / CSV / xlsx 读写接不上 | `knowledge/build/file-excel.md` · `knowledge/build/file.md` | 先判格式与运行环境（前台/后台）；**读 Excel 按 `CL_FDT_XL_SPREADSHEET` → `ALSM_EXCEL_TO_INTERNAL_TABLE` → 系统里已有的 `ZALSM_EXCEL_TO_INTERNAL_TABLE` → 已装的 abap2xlsx → 都不行/格式很复杂才 OLE 这个顺序挑**（没有的别自己造） |
| 标准 BAPI / RFC / 接口 | `knowledge/build/bapi-rfc.md` | 先查标准对象与 released 状态；回读签名 |
| 表单 / 打印 / PDF 输出 | `knowledge/build/print.md` | 按表单类型选路线；渲染与取数分开取证 |
| 同一张表单在 A 系统正常，B 系统条码 / 二维码 / 图不出 | `knowledge/build/print.md` §九 | 三源：SE73 条码类型（`TFO05` / `TFO06`，跨 client）· 样式字符格式 `TDBARCODE` · 表单抬头；先比配置表再读 XML |
| tcode 查不到程序 / 同功能在另一系统的 tcode | `knowledge/route/atlas.md` §四 | tcode 不是仓库对象：`TSTC`（`PGMNA`）· `TSTCT`（按 `TTEXT` 搜）；用户给的映射先核对 |
| 查表报 `Unknown column name` | `knowledge/route/atlas.md` §四 | 先读表结构（`DD03L` / 字段预览）再写 SELECT |
| 权限 / DCL 不生效 | `knowledge/build/access-control.md` · `knowledge/verify/quality-gates.md` | 注解只声明意图；配 DCL 并用无权限用户验 |
| 内表为空时 `FOR ALL ENTRIES` 反而取回全表 | `knowledge/build/sql.md` · `knowledge/build/performance.md` | 驱动集先判空；能用 `WITH` + CTE 就用它（空驱动集 ⇒ 结果为空） |
| 取数 `INTO` 结构列序错位 / 激活全绿但数据错位 | `knowledge/build/sql.md` · `knowledge/verify/silent-value.md` | 按位置赋值；列序对齐，或用 `INTO TABLE @DATA(...)` 由选择列定型 |
| ALV 按钮不出现 / 事件没反应 / 改配置不生效 | `knowledge/build/alv-salv.md` · `knowledge/build/alv-common.md` | 单 ALV 不传容器；配置全在 `display( )` 之前；CUA 状态与功能码先读回 |
| 屏幕字段空 / `MODULE` not found / `SET PF-STATUS` 无效果 | `knowledge/build/dynpro.md` · `knowledge/build/selection-screen.md` | 字段名与全局字段一致；模块名一致；GUI 状态真实存在 |
| BAPI 返回成功但单据不存在 / `sy-subrc = 0` 但业务报错 | `knowledge/build/bapi-rfc.md` | 逐条看 `BAPIRET2`；成功才 `BAPI_TRANSACTION_COMMIT`，失败回滚 |
| `SUBMIT` 后面的代码不执行 / 拿不到返回值 / 列表截留失败 | `knowledge/build/program-call.md` | 带 `AND RETURN`；回传只靠内存或 `EXPORTING LIST TO MEMORY` |
| BDC 跑到一半停住 / 批量录屏没反应 | `knowledge/build/batch-bdc.md` | `MODE` 用 `N` 或 `E`；逐条看 `MESSAGES INTO`；大批量走会话方式 |
| 慢但 trace 找不到热点 / 改完说不清变快没有 | `knowledge/build/performance.md` · `knowledge/verify/proof-protocol.md` | 先取改前基线；同一入口同一指标复测；分报 DB 与 ABAP 时间 |
| 打印报 `SSFCOMPOSER/010` 等 / 后台无输出 | `knowledge/build/print.md` | 缺省设备在用户主数据；取 OTF 不传设备；后台走 spool |
| 单据 / 主数据取数行数翻倍或串行 | `knowledge/domain/documents.md` · `knowledge/domain/master-data.md` | 键与字段先查 `DD03L`；少一个组织键就重复行；抬头行数 ≠ 项目行数 |
| 删了对象搜索里还看得到 / 目录行删不掉 | `knowledge/deliver/deliver.md` · `knowledge/verify/atlas-evidence.md` | 删除判据是权威读 404/空；仍在未释放请求里的目录行按请求状态判 |
| 建壳即 active / 类主源码为空 / 测试类补不了 | `cards/abap-object-build/card.md` §3 · §6 | 建时一并给源码；测试类只在创建时带 `testclasses`；`$TMP` 空壳收工前删 |
| 激活回包成功却没有活跃版 / 搜索帮助建了不生效 | `cards/abap-object-build/card.md` §6 | 个别激活器只点头不产出；判据换成权威读活跃版，做前先声明这一限 |
| 接口 / BAPI / BDT / 批量导入改完没有运行验证 | `knowledge/intake/dev-process.md` · `knowledge/verify/atlas-evidence.md` | 补接口语义证据与一次运行验证；不能运行写「未验 + 原因」 |
