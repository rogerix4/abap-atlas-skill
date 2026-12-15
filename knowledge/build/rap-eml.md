# RAP · ABAP 侧：EML 与 handler 契约

> 一句话：**EML 操作的是 BO 实例，落库在 `COMMIT ENTITIES`；`REPORTED` 不填就吞错 —— 提交后必须读回。**
> 视图 / 注解 / BDEF 与建序 → `rap.md`；工具怎么调 → 工具自己的说明（参数与返回都不归本包）。

> **兜底**：编译（EML 只接受 RAP BO 类型、handler 签名要与 `FOR … ON` 对得上）· 激活报错；⚠️ **其余语义错了不报错** ⇒ 自检门：`COMMIT ENTITIES` 后**读回**一次，并看 EML 返回的 `%tky` / `%msg`。

## 一、EML 读写的是 BO 实例，不是数据库表

- EML（Entity Manipulation Language）操作 **BO 实例**（`READ ENTITY` / `MODIFY ENTITY` / `COMMIT ENTITIES` …）⇒ **别拿 SQL 的心智模型去套**：落库发生在 `COMMIT ENTITIES`，不在 `MODIFY`。
- **短式**只对一个**节点**；**长式**（`… ENTITIES OF <bdef>`）一次做**多个实体上的多个操作**；**动态式**一次跨多个 BO —— ⚠️ **动态式没有短式**。

## 二、`READ` 三条硬要求

1. ⚠️ **`RESULT` 是唯一强制的附加项** —— 结果内表必须按**对应操作的 BDEF 派生类型**定型（`TYPE TABLE FOR …`）。
2. ⚠️ **`%control` 结构必须在 `fields_tab` 里显式填充**（不填 = 字段规格不成立）。
3. ⚠️ **实体名全名 / 别名**：长式 `READ ENTITIES OF <bdef>` 的**根实体必须写全名**；其后列出的实体**若 BDEF 给了别名就要写别名**。

## 三、`MODIFY` 四条硬要求

1. ⚠️ **所有修改操作都必须在 BDEF 里声明** —— managed 与 **unmanaged 一视同仁**。
2. **字段规格的适用范围**：`FIELDS ( … ) WITH` / `SET FIELDS WITH` **只适用于 `CREATE` / `CREATE BY` / `UPDATE`**；⚠️ **`DELETE` 与 `EXECUTE` 只能用 `FROM` 变体**。
3. ⚠️ **别名**：短式 `MODIFY ENTITY` 在实现类内可以是 BO 的任意节点；实现类外用另有约束；BDEF 给了别名就必须写别名。
4. ⚠️ **provider 不得在 saver 方法里用 `MODIFY`**（`check_before_save` · `adjust_numbers` · `save` · `save_modified` 与 cleanup 类方法）。

## 四、事务边界：`COMMIT` / `ROLLBACK` / `CONVERT KEY`

- **`COMMIT ENTITIES`** 触发**保存序列**并结束 RAP 事务 —— ⭐ 事务缓冲里累积的改动这一刻才落库。
- ⚠️ **late numbering** 的实体：提交前只有**初步标识**（`%pid` / 临时键），**提交时才换成真键**。
- **`ROLLBACK ENTITIES`**：回滚整个 RAP 事务；⚠️ **不提供输出参数**；⚠️ **不能在 RAP BO 实现里调用**（原生场景由 RAP 自己回滚）。
- **`CONVERT KEY OF …`**（初步键 → 持久化键）：⚠️ **在 RAP 行为实现之外**，它只能写在 **`COMMIT ENTITIES BEGIN … COMMIT ENTITIES END` 之间**；⚠️ **在行为实现内（saver 方法）不写**这对语句。

## 五、`IN LOCAL MODE` / `PRIVILEGED` / 授权

- **`IN LOCAL MODE`** = **排除特性控制与权限检查**；⚠️ **只能在 RAP BO runtime 实现内**用，且**只对它自己那个 BO 有效**。
- **`PRIVILEGED`** = **绕过授权检查**；⚠️ 前提是该实体在 BDEF 里用 **`with privileged mode`** 定义过。
- ⚠️ **`AUTHORITY-CHECK DISABLE BEGIN … END`** 只有在该授权上下文所在的 BDEF 处于调用栈上时才允许用。
- 🚨 **`GET PERMISSIONS` / `GET FEATURES` 的情报检索框架不代劳** —— 除静态特性控制外必须**在 provider 里自己实现**；⚠️ **内部元素**（内部关联 / 内部动作）**取不到权限**。

## 六、handler 类：方法清单与两条硬要求

> handler 方法定义并实现在 **ABAP behavior pool 的 handler 类**里；saver 方法在 **CCIMP include 的 saver 类**里。

| 方法（预定义名，框架按时机调） | 干什么 |
|---|---|
| `read` | 处理**读**请求 |
| `modify` | 处理**修改**请求与**操作增强**；草稿场景另有 `additionalsave` |
| `lock` | 按 BDEF 声明的锁属性加锁（框架**自动调用**） |
| `auth` / `global_auth` | **实例级** / **全局**授权检查 |
| `features` / `global_features` | **实例级** / **全局**特性控制 |

1. ⚠️ **每个 handler 类至少要实现 `modify` / `read` / `lock` 三者之一**（其余可以只放 helper 方法）。
2. ⚠️ 方法名（除预定义名外）虽可自由取，但 ⚠️ **`additionalsave` 是预定义名**，且**不能用 EML 直接调用**。

## 七、响应三件套与结果定型

- EML 的响应操作数是 `[ FAILED failed_resp ] [ MAPPED mapped_resp ] [ REPORTED reported_resp ]` ⇒ 「哪些失败 / 键怎么映射 / 报了什么」就靠这三个。
- ⚠️ 三个响应的可写性与含义**取决于用的是哪种形式的 EML 语句**（官方口径 *context-dependent*）⇒ **逐语句确认**，别跨语句套。
- ⚠️ **除 `MODIFY` 的少数例外外，所有操作都必须使用 `RESULT`**（按对应 BDEF 派生类型定型）。
- ⚠️ handler 方法的形参**可以按引用传递**，**例外是两个预定义形参 `failed` 与 `reported`**。

## 八、本册不写的（官方页级语义，现查）

EML 各语句的逐项附加语法、`SET ENTITIES … BLOCKED/UNBLOCKED` 的计数器语义、动态式的 `op_tab` 类型清单（`ABP_BEHV_CHANGES_TAB` / `ABP_BEHV_RETRIEVALS_TAB` 之类）、`GET PERMISSIONS … ONLY` 的维度组合 —— 都是官方**参考**，按需现查。
