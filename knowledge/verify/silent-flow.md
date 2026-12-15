# 静默错：流程 · 异常 · 字段符号 · 定位

> 一句话：**没报错但流程走歪 / 取错行，只在这三处找：RETURN 与异常声明、`ASSIGN` 的失败语义、`READ TABLE` 的附加项。**
> 数据 / 类型 / 字符串 / SQL → `silent-value.md`；内表类型与循环 → `silent-itab.md`。

## 一、流程跳转

| 现象 | 真因 | 处置 |
|---|---|---|
| 以为 `RETURN` 只跳了循环 | `RETURN` **退出整个程序块**（FORM / METHOD / 事件块） | 跳本次迭代用 `CONTINUE`、跳整个循环用 `EXIT` |
| `STOP` / `CHECK` 作用域搞混 | `STOP` 退出所在事件块；`CHECK` **在循环内失败 = 跳过本次迭代**（等于 `CONTINUE`），**在循环外失败才退出整个程序块** | 新代码两个都不用；要跳本次用 `CONTINUE`，别靠 `CHECK` |
| FORM 里运行时错误把程序打挂 | 签名没写 `RAISING`；⚠️ `CX_STATIC_CHECK` 漏写**只给编译警告** | 会抛异常的 FORM / METHOD 必须 `RAISING`；FM 不能自动外抛 ⇒ 内部 `TRY / CATCH` 再 `RAISING` |
| `RAISE EXCEPTION` 与 `CATCH SYSTEM-EXCEPTIONS` 同时用报错 | 类异常与 SYSTEM-EXCEPTIONS **同一程序不能共存** | 全部改用类异常 |
| 异常跨不过 `SUBMIT … AND RETURN` / `CALL TRANSACTION` | 异常对象绑定在**程序内部会话**上 | 跨程序回传用返回值 / `EXPORT TO MEMORY` |
| `CLEANUP` 当 `finally` 用 | 它**只在异常无法在本层捕获、向上递交前**执行 | 正常路径的清理写在 `TRY` 之后 |
| 父类方法里调不到子类重写 | ABAP 方法绑定**静态解析**（只有 `ABSTRACT` 能回调子类） | 模板方法：可变部分声明成 `ABSTRACT` |
| 子类构造函数 / 同名字段编译报错 | 重定义构造函数必须 `super->constructor`；继承属性共用一个命名空间 | 补上 / 改名 |
| 想做方法重载 | ABAP **不支持重载** | 不同方法名，或 `OPTIONAL` / `PREFERRED PARAMETER` |
| `?=` 运行抛 `CX_SY_MOVE_CAST_ERROR` | `?=` 不做静态类型检查，且父类引用必须真的指向子类实例 | 加 `IS INSTANCE OF` 守卫，或用 `CAST #( )` |
| 事件处理器注册不上 | 处理器的静态与否取决于**所处理的事件是否静态** | 静态事件 → 静态方法 + 静态注册 |
| `sender` 取不到 | 只有**实例事件**隐含 `sender`，且不能在 `EXPORTING` 里显式写 | 静态事件没有 `sender` |
| 用 `EXPORTING` 接 `RETURNING` 的值 | 必须用 `RECEIVING` | 写 `DATA(x) = o->m( )` |
| 引用型 `IMPORTING` 被改了会影响调用方 | 默认传参是 `REFERENCE`（别名）；引用型 `IMPORTING` 一被赋值就编译错 | 要「传进去不改」用 `VALUE(p)`；`USING` 与 `CHANGING` 在引用传递下等价 |
| `CHANGING VALUE( )` 没回传 | 只在正常结束（`ENDFORM` / `RETURN` / `CHECK` / `EXIT`）时拷回；异常 / 消息中断保持原值 | 要随时可见就别用 `VALUE( )` |
| 把 FORM 内局部变量的引用传出去 | 不安全发布，运行时抛异常 | 只传全局 / 调用方拥有的对象 |

## 二、字段符号与 `ASSIGN`

