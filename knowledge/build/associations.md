# CDS 关联与 ABAP 侧读法

> 一句话：**关联是 join-on-demand（懒求值），不是 `JOIN`；基数写错会重复行或掉性能。**
> 视图本身 → `cds-modeling.md`；授权 → `access-control.md`。

## 一、写法与命名

```sql
define view Z_EXAMPLE as select from source_table as s
  association [基数] to target_entity as _别名
    on 条件
{
  key s.key_field,
      s.field1,
      _别名                 " 暴露关联
}
```

**关联别名一律加下划线前缀**（`_Customer` · `_Items` · `_Currency`），与普通字段区分。

## 二、基数（写错会重复行 / 掉性能）

| 写法 | 含义 | 实际连接 |
|---|---|---|
| `[0..1]` | 零或一 | LEFT OUTER MANY TO ONE |
| `[1]` | 恰好一个（是 `[1..1]` 的短写，**不是** `[0..1]` 的短写） | LEFT OUTER MANY TO ONE |
| `[1..1]` | 恰好一个 | LEFT OUTER MANY TO ONE |
| `[0..*]` | 零或多个 | LEFT OUTER MANY TO MANY |
| `[*]` | 零或多个（简写） | LEFT OUTER MANY TO MANY |
| `[1..*]` | 一个或多个 | LEFT OUTER MANY TO MANY |
| 不写 | 隐式默认 `[0..1]` | LEFT OUTER MANY TO ONE |

- **`TO ONE` 会被 HANA 优化**：目标字段没被选时可以剪掉连接。
- ⇒ 实际是单条记录就用 `[0..1]`，别用 `[0..*]`。
- ⚠️ 基数写错会招来：ADT 语法警告 · 意料之外的重复行 · 性能问题。
- ⚠️ **另一类重复行不报警**：真 `JOIN` 打到非唯一键 ⇒ 行数静默放大、一句警告都没有 → `knowledge/verify/silent-value.md` §四 第 11 条（含行数对账做法）。

## 三、默认关联（自引用）

```sql
define view Z_HIERARCHY as select from org_unit as o
  association [0..1] to Z_HIERARCHY as _Parent
    on $projection.parent_id = _Parent.org_unit_id
{
  key org_unit_id,
      parent_id,
      name,
      _Parent
}
```

## 四、传播

**下层视图里定义的关联会自动传播到消费视图** ⇒ 底层建一次，上层直接用。

## 五、常用模式：主数据文本

```sql
association [0..1] to makt as _Text
  on $projection.matnr = _Text.matnr
 and _Text.spras = $session.system_language
{
  key matnr,
      _Text.maktx as MaterialDescription
}
```

**语言条件写进 `on`**，文本字段用别名暴露。

## 六、ABAP 侧三种读法

```abap
" ① 直接取
SELECT key_field, field1, field2 FROM zcds_view INTO TABLE @DATA(result).

" ② 走关联路径（关联别名以 \ 开头）
SELECT key_field, \_Items-quantity FROM zcds_header INTO TABLE @DATA(with_items).

" ③ 带参数（参数写在视图名后的括号里）
SELECT key_field, field1 FROM zcds_params( p_date = @lv_date )
  INTO TABLE @DATA(parameterized).
```

- ⚠️ CDS 视图的 `ACCESS CONTROL` 对**客户端无关访问**不生效 ⇒ 这种实体建议 `#NOT_ALLOWED`；`USING` 也只有在该实体的访问控制关掉时才能用。
- 调用侧确实要绕过：`FROM` 子句加 `WITH PRIVILEGED ACCESS`；**更新会话里必须关掉**授权检查。
