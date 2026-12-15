# 金额与单位的换算

> 一句话：**换币种要汇率（按日期 + 汇率类型），换单位要换算因子 —— 两类别混用会得到「看着对、量纲错」的数。**
> 语义注解 → `knowledge/build/cds-modeling.md`；汇率与单位是配置数据，不是代码。

## 一、先判换的是哪一类

| 换什么 | CDS 侧 | ABAP 侧 | 结果落点 |
|---|---|---|---|
| 金额（币种） | `currency_conversion( … )` | `CONVERT_TO_LOCAL_CURRENCY` | 带币种字段的金额（`CURR`） |
| 数量（计量单位） | `unit_conversion( … )` | `UNIT_CONVERSION_SIMPLE` | 带单位字段的数量（`QUAN`） |

## 二、CDS 侧

**金额换币种** —— 参数按名传，结果**必须 `cast`** 到金额类型：

```sql
cast( currency_conversion(
        amount             => <金额字段>,
        source_currency    => <源币种字段>,
        target_currency    => :P_DisplayCurrency,
        exchange_rate_date => <业务日期字段>,
        exchange_rate_type => 'M'
      ) as <金额元素> )
```

- `exchange_rate_date` 传**业务日期**（创建 / 过账 / 交货），不是当天。
- `exchange_rate_type` 是字符字面量，用哪个跟财务口径走。
- `cast` 之后才能进算术。

**数量换单位** —— 三个必给 + 一个决定「换不了怎么办」：

```sql
division( unit_conversion( quantity       => src.<数量>,
                           source_unit    => src.<单位>,
                           target_unit    => trg.<单位>,
                           error_handling => 'SET_TO_NULL' )
          , src.<数量>
          , 14 )
```

- `error_handling => 'SET_TO_NULL'`：换不出来给**空值**、不中断查询 —— 报表取数用这个。

## 三、ABAP 侧

**金额换币种**：

```abap
CALL FUNCTION 'CONVERT_TO_LOCAL_CURRENCY'
  EXPORTING
    date             = <单据日期>       " 无默认值，必传
    foreign_amount   = <金额>
    foreign_currency = <源币种>
    local_currency   = <目标币种>       " 名字叫 local，填的是「目标」
    type_of_rate     = 'M'              " 默认就是 'M'
  IMPORTING
    local_amount     = <结果>
  EXCEPTIONS
    no_rate_found    = 1
    OTHERS           = 2.
```

- ⚠️ **任意方向都用它**：源币填 `foreign_currency`、目标币填 `local_currency` —— 参数名里的「local」不限定本币。
- ⚠️ **`no_rate_found` 必须处理**：异常分支里 `local_amount` **不是空、是原金额**（FM 一开头就把源金额赋过去）⇒ 不判返回值就会把原币当目标币用。
- 参数是泛型（`TYPE any`）⇒ 类型不匹配**编译期挡不住**；金额与币种字段要成对给。

**数量换单位**：

```abap
CALL FUNCTION 'UNIT_CONVERSION_SIMPLE'
  EXPORTING
    input       = <数量>
    unit_in     = <源单位>        " LIKE t006-msehi
    unit_out    = <目标单位>
  IMPORTING
    output      = <结果>
  EXCEPTIONS
    conversion_not_found = 1
    OTHERS               = 2.
```

- 单位必须是**系统里定过的计量单位**（`t006-msehi` 类型）。
- ⚠️ **`no_type_check` 默认 `'X'`（不查类型）** ⇒ 传错类型不报错、只算出一个怪数；要它查就传空。
- 异常分两类：`conversion_not_found` / `units_missing` / `unit_in_not_found` / `unit_out_not_found` = 单位没配好；`overflow` / `division_by_zero` = 数的问题。至少处理 `OTHERS`，别让结果带着旧值往下走。

## 四、口径与坑

- **日期口径**：换汇用**业务单据日期**；用当天等于把历史金额按今天的汇率重写。
- **换完别和原值混算**：同一列里既有换过的又有没换的，合计没有意义 —— 要么全换，要么分两列。
- **数换了、币种 / 单位字段也得跟着换**：只换数不改币种字段 = 表里说错单位。
- **换不出来给空，不给 0**：0 会被当成「金额确实是 0」。
- **汇率与单位是配置数据**：`TCURR` 与 `T006` 在目标系统里得有对应条目 —— 跨系统复刻时先核。