| 现象 | 真因 | 处置 |
|---|---|---|
| 动态 `ASSIGN (name) TO <fs>` 失败却取到「旧值」 | 失败时 `<fs>` **保留上一次的指向**，`sy-subrc = 4 或 8` 但不报错 | 加 `ELSE UNASSIGN`（之后 `IS ASSIGNED` 与 `sy-subrc` 都可用）；不加时**只看 `IS ASSIGNED` 不够** |
| `sy-subrc` 在各变体上规则不一样 | **静态**赋值失败 ⇒ 不设 `sy-subrc`、`<fs>` 变未分配且隐含 `ELSE UNASSIGN`（不能再显式写）；**动态**赋值 / 表表达式 ⇒ `4 或 8`；`NEW` / `CASE` ⇒ 要么成功要么抛异常；某些非法动态规格直接抛异常 | 先分清静态 / 动态 / `NEW`·`CASE`，再决定查 `sy-subrc` 还是 `IS ASSIGNED` |
| `ASSIGN COMPONENT 0 OF STRUCTURE …` 取错 | `0` 不是「无名字段」，而是**整个结构**被赋给字段符号 | 按位置取用 `1..n`；按名比按位慢得多；遍历用 `ASSIGN COMPONENTS OF` |
| `ASSIGN … CASTING` 编译过但运行抛异常 | 对齐要求：转 `c/n/d/t` 需被 2 整除、`i` 被 4、`int8`/`f`/`decfloat16`/`utclong` 被 8、`decfloat34` 被 16；深类型要求深层分量在同一位置同类型出现；**哪个语句炸不普遍确定** | 别以为「编译过就没事」；要稳就先用定长 `c`/`x` 中转 |
| 组循环里改内表 → 运行期错 | 组循环里**默认不允许**改内表，只有 `WITHOUT MEMBERS` 才允许，但它同时取消组成员访问 | 只按组算值：`WITHOUT MEMBERS` + 组键 `INTO DATA(key)`；要按组读行就另建结果表 |
| 组顺序与预期不符 | 不写 `ASCENDING`/`DESCENDING` 时，组顺序 = 组键**第一次被构造出来的顺序** | 要按键有序就显式写排序附加项 |
| 组循环里 `sy-tabix` 与行号对不上 | 代表绑定时 = 该组代表行在未分组循环里的值；组键绑定时 = **组序号** | 别拿它当成员行号 |
| `LOOP` 里 `DELETE` 当前行后继续用字段符号 / 引用 | 用 `ASSIGNING` / `REFERENCE INTO` 拿到的字段符号会变未分配、引用变未绑定 | `DELETE` 之后不要再使用；需要数据先拷出来 |

## 三、`READ TABLE` / `SORT` / `DELETE`

| 现象 | 真因 | 处置 |
|---|---|---|
| `READ TABLE … TRANSPORTING f1` 后工作区其它字段还是旧值 | `TRANSPORTING` **只赋列出的分量** | 要整行写 `TRANSPORTING ALL FIELDS`；只搬部分字段时先 `CLEAR wa`，或改 `INTO DATA(ls)` / 字段符号 |
| `READ TABLE` 未命中后工作区还带着上一行的值 | 未命中时**不修改**工作区，保留上一次的内容；紧接着用它判条件 / 赋字段就会串行 | 在 `READ` 前 `CLEAR wa`，或立刻判 `sy-subrc`，`ELSE` 里清空并跳过 |
| `COMPARING` 与 `sy-subrc` 语义错位 | `COMPARING` **必须写在 `TRANSPORTING` 之前**；找到的那行仍会赋给工作区，与比较结果无关（`sy-subrc = 2` ≠ 没读到） | 模板固定成 `READ TABLE … INTO wa COMPARING … TRANSPORTING …` |
| `READ TABLE … INDEX` 越界以为会抛 | `idx ≤ 0` 或超行数 ⇒ 不读任何行、`sy-subrc = 4` | 判 `sy-subrc`；要「抛」用表表达式或自己 `ASSERT` |
| `READ TABLE … WHERE` 的 `sy-subrc` 永远不是 2 / 8，`sy-tabix` 是残值 | 用 `WHERE` 时 `sy-subrc` 只有 `0` 与 `4`；`sy-tabix` 只在找到时确定 | 只判 `0` / `4`；要在找不到时拿插入位置，必须让搜索走二分 |
| 以为 `READ … WHERE` 比 `LOOP … WHERE` + `EXIT` 快 | 官方：**没有性能收益**，只是语法更好用 | 只看可读性 |
| 空表 + 动态 `WHERE` 写错却没报错 | 动态 `WHERE` 在**空表**上出于优化根本不会被求值 | 动态条件必须在非空表上验证过再上线 |
| 同键行的先后顺序每次都变 | `SORT` **默认不稳定** | 加 `STABLE`，或在行里放序号并进排序键 |
| 不写 `BY` 时按什么排 / 对排序表 `SORT` | 不写 `BY` ⇒ 按主表键；**标准表 `WITH EMPTY KEY` ⇒ 根本不排序**；排序表不能用 `SORT` | 显式 `BY` 字段；排序表要换顺序先拷进标准表 |
| 中 / 西欧文本排序与肉眼不一样 | 写 `AS TEXT` 按当前文本环境 locale 排；不写按代码页编码排 | 要按语言习惯排就 `AS TEXT` 并确认 `SET LOCALE` |
| `DELETE ADJACENT DUPLICATES` 删不干净 | ① 只比**相邻**行、每组留第一行 ⇒ 必须先按所比字段 `SORT`；② **行类型是基本类型**（`TABLE OF i` / `TABLE OF string`）**时一行都不删** —— 写 `COMPARING table_line` 也一样，编译器只给一条「empty primary key」警告 | 先 `SORT`；行类型用结构（有字段名）再 `COMPARING <字段>`；已经是基本类型的先包成结构，或改用 `LOOP … DELETE` 手工去重 |
| `DELETE itab INDEX: 2, 3, 4.` 删错行 | 是**位移删除**：删完 2 后原来的 3 变 2 | 倒序删（`4, 3, 2`）或 `DELETE … FROM n1 TO n2` |
| `DELETE TABLE itab FROM wa` 只删了一条 | 多行匹配时**只删第一条** | 用 `DELETE itab WHERE …` |

