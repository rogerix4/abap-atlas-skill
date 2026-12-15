# 消息与异常：选通道 → 选类型 → 定文本 → 选位置

> 一句话：**用户要改 → `MESSAGE`；调用方要处理 → 异常；文本放消息类；类型按「能不能继续」选；发之前先确认位置不会吞掉它。**
> 文本元素与硬编码 → `knowledge/build/abap-style.md`；应用日志与本册同源（§七）。

## 一、四步

| 步 | 做什么 | 判据 |
|---|---|---|
| 1 | **选通道**：用户要看见、要改 → `MESSAGE`；调用方要编程处理 → 异常 | §二 |
| 2 | **选类型**：改一下还能继续 `E`；只告知 `S` / `I`；整件事废了 `A`；可疑但可继续 `W` | `S` 只进状态栏 |
| 3 | **定文本源**：消息类（`T100`）；临时兜底用 `00`（`&1…&8` 占位） | 代码里不写中文长句 |
| 4 | **选位置**：§四；ALV 之后 / 连发两条都会被吞 | 用户真的看得到 |

## 二、消息 vs 异常

| | `MESSAGE` | 异常（`RAISE` / `CX_*`） |
|---|---|---|
| 面向谁 | 最终用户 | 调用方代码 |
| 典型 | 选择屏幕校验 · 操作提示 | 可预期业务失败 · 需回滚 / 重试 |
| 可测性 | 差（要跑起来看） | 好（可断言） |

- 判据：「用户要改」发消息；「调用方要处理」抛异常。可接力：`CATCH` 之后转成一条用户看得懂的消息。
- 多种失败给**不同消息号 / 不同返回码** —— 一个返回码塞两种原因，调用方分不清该重试还是改输入。

## 三、六种类型

| 类型 | 行为 | 用途 |
|---|---|---|
| `A` | 终止事务并回滚 | 无法继续的严重错误 |
| `E` | 停在原处、字段保持可改 | 输入校验失败 |
| `I` | 信息框，继续执行 | 告知 |
| `S` | 只写状态栏，不打断 | 正常结束提示 |
| `W` | 确认后继续（也可取消） | 可疑但允许 |
| `X` | 短转储退出 | 几乎不用 |

- `S` 会被后面的 `display( )` / 另一条消息覆盖；`X` 在任何位置都是运行时错误。

## 四、位置：能发什么、在哪会丢

| 位置 | 能发什么 |
|---|---|
| `AT SELECTION-SCREEN` / `ON <字段>` | `E` / `W` / `I` / `S`（`E` 把光标放回该字段） |
| `PAI`（对话模块） | 同上 |
| PBO / `AT SELECTION-SCREEN OUTPUT` | **只有状态栏**（`E` / `W` 不弹框） |
| `START-OF-SELECTION` | 全部；`E` / `A` 在这里终止程序 |
| `INITIALIZATION` | 基本不发（屏幕还没出来） |

三种「发了但看不到」：① ALV `display( )` 之后发的状态栏被覆盖；② 连发两条只剩最后一条；③ 在 PBO 发 `E`。

## 五、写法要点

