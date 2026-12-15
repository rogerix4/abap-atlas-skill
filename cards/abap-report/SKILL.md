---
name: abap-report
description: 从零建一张 ABAP 报表（选择屏幕 + 取数 + ALV 输出）。用户说「做个报表」「查询程序」「清单」「对账表」「导出 Excel 的报表」且对象是新建的时用。改造老报表用 abap-object-edit；只查数不改程序用 abap-verify-data。
block: abap
---

# 报表：骨架 → 选择屏 → 取数 → ALV

## 1. 触发

- 新建一个 `PROG`，带选择屏幕与列表输出。
- 不适用：改存量报表 → `abap-object-edit`；只要一次性的数据答案 → `abap-verify-data`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **系统 / 包 / 请求号** | `adt_system_list` + 用户点名 | 建错系统或写不进可传输包 |
| **程序名与描述** | 命名流程（`contracts/10-naming.md` §2） | 名字不合族要先改到合族再建 |
| **取数口径与输出列** | 用户 / FS；字段语义先查 `DD03L` / `DD04T` | 列名对、语义错，比报错更贵 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 判语言版本；ABAP Cloud 下经典选择屏/报表形态受限，先改走 CDS / RAP / 分析，或确认目标为 Standard ABAP。

1. **起名与查重**：按 `naming.patterns.PROG`；查同名程序与已占用名字；用户确认。
2. **建壳**：程序名 + 描述（按系统登录语言写，不硬编码语言），一次交出去。
3. **套骨架**：`templates/abap/report.prog.abap` 复制到本地，把占位值换成真值：
   - 抬头四项（程序名 / 描述 / 作者 / 完成日期）**必须写实值**，作者 = 当前 SAP 登录名（先问用户，别写 工具名）。问不到就不写：答复里留「作者未定：需 SAP 登录名」，不编一个凑数。
   - 变更记录块：**新建时只留表头，不写任何变更行**。
4. **选择屏幕**：参考 DDIC 字段就能白拿 F1/F4/校验（`knowledge/build/selection-screen.md`）；只写「合不合法」的校验。
5. **取数**：带驱动集的 `SELECT`（`WHERE` / `FOR ALL ENTRIES` / `UP TO n ROWS`）；禁全表扫。
6. **输出**：ALV 字段目录每条都要 `SELTEXT_L` / `SELTEXT_M` / `SELTEXT_S` 三档文本。
7. **写入 → 检查 → 激活**：写完检查，0 错再激活。
8. **回读**：读 `active` 版本，再核未激活清单（只认本轮未激活的对象；DDIC 删除残留不算 → `knowledge/verify/atlas-evidence.md` §一）。
   - （有 abap-atlas 时：`adt_object_create` · `adt_object_write` · `adt_object_check` · `adt_object_activate` · `adt_object_read` · `adt_inactive_list`）

## 4. 产物

按这个骨架给：

```text
程序：<名>（激活 ✓，回读一致）

选择屏幕
| 参数 | 类型 | 必输 | 文本 |
|---|---|---|---|

输出列
| 列 | 来源表.字段 | 短 / 中 / 长文本 |
|---|---|---|
```

- 三张表缺一张就不算交；文本三项没有就是没做文本元素。

## 5. 完成判据

- `adt_object_check` 零错误；程序激活。
- 骨架块序与 `templates/abap/report.prog.abap` 一致（TYPE-POOL / TYPES / CONSTANTS / DATA / DEFINE / CLASS / SELECTION-SCREEN / 事件 / 子程序）；模板里的空块保留注释头。
- 抬头四项是真值，作者是 SAP 登录名，不是 `<作者>` / 工具名 / Windows 账号。
- 每条 `SELECT` 都有驱动集；每个 ALV 列都有三档文本。
- 输出字段的类型来源是 DDIC（`TYPE <表>-<字段>` 或数据元素），不是裸 `CHAR*`。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| 激活报 `END is not expected` | 链式声明块末组件写了句号 | 末组件不带句号，`END OF` 后才有 |
| 运行 dump `ITAB_ILLEGAL_SORT_ORDER` | 对排序 / 哈希表用了 `APPEND` | 改 `INSERT INTO TABLE` 或换标准表 |
| `ITAB_DUPLICATE_KEY` | 目标带 `UNIQUE KEY`，`INTO` 列顺序错位 | 列顺序对齐，或让目标结构由选择列决定 |
| ALV 列显示技术名 | 缺 `SELTEXT_*` | 三档文本补齐 |
| 选择屏文本空 | 没配文本元素 / 选择文本 | 补文本元素；`SELECT-OPTIONS s_x` 的 key 是 `S_X` |
| 后台跑没输出 | 前台函数 / 对话框在后台不可用 | 按 `knowledge/build/file.md` 的后台分支 |

## 7. 只读这几册

**必读**：`knowledge/build/skeleton.md`（骨架与段落序）· `knowledge/build/selection-screen.md` · `knowledge/build/alv-common.md`（选路与公共坑）+ `knowledge/build/alv-salv.md`（骨架 / 承载 / 配置 / 事件）· `knowledge/build/sql.md`。

**按需**：目标为 ABAP Cloud 或语言版本不明时先读 `knowledge/intake/platform-gate.md`；要动态控屏 / F4 值帮助 / 动态选择屏时再读 `knowledge/build/selection-screen-dynamic.md`；SALV 表达不了（逐格编辑 / 单元格类型 / 精确分屏 / 层次列表）时再读 `knowledge/build/alv-grid.md`；要写分组 / 合计 / 排序 / 多层循环时再读 `knowledge/build/itab.md`（`AT` 分组要先排序、哪些语句不设 `sy-tabix`、排序表与哈希表的写操作限制）；数据量大或要压耗时再读 `knowledge/build/performance.md`。