## 四、增强与权限

| 现象 | 真因 | 处置 |
|---|---|---|
| BAdI 调用「看着对、跑起来没执行」 | **Multiple use + 引用为空 ⇒ 语句无任何效果也不抛异常** | 先确认过滤值 / 实现匹配、BAdI 与实现类都已激活 |
| `GET BADI` 抛 `CX_BADI_INITIAL_REFERENCE` | **Single use + 引用为空** | Single use 一定配 Fallback Class |
| Multiple use 的实现方法写 `RETURNING` | 多个实现无法共同贡献一个输出 | 只能 `IMPORTING` / `CHANGING` |
| 增强里发 `COMMIT WORK` → 标准流程乱 | **破坏标准 LUW** | 增强里不提交、不写标准表 |
| `AUTHORITY-CHECK` 比预期宽松 | `ID <字段> DUMMY` 只检查有无该字段授权、不校验值 | 要校验值必须写 `ID <字段> FIELD <值>` |
| 把 `sy-subrc = 0` 当「授权通过」 | ⭐ **「根本没做检查」也是 0**：检查标志被设为 no check 时不做检查并置 0；**更新任务里总是 0** | 只认「用户主记录里有该授权且值集包含所查值」；结果**极易被后续语句覆盖 ⇒ 紧跟判断** |
| `MESSAGE sXXX … DISPLAY LIKE 'E'` 当成「报错」 | 那是 S 类消息显示成 E 的样子，既不终止也不回滚 | 真报错用 `MESSAGE eXXX` |

## 五、异常与消息（「以为处理了」）

1. **`EXCEPTIONS` 没给返回值 ⇒ `RAISING` 被忽略**：调用方给该异常分配了返回值时语句才等同 `RAISE`；没分配 ⇒ 附加项被忽略，消息按自己的消息类型处理。
2. **不能在「被 `CATCH` 块调用的过程」里退出事务**：`LEAVE TO TRANSACTION` 可以直接写在 `CATCH` 块里；写在被它调用的过程里 ⇒ 上下文在**未执行 `CLEANUP`** 时被删除 ⇒ `EXCP_HANDLER_FAILED_TO_UNWIND`。同一条也适用于那种过程里的每条 `MESSAGE`。
3. **`CLEANUP` 不在正常路径执行**：别把「一定要做的收尾」只写在那里。
4. **按消息方式处理时异常类别被忽略**：三类异常无差别，也不做过程间传播 ⇒ 想让它必须被处理，就别走消息路径。

## 六、程序生命周期

1. **`LOAD-OF-PROGRAM` 里不发消息**：消息行为取决于程序被谁载入；⚠️ `E` 类消息一定会导致 `SYSTEM_LOAD_OF_PROGRAM_FAILED`。初始化只做赋值 / 读配置，要报错留到选择屏幕事件。
2. **中途离开会丢已登记的 LUW 过程**：`LEAVE PROGRAM` / `LEAVE TO TRANSACTION` 时还有 `IN UPDATE TASK` 登记 ⇒ LUW 被终止，**过程既不执行也不回滚**，且仍留在数据库里再也无法执行。⇒ 离开前显式 `COMMIT WORK` 或 `ROLLBACK WORK`。
3. **`LEAVE TO TRANSACTION` 自动查权限，`CALL TRANSACTION` 不查**：它查 `S_TCODE` 与事务码定义里的权限对象（没写值的字段不检查）；缺权限发 **A 类（终止）消息**。
