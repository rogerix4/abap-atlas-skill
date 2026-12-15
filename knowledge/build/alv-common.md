# ALV 三选一：选路 · 文本 · 共同坑

> 一句话：**新开发一律 `cl_salv_table`；照骨架（含布局保存三句）写；单 ALV 不传容器、多 ALV 才传；显示之后再改配置一律无效；事件不触发不会报错，只会静默无反应。**
> API 签名现查（`CL_SALV_*` / `LVC_*` 在系统里 F2 就能看）。细节分三册：本册（选路与公共项）· `alv-salv.md`（SALV 骨架 / 承载 / 配置 / 事件 / 受限编辑）· `alv-grid.md`（OO ALV 与 Function ALV）。
> 衔接 → 写 SALV 骨架：`knowledge/build/alv-salv.md`；SALV 表达不了、要 OO ALV 或 Function ALV：`knowledge/build/alv-grid.md`。

## 一、四步

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | **选路**：新开发 → SALV；维护存量 `REUSE_ALV_*` → 能跑别动；SALV 表达不了 → OO ALV | §二 |
| 2 | **套骨架**：`factory` + 标准工具栏 + 列宽自适应 + 布局保存三句 | `alv-salv.md` §一；一次 `display( )`，之后不再 `WRITE` |
| 3 | **承载与配置**：单 ALV 不传容器；配置全在 `display( )` **之前** | `alv-salv.md` §二 / §三 |
| 4 | **核对**：列与数据对不上用 `&SOS`（仅前台） | 列名 / 数值不错位 |

## 二、选路

| 在做什么 | 用哪个 |
|---|---|
| 新开发报表列表 | `cl_salv_table`（SALV） |
| 维护老程序的 `REUSE_ALV_*` | 能跑就别动，重构时顺势换 SALV |
| SALV 表达不了 | `cl_gui_alv_grid`（OO ALV） |

**「SALV 做不到」只有四类**：① 逐格编辑与校验（只能按列开、有可见单元格上限）；② 逐格着色 / 单元格类型（按钮 / 复选框 / 下拉 / 热点）；③ 多 ALV 精确分屏；④ 层次列表（`cl_gui_alv_tree`）。

- `cl_demo_output` 只用于临时排查，不是交付路径。
- **三套都不能后台显示**：`display( )` 需要屏幕；后台走 spool 或服务端文件。

## 三、字段文本三档

- 每列必须**长 / 中 / 短三档齐全**；只给短文本算不合格（三档形参长度上限 10 / 20 / 40 字符）。口径：**短 = 简写 · 中 = 业务名 · 长 = 业务名全称**，**长文本不加英文 / 括号注释**；三档同文可以，只给一档不行。
- 写法格式：每列三行成一组，**组与组之间空一行**。
- **SALV**：`get_columns( )->get_column( '<字段大写>' )` 后分三次 `set_short_text( )` / `set_medium_text( )` / `set_long_text( )`；**不要把列引用先声明成 `cl_salv_column_table`**（返回类型不可隐式下调，激活报 `LO_COLUMN` 类型转换错误）。
- **Function ALV**：`SLIS_FIELDCAT_ALV` **没有 `REPTEXT`** 组件（只有 `REPTEXT_DDIC` 由 DDIC 带出）；写 `REPTEXT` 激活直接报 `No component exists with the name "REPTEXT"`。
- 例外：`LVC_FIELDCATALOG_MERGE` 从 DDIC 结构生成的目录视为满足，但生成后要核对长文本不为空。

## 四、三套共同的坑

1. **`display( )` 之后发状态栏消息被 ALV 覆盖** ⇒ 提示收口到末尾一个过程。
2. **传过程内局部内表 / 局部 SALV 引用** ⇒ 列表不出（引用与内表都要程序级全局）。
3. **显示之后再改配置** ⇒ 不生效；要改就先改再显示。
4. **图标名字写错不报错**，只表现为图标空白。
5. **改完数据不刷** ⇒ 界面看不到变化（`refresh( )`）。
6. **列 / 数值对不上先自查**：ALV 界面 `Shift + 右键连点三次` 或功能码 `&SOS`（不是事务码）对比「字段目录 ↔ 输出表」，只在前台可用。
7. **不要 `CLEAR` SALV 引用**（活动对象）；重复显示用 `refresh( )`，复位后台信息用 `CL_SALV_BS_RUNTIME_INFO=>CLEAR_ALL( )`。

## 五、边界

- **规范**：`SLIS_*` 的字段语义去读它自己的类型池源码。
- **禁止**：禁止拿 `DD03L` 查 `SLIS_*` —— 它们是类型池结构，不在 DDIC，查了回 0 行。
- 选完路就只读对应那册：SALV → `alv-salv.md`；OO / Function ALV → `alv-grid.md`。两册都不必通读。
