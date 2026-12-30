# 子程序与功能模块

> 一句话：**主干只写 `PERFORM` 清单，逻辑全在下层**；`FORM` 名一律 `frm_` 前缀，参数必须带类型。
> 衔接 → 程序骨架与段落序：`knowledge/build/skeleton.md`；声明位置与全局边界：`knowledge/build/abap-core.md`。

## 一、主干六步（`START-OF-SELECTION` 里每步一个 `PERFORM`）

| 步 | 子程序 | 职责（只做这件事） |
|---|---|---|
| 1 | `frm_initialize_data` | 初始化：range · 系统变量 · 全局变量。多个 range 各自开下层子程序，不挤在一个 `FORM` |
| 2 | `frm_process_input_data` | 入站接口的输入处理 —— **只有接口程序才需要** |
| 3 | `frm_select_data` | **取数唯一入口**：所有 `SELECT` 在它调的下层；一个 `SELECT` 一个子程序 |
| 4 | `frm_process_data` | **处理逻辑唯一入口**：所有处理子程序由它调用 |
| 5 | `frm_combine_data` | 只把处理结果拼成最终输出结构；**非必需** |
| 6 | `frm_output_data` | 只做格式化输出；**不放数据处理**（那是第 4 步） |

第 1、3、4 步在 `START-OF-SELECTION`；第 5、6 步在 `END-OF-SELECTION`。

## 二、层次：入口只写 `PERFORM` 清单

```text
frm_select_data
  ├── frm_select_<源1>
  └── frm_select_<源2>
frm_process_data
  ├── frm_process_<对象1>
  └── frm_process_<对象2>
```

**判据**：入口子程序里没有实际逻辑，只有 `PERFORM` 清单 + 必要注释 —— 入口看结构，下层看细节。

## 三、参数纪律

- 参数命名与变量同规；**类型必须写**：`USING iv_amount TYPE ty_amount.` —— 裸 `USING iv_amount.` 违规；用 `TYPE`，不用 `STRUCTURE`。
- ⚠️ **实参位不收表达式**：`PERFORM f USING CONV #( text-001 ).` 报 `Field "CONV" is unknown`（`USING` / `CHANGING` 都要可寻址的数据对象）⇒ 先在上一行算好放变量再传。
- ⚠️ **内表参数写具体表类型**：`USING it_out TYPE STANDARD TABLE` 这类通配参数里，`ASSIGNING FIELD-SYMBOL(<ls>)` 后写 `<ls>-comp` 编译报「没有名为 comp 的组件」⇒ 先 `TYPES ... tt_out TYPE STANDARD TABLE OF ty_out`，参数写 `TYPE tt_out`。
  - 对比：**方法实参位可以**收 `CONV #( ... )`，且这里不算冗余转换（形参是定长的 `scrtext_s/m/l`）—— 别为了消警告把方法那里的 `CONV` 拆掉。
- **高数据量内表不通过参数传**（走全局）；只有小内表才传参。
- 优先 `USING` / `CHANGING`，少用 `TABLES`。
- 参数太多 ⇒ ① 合成一个结构传参；② 或传小内表；③ 或传 range。
- `TABLES` / `USING` / `CHANGING` 三块各自成列对齐。

## 四、子程序注释抬头（照抄）

```abap
*&---------------------------------------------------------------------*
*& Form frm_<动作>_<对象>                                              *
*&---------------------------------------------------------------------*
*& <这一段做什么；业务规则一句话>                                      *
*&---------------------------------------------------------------------*
*& --> <入参；没有就写「无（读全局 <名> / 选择屏幕 <名>）」>           *
*& <-- <出参；没有就写「无（直接显示）」>                              *
*&---------------------------------------------------------------------*
FORM frm_<动作>_<对象>.
  ...
ENDFORM.
```

每个子程序必须有说明；复杂子程序必须、简单子程序建议。`-->` / `<--` 没有也要写明「无」以及它从哪取；每行补到第 72 列再写 `*`。

## 五、功能模块本体

- **`FUNCTION` … `ENDFUNCTION` 之间不许塞复杂逻辑**：只放子程序 / 其它 FM 调用；简单 `IF` · `CASE` · `LOOP` 可以；取数与复杂处理必须出到子过程。
- **例外**：FM 全部代码（含注释）不超过 100 行时可以不分。
- 调用 FM 时，不用的 `IMPORTING` / `EXPORTING` / `TABLES` 参数连注释行一起删；参数建议对齐。
