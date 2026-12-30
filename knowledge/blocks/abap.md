# 块地图 · ABAP

> 这个块管**后端 ABAP 本身**：程序、类、DDIC、报表、文件、表单、增强、单测、排错、交付。
> 读完本页 → 进对应卡片 → 卡里点名的册子才读。

## 卡清单

> 下表由 `node tools/build-routes.mjs` 从卡片 `description` 生成（路由依据是完整触发描述）。

<!-- routes:begin -->
| 卡 | 触发（卡片 description，路由依据） |
|---|---|
| `abap-tech-design` | 开工前把需求定成技术方案 —— 对象清单、接口契约、数据流、权限、验收，加技术路线选型与拆分顺序。用户说「出个技术方案」「这个需求怎么实现」「用哪种做法」「拆成哪几个对象」「先设计再写」时用。只出设计，不建对象、不写源码；读 FS 并翻译业务逻辑走 fs-intake。 |
| `abap-object-build` | 新建 ABAP 仓库对象并让它真正可用（程序 / Include / 类 / 接口 / 异常类 / 测试类 / 函数组 / 函数模块 / 透明表 / 结构 / DDIC 视图 / 数据元素 / 域 / 表类型 / 类型组 / 锁对象 / 搜索帮助 / 消息类 / 包）。用户说「建个类」「建张表」「加个数据元素」「做个函数模块」「建个表类型」「建个消息类」时用。只管把对象建出来并激活；写业务代码用 abap-report / abap-object-edit，建视图用 cds-model，建服务用 rap-service。 |
| `abap-object-edit` | 改一个已存在的 ABAP 对象（程序 / 类 / 接口 / 函数模块 / Include / 表结构等）。用户说「老程序加个字段」「改个逻辑」「修个 bug」「这段代码改一下」「加个校验」时用。改的是存量：先读再改、只动该动的行；从零建对象用 abap-object-build。 |
| `abap-report` | 从零建一张 ABAP 报表（选择屏幕 + 取数 + ALV 输出）。用户说「做个报表」「查询程序」「清单」「对账表」「导出 Excel 的报表」且对象是新建的时用。改造老报表用 abap-object-edit；只查数不改程序用 abap-verify-data。 |
| `abap-dynpro` | 建模块池程序与屏幕 —— 普通屏 / 子屏 / 弹窗 / 选择屏，写流逻辑与界面模块。用户说「做个带屏幕的程序」「加个弹出窗口」「这屏字段要动态显示隐藏」「做个子屏幕」「按钮不好使」「屏幕字段不亮」时用。屏幕号从 9000 起编。只有选择屏、没有对话屏幕的报表用 abap-report。 |
| `abap-interface` | 做系统间或程序间的接口与批处理 —— 调标准 BAPI 建单改单、对外提供 RFC、SUBMIT 跑别的程序、程序间传值、BDC 批量录屏。用户说「调 BAPI 建个采购订单」「给外部系统提供接口」「跑另一个程序拿结果」「批量导入」「做成后台作业」时用。先判方向与实时性，再选通道。标准程序里加校验用 abap-enhancement；读用户文件做校验用 abap-file-io。 |
| `abap-file-io` | 文件与 Excel / CSV 的读写 —— 上传下载、把查询结果导出、按模板生成 Excel、读用户传的模板、后台作业里的文件限制。用户说「导出到 Excel」「导入这个表」「生成个 csv」「读我上传的文件」时用。从零建一张报表走 abap-report。 |
| `abap-form-output` | 打印 / 渲染表单 —— SmartForm / SAPscript / Adobe form 输出到 PDF 或 spool。用户说「打印这个单据」「生成 PDF」「套表单输出」「做个打印程序」时用。含渲染取数与报错分诊。导出 Excel / CSV 用 abap-file-io；屏幕上的列表用 abap-report。 |
| `abap-enhancement` | 给标准功能加校验或改行为 —— BAdI 定义与实现、隐式增强点、用户出口、BTE。用户说「标准程序不够用」「采购订单保存时要多校验一步」「这个标准功能要改」时用。含挂点选择、实现类生成与实施案例库。调标准 BAPI 建单改单用 abap-interface；改自家 Z 程序用 abap-object-edit。 |
| `abap-unit-test` | 给 ABAP 代码写单元测试，或用测试证明一段逻辑对。用户说「加个单测」「怎么证明这段逻辑对」「跑一下测试」「覆盖率多少」时用。含测试类怎么建、测试关系怎么挂、结果怎么读。只查数据对错用 abap-verify-data。 |
| `abap-review` | 审一段 ABAP 代码或一个对象的改动 —— 红线、取数、内表、异常、文本、命名逐条过，每条给位置与判据。用户说「review 一下」「这段代码有没有问题」「上线前看一遍」「帮忙看看这段」时用。判据来自契约与 lint 规则，不评个人口味。交付前的请求号与残留检查用 abap-deliver。 |
| `abap-debug-silent` | 不报错但结果不对 —— 金额差一分、少几行、条件不生效、字段空、状态没变。用户说「跑出来不对」「数据对不上」「怎么少了几条」「昨天还好今天不对」时用。含假设-验证循环与取证顺序。只查数不改程序用 abap-verify-data；要改代码用 abap-object-edit。 |
| `abap-performance` | 查一个 ABAP 程序或作业慢在哪，并把它改快 —— 取数、内表、循环、批处理量级。用户说「跑得太慢」「超时」「导不出来」「月末跑不动」「优化一下」时用。先取慢的证据再动手，改完复测同一个指标。结果不对但不报错用 abap-debug-silent。 |
| `abap-verify-data` | 只读查数：取一个值、核对一张表、证明一段 SQL 的数对不对。用户问「这个数是多少」「帮我查一下」「这批单据现在是什么状态」「系统里有多少条」「这套系统什么版本、装了哪些组件、这个类型认不认」时用。只改查询，不改任何对象；「结果不对、要找真因」走 abap-debug-silent。 |
| `abap-deliver` | 说「做完了 / 激活了 / 可以上生产了」之前走这一遍。用户问「能交了吗」「传请求号了吗」「上生产要准备什么」「还有没清的东西」时用。含传输、残留清理、证据与答复形状。单点改动或修一个错用 abap-object-edit；要审查结论用 abap-review。 |
| `abap-migrate-object` | 把一个对象搬到另一套系统，或照老程序复刻一套新的（复制程序改名 / 跨系统迁移 / 老程序重建）。用户说「照这个再做一个」「从别的系统搬过来」「把这套逻辑复制过来」时用。含依赖顺序与差异核对。从零建新对象用 abap-object-build；只改现有对象用 abap-object-edit。 |
<!-- routes:end -->

