# 单元测试：测什么、怎么断言

> 一句话：**测「会静默错」的东西**（转换、汇总、边界、业务规则）；断言要能定位到规则，不要只断言「跑通了」。
> **单测是唯一能真跑一段 ABAP 的通道**：怀疑某条语言行为（转换、比较、截断）时，写一条 `FOR TESTING` 断言它 —— 跑出来通过就是事实，失败就是那本书写错了。
> 卡 → `cards/abap-unit-test/card.md`；静默错清单 → `silent-value.md`。

## 一、值得测的四类

| 类型 | 例 | 为什么值得 |
|---|---|---|
| **转换 / 格式化** | 数值 → 字符、日期期间换算、单位 / 币种 | 错了不报错，结果偏一位 |
| **汇总 / 分组** | 按键合计、`AT … ENDAT` 小计、空组 | 空表 / 单行 / 跨组三种边界各错一次 |
| **边界值** | 0 / 负数 / 空串 / 初始日期 / 最大长度 | 生产上第一次出现就是事故 |
| **业务规则** | 状态迁移、优先级、回退规则 | 规则改了没人知道 |

## 二、最小骨架

```abap
CLASS ltc_rule DEFINITION FOR TESTING
  DURATION SHORT RISK LEVEL HARMLESS.
  PRIVATE SECTION.
    METHODS: empty_input_returns_zero FOR TESTING.
ENDCLASS.

CLASS ltc_rule IMPLEMENTATION.
  METHOD empty_input_returns_zero.
    DATA(lt_rows) = VALUE ty_rows( ).
    cl_abap_unit_assert=>assert_equals(
      act = zcl_demo=>total( lt_rows )
      exp = 0
      msg = `空输入必须返回 0` ).
  ENDMETHOD.
ENDCLASS.
```

## 三、断言纪律

1. **一条用例只证一条规则**，方法名写成规则（`empty_input_returns_zero`）—— 失败时看名字就知道哪条坏了。
2. **`msg` 写业务口径**，不写「测试失败」。
3. **别只断言 `sy-subrc`**：`0` 只说明语句跑了，不说明结果对；要比值。
4. **金额 / 数量用 `p` 或 `decfloat` 比**，不要用浮点相等。
5. **测「不该变」的东西**：改造类需求要有一条「旧行为不变」的用例。
6. **执行被 client 关闭**：报「执行被禁止」时，结论写「未验：本 client 禁止执行」；不为跑起来改测试、也不换 client 猜。
7. **不测框架**：`cl_abap_unit_assert` 自己不用测；也不要在测试里连外部系统。

## 四、跑与判

- 执行：在本系统跑一次 ABAP Unit（容器类 + 本地测试类）；判据看跑了多少条、通过 / 失败各几条，不看状态栏话术。
- **怎么读 JUnit 回包**：看 `<testsuites tests= failures= errors= time=>` 四个属性；单个 `<testcase>` 的 `time` 与名字一起看，失败才有 `<failure>`。
  - ⚠️ **`asserts="0"` 不是「没跑断言」**：SAP 对 `cl_abap_unit_assert` 的断言不计入这个属性，一律回 0 ⇒ 拿它当证据会误判成「测试空跑」。
- ⚠️ **报告「0 条方法」不等于没写测试**：三种实测情形都会把整轮变成 0 条 ——（a）被 `SUBMIT` 调起的程序 dump（`CALL SELECTION-SCREEN` 调不存在的屏幕 ⇒ `DYNPRO_NOT_FOUND`，测试报告 0 条方法）；（b）带 `USING SELECTION-SCREEN` / `USING SELECTION-SET` 的 `SUBMIT` 在无对话进程里直接终止（0 条方法，且没有转储）；（c）深层嵌套 `SUBMIT` 撞内部会话上限（整条调用链被删，0 条方法、无转储）。报告为空时先去 `adt_dump` 按用户查归属，别当成测试没生效。
- 报表类程序没有 headless 入口 ⇒ 逻辑要能被测试类调到（抽成方法 / 全局类），否则只能人工跑并写进「未验项」。
- 测试类放本地测试 include（`FOR TESTING`）或独立测试类（用测试关系挂到被测对象，见 `cards/abap-unit-test/card.md` §3）；**不建**正式业务类；跑完不留在生产包里。

## 五、三个反例（都过测试但拦不住错）

- **只断言 `sy-subrc = 0`**：语句跑通不等于结果对。
- **拿边界值当普通值**：只测 1 / 2 组数据，空表与单行没测 ⇒ 生产第一条就错。
- **断言写成恒真**：拿被测方法自己的输出当期望值（`exp = act`），测试永远绿。
