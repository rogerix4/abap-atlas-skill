---
name: rap-service
description: RAP 的第三层 —— 建服务定义（SRVD）与服务绑定（SRVB），并把服务发布出去。用户说「做个 OData 服务给前端用」「把这张视图暴露出去」「建个 service binding」「服务起不来 / 前端 404」时用。只读与带行为都能走这张。建根视图与投影用 rap-cds-layer；加校验与动作用 rap-behavior。
block: rap
---

# RAP · 服务层：SRVD → SRVB → 发布

## 1. 触发

- 已有可激活的实体（根视图或投影），要暴露成 OData V4 / V2。
- 不适用：还没有实体 → 先 `rap-cds-layer`。

## 2. 开工前三个事实

> 变更/交付类任务：这三行先写出来（事实 / 来源 / 缺了会怎样），写不出就停下来问。只读/设计类任务：先自行核对这三项，缺关键项再问，不要为格式而输出（→ `knowledge/route/modes.md`）。

| 事实 | 从哪来 | 缺了会怎样 |
|---|---|---|
| **暴露哪个实体** | 用户 / 上一层产物；**必须已激活** | `expose` 不存在就激活失败 |
| **协议与版本** | OData V4（默认）/ V2；服务版本 | 绑定类型与前端不匹配 ⇒ 404 |
| **包与请求号** | 用户点名 | 绑定建到错包，Fiori 侧接不上 |

## 3. 步骤（变更/交付按序，不跳步）

> 平台前提：先按 `knowledge/intake/platform-gate.md` 确认语言版本与 RAP 服务能力；绑定类型与系统能力以现查为准。

1. **定名**：服务定义 `ZUI_<描述>`；服务绑定 `ZUI_<描述>_O4` / `_O2`（`naming.patterns.SRVD` / `SRVB`）；用户确认。
2. **建服务定义**：先按名查重（有没有同名 SRVD / SRVB，命中就停），再把源码一起交出去：
   ```text
   define service ZUI_<描述> { expose ZR_<描述> as <别名>; }
   ```
3. **建服务绑定**：指向刚才的服务定义，绑定类型 `ODataV4` / `ODataV2`，版本按需。
4. **检查 → 激活**：先检查再激活（先 SRVD，再 SRVB）。
5. **回读三元**：版本 `active` · 绑定类型 · 所引服务定义名一致。
6. **发布**：**发布是独立一步，未发布就不许说「服务可用」。**
   - ⚠️ 定制客户机上 V4 会被策略拒（`… in Customizing Client not allowed`）⇒ 要在这类客户机上能被调，就建 **V2** 绑定（`_O2`）；换不了就明写「未发布」。
7. **给对接信息**：服务名、版本、协议、绑定名、是否已发布。
   - （有 abap-atlas 时：`adt_search` · `adt_object_create` · `adt_object_check` · `adt_object_activate` · `adt_object_meta` · `adt_release_service`）

## 4. 产物

- SRVD 源码 + SRVB 元数据三元。
- 发布状态（`published` 真值）。
- 给前端 / 调用方的对接信息。

## 5. 完成判据

- SRVD、SRVB 都激活；回读三元一致。
- `expose` 的实体**已激活且存在**。
- 发布状态如实写（未发布就写未发布，并说明要谁发布）。
- 不把 `published` 当成「激活」的同义词。

## 6. 失败 → 真因 → 处置

| 现象 | 真因 | 处置 |
|---|---|---|
| `Entity '<X>' does not exist` | 被 `expose` 的实体没建 / 没激活 | 先建并激活实体 |
| 发布回包 200 但没生效 | 发布是 envelope，不是 HTTP 状态 | 读回包里的状态文案，再查绑定状态 |
| 前端 404 | 绑定未激活 / 发布未完成 / 协议不匹配 | 核三元 + 发布状态 + 协议 |
| 删了但对象还在 | 删除顺序错（先删了父），或上层引用缓存未刷 | 子先父后：绑定 → 服务定义 → 视图；顺序对了仍报 `Used by N`，先重读 where-used，为 0 就重试一次 |
| 删掉已发布的 V2 绑定后 `TADIR` 仍留 `IWSG` / `IWOM` | 反发布只把这两行**标删**（`TADIR-DELFLAG = 'X'`）；`DELETE_GW_SERVICE` 只下线服务，不清目录行 | 核对工具答复：`pruned.purged` 就是它真删掉的行数，`leftovers` 为空即干净。非空就照抄进交付答复（含 `message`），不要写「已清理」 |
| 建 SRVD 报需要 7.54 / 不支持 | 目标 release 低于 RAP 门槛 | 不伪造；改交经典 CDS + OData，或明写「RAP 未交付」 |

## 7. 只读这几册

**必读**：`knowledge/build/rap.md` · `knowledge/intake/platform-gate.md`（RAP 服务能力）· `knowledge/verify/atlas-evidence.md`（发布不许当证据）· `knowledge/deliver/deliver.md`。