> `abap-tech-design` 也在入口表直连 —— 只出方案、不写码时不必先过本页。

## 顺序（跨卡）

1. **先判模式**：只读/设计走 `knowledge/route/modes.md`；变更/交付先判平台门（`knowledge/intake/platform-gate.md`）并落地系统/请求/对象。
2. **读现状 / 查重**：改存量先读活跃版；建新先查重与命名确认。
3. **写 → 检查 → 激活 → 回读**：四步按序，卡里工具名只作指向。
4. **质量门与交付**：质量门见 `knowledge/verify/quality-gates.md`；收尾按 `abap-deliver` 与 `knowledge/verify/atlas-evidence.md`。

## 跨卡通用

模式 → `knowledge/route/modes.md` · 平台门禁 → `knowledge/intake/platform-gate.md` · 质量门 → `knowledge/verify/quality-gates.md` · 证据 → `knowledge/verify/atlas-evidence.md` · 症状 → `knowledge/gotchas/index.md` · 被拒 → `knowledge/route/atlas.md` · 无通道 → `knowledge/route/no-mcp.md` · 工具怎么调 → 工具自己的说明（`adt_help`）。

具体册子只在各卡的 §7 里列，这里不重复。

## 这个块不做什么

- 不建 CDS 与 RAP → 去 `cds` / `rap` 块。
- 不管系统、凭据、包白名单 → `abap-atlas` 的配置。