- 静态 `MESSAGE e001(00) WITH lv_order_id.` 括号里的消息类是**写死的**（类别也写死）。
- 动态式 `MESSAGE ID … TYPE … NUMBER …`：`mid` **必须大写** —— 实测小写 ID 不报错也不中断，`INTO` 直接把 `E:mid:nnn` 原样当成文本返回（看到 `E:xxx:001` 这种输出就是 ID 写错或该消息不存在）；`NUMBER` 给数值型变量可以直接用。
- **`MESSAGE '字面量' TYPE 'E' INTO lv` 不成立**：`TYPE` 后只允许 `.` / `RAISING` / `DISPLAY LIKE`；要拿文本必须用带消息类 / 号的形式。
- `WITH` **最多 4 个**实参（`sy-msgv1~4`）。
- `MESSAGE … INTO` **不中断**（`E` / `A` 也不中断；实测 `e001(…) INTO` 后继续执行、文本已填入）；与 `RAISING` 同写时 `RAISING` 被忽略。
- `DISPLAY LIKE` 只改外观：`S` 永远只进状态栏；只有 `E` / `W` 配 `A` / `I` 才弹框。
- `RAISING` 与 `EXCEPTIONS` **互斥**；`EXCEPTIONS` 里的名字写错**不报错**（实测：写一个不存在的异常名照样激活、照样跑，只是 `sy-subrc` 永远拿不到那个值）。
- 长度：消息 ≤ 269 字符；`WITH` 每个实参 ≤ 50 字符。
- `MESSAGE oref`：对象要实现 `IF_T100_MESSAGE`，且不能配 `WITH` / `INTO`。
- **`MESSAGE` 不设 `sy-subrc`**（别在它后面判；实测调用前置 8，调用后仍是 8）。
- 标准消息先查配置：报「期间未定义」⇒ 查会计年度变式，不是参数写错。

## 六、文本在哪维护

- 消息文本在 `T100`（`ARBGB` 消息类 · `MSGNR` 三位号 · `SPRSL` 语言）；代码里只出现「类型 + 号 + (类)」。
- 验证写法：`SELECT MSGNR, TEXT FROM T100 WHERE SPRSL = '1' AND ARBGB = '<类>'`。

### 回传系统给的消息（答复里怎么引）

- 格式统一 `MSGID+MSGNO：文本`，例：`PAK042：包 ZMM_FOO 已存在`。号是检索键（SE91 反查），文本是可读版，两者都要。
- **不拿严重级别当键**：`ERROR：包已存在 (PAK042)` 既不能反查、又丢了号。SAP 常把号拼在句尾括号里（`(PAK042)`），要拆出来放到键的位置。
- 长文本不整段贴：它是解释，不是标识；读者要细节用号去 SE91，或 `adt_ddic` 的 `message_class_longtext_get` 取原文。

## 七、应用日志（BAL）：可查的历史记录

**三个事务码**：`SLG0` 建 / 维护日志对象与子对象 · `SLG1` 显示 · `SLG3` 删除。

**写日志三件套（顺序固定）**：

```abap
DATA: ls_log    TYPE bal_s_log,
      ls_msg    TYPE bal_s_msg,
      lv_handle TYPE balloghndl,
      lt_handle TYPE bal_t_logh.

ls_log-object    = 'ZMM_LOG'.        " SLG0 里建好的对象
ls_log-subobject = 'UPLOAD'.         " SLG0 里建好的子对象
ls_log-extnumber = '<自己给的检索键>'.
CALL FUNCTION 'BAL_LOG_CREATE' EXPORTING i_s_log = ls_log IMPORTING e_log_handle = lv_handle.

ls_msg-msgty = 'E'.  ls_msg-msgid = 'ZMM'.  ls_msg-msgno = '001'.  ls_msg-msgv1 = lv_matnr.
CALL FUNCTION 'BAL_LOG_MSG_ADD' EXPORTING i_log_handle = lv_handle  i_s_msg = ls_msg.

APPEND lv_handle TO lt_handle.
CALL FUNCTION 'BAL_DB_SAVE' EXPORTING i_save_all = 'X'  i_t_log_handle = lt_handle.
```

- ⚠️ **只 `ADD` 不 `SAVE` ⇒ 消息只在内存，`SLG1` 查不到**；要当场给用户看内存日志用 `BAL_DSP_LOG_DISPLAY`。
- 句柄是**多条日志**的集合入口：`CREATE` 几次、句柄都 `APPEND` 到同一张 `bal_t_logh` 再一起 `SAVE`。
- ⚠️ **对象 / 子对象必须先在 `SLG0` 建好**，且**要跟着传输走** —— 目标系统没有对象 = 日志静默写不进去。

**三种留痕怎么选**：给用户一条提示 → `MESSAGE`；要可查的历史记录 → 应用日志；要按业务字段检索或参与后续逻辑 → 自己建 Z 表。
