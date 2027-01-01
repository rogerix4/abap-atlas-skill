# Changelog

Notable changes to this package, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.7] - 2027-01-01

### Changed

- `knowledge/deliver/deliver.md` now describes the measured `TADIR` lifecycle for transportable packages: deleting an object keeps its `TADIR` row until the request is released (8.16 leaves `DELFLAG='X'`; some 7.50 delete paths such as ADT object delete and package delete leave it blank), and both flagged and blank rows still keep the package non-empty. `allowTadirDelete` lets sweep/purge attempt the row but `TR 024` still refuses it; only the request release removes it.
- Test runner speed-up: `tools/cli.test.mjs` runs its isolated cases as bounded parallel child processes and `tools/test.mjs` runs the independent checks concurrently, reducing `npm test` from ~122s to ~38s with the same 43 checks and assertions.

## [1.0.6] - 2026-12-30

### Changed

- **Breaking: single, IDE-agnostic install root.** `install` now writes only `<target>/.agents/skills/abap-atlas/`
  (or `~/.agents/skills/abap-atlas/` with `--user`). The `--for` / `--client` options, the `entry/` global
  instruction blocks, the Copilot / VS Code `agents/abap-atlas.agent.md` installer and the shim / multi-root
  behavior are removed. Legacy installs migrate by manifest hash; locally modified files are kept and reported.
- **Breaking: task cards renamed** from `cards/<name>/SKILL.md` to `cards/<name>/card.md`, so skill scanners
  (including Orca) no longer list all 21 cards as standalone skills; internal references and generators updated.
- `SKILL.md` slimmed to 37 lines with a symptom-index route; duplicate mode instructions across the 21 cards
  collapsed to the single source in `knowledge/route/modes.md`, and repeated transport / RAP guidance deduplicated
  while keeping every card independently executable.
- `knowledge/gotchas/index.md` expanded from 25 to 38 entries covering card failure modes; markdown tables,
  bullet lines and multi-statement code lines fixed; `templates/abap/report.prog.abap` aligned with the current
  ALV/subroutine/type guidance.
- `tools/check.mjs` now validates `file §N` section references (check 24) and rejects leaked tool response field
  names; `contracts/20-writing.md` documents the exception for measured/pinned criteria keys; eval case 25 renamed
  to `multi-change-activation` and aligned with the step-by-step activation rules.
- `install`, `doctor` and `list` support `--json`; orphan Orca-only options are rejected instead of silently
  ignored; `package.json` keywords and `.github/workflows/contract.yml` chmod target corrected.
- Docs (`README.md`, `docs/USAGE.md`, `docs/DESIGN.md`, `CONTRIBUTING.md`, `contracts/20-writing.md`) rewritten
  for the two supported modes; repository `AGENTS.md` added and `.github/copilot-instructions.md` removed.

### Added

- **Orca ADE mode (one main bot + four sub-bots):** `abap-atlas-skill install --orca [--bot <name>] [--apply]`
  manages the main bot `abap-atlas` plus sub-bots `abap-atlas-abap`, `abap-atlas-cds`, `abap-atlas-rap` and
  `abap-atlas-verify`. Each bot gets the skill package in `<botHome>/skills/abap-atlas/`, its role `SOUL.md`
  template and `MEMORY.md` seed (user-edited files preserved; `--force-soul` overwrites an offer-generated SOUL
  with a backup), and the `abap-atlas` MCP server registered with `orca bot tools add` (idempotent; recorded in
  each bot's manifest). `--skills-only` installs just the payload (for external role bots that keep their own
  SOUL/MEMORY), `--bot <name>` targets one bot, and missing sub-bots are reported with creation guidance
  (`orca bot create --offer ...`) while installed bots still proceed. Creating bots once remains an owner action
  in Orca; `install --orca` supports `--sap-config`, `--mcp-command` and `--require-sap-config` (the config file
  is checked for existence only; credentials are never read or printed), and is paired with `doctor --orca` and
  `uninstall --orca`. Documentation and bot role templates describe the current Orca sidebar organization:
  the five bots live in the `abap-atlas` Bots folder and the top-level `abap-atlas` team group chat is the
  shared room managed by the owner in Orca UI; installers never create or modify folders or group chats.

## [Unreleased]

### Changed

- **默认安装根改为 `.agents`**：`install` / `install --user` 不再默认写 `.github/skills/` 与 `~/.copilot/skills/`，
  改为 `.agents/skills/abap-atlas/` 与 `~/.agents/skills/abap-atlas/`（Windows 即 `%USERPROFILE%\.agents\skills\abap-atlas\`），
  所有读 `.agents` 约定的客户端都能看到同一份包体；`--for copilot` / `claude` 写法不变（第一个根放全量包体、其余放指针）。
- **agent 改为显式选择**：默认不再写 VS Code 的 agent 文件；要它加 `--for copilot`（`--for copilot,agents` 时包体仍在
  `.agents`，`.github` 下只有指针与 agent）。`doctor --user` 的 agent 一项在未装时只作提醒，不再算失败。

## [1.0.5] - 2026-12-22

### Changed

- **激活那两处按 8.16 实测改写**：`cards/abap-object-edit/SKILL.md` §3 与 §6 —— 锁一定在激活之前释放
  （带锁激活在 8.16 被拒 403「当前编辑」）；激活服务空转（回包 200 但激活没执行）时工具自己会再走一条
  恢复路线，回包说已恢复就直接继续，只有没恢复才需要停下按 §6 处置（比对两版、看工作台激活的答复后请用户
  在新开的 SE38 编辑器里激活）。`knowledge/gotchas/index.md` 与 `knowledge/verify/atlas-evidence.md` 同步。
  顺带修掉这两行里被上一次编辑吃掉的字符（`version` 的 v、`active` 的 a）。
- **知识册（修改）**：`knowledge/deliver/deliver.md` —— 清理一节补上 bridge 路线与删除开关：
  `$TMP` 目录行由 ADT 与 bridge 创建都会留下（7.50 的字典路线同样补出该行），随对象一起删；记录变更的包
  只打 `DELFLAG = 'X'`；删包 `allowDeletePackage`、删请求 `allowDeleteTransport`、清可传输对象的目录行
  `allowTadirDelete` 默认关闭；会删行的 `adt_tadir_sweep` 还要 `confirm` 重复 `namePattern`，对象还在的行
  不会被删。
- **改存量节奏（修改）**：`cards/abap-object-edit/SKILL.md` §3 由「批量写 → 单次激活」改为
  「改一处 → 激活 → 再改下一处」：每处 patch/write 后立即激活，`activationExecuted="true"` 才继续；
  `activationExecuted="false"`（即使回包 200）说明激活没执行，停下处理。
- `cards/abap-object-edit/SKILL.md` §6、`knowledge/gotchas/index.md`、`knowledge/verify/atlas-evidence.md`
  补「激活回包 200 但 activationExecuted=false / active 仍是旧内容」的判据与处置：停下、比对 active/inactive、
  让用户用新打开的 SE38 编辑器激活（旧编辑器激活会把旧版写回覆盖新改动）；只写规范用法，不写服务端内部机制。
- `knowledge/route/modes.md` §三.3 同步改为「改一处 → 激活 → 再改下一处 → 回读」。
- **提效（修改）**：`cards/abap-object-edit/SKILL.md` §3——局部 patch 不再要求整源落盘跑 lint（以
  `adt_object_check` / 激活回包为准）；先 `adt_text_search` 拿行号、只读目标区段；回包的 `sha256` / `lines`
  / `verified` 直接当 E1，收工只读一次 active 关键行。`knowledge/route/atlas.md` §四 与
  `knowledge/verify/atlas-evidence.md` 同步补「回包即证据少重读」「工具答复异常按工具说明处置」判据。
- **只读排查顺序**：`knowledge/route/atlas.md` 新增 §四（先便宜后贵：先定系统 id、先目录 / 配置表后源码、
  大对象先比指纹、列名不猜、搜索先收窄、映射先核对）；`knowledge/build/print.md` 新增 §九（条码 / 二维码 /
  图片消失的三源排查：`TFO05` / `TFO06` 条码类型 · 样式字符格式 `TDBARCODE` · 表单抬头与指纹）；
  `knowledge/gotchas/index.md` 与 `cards/abap-form-output/SKILL.md` §6 补对应行。

- **临时文件不写工作区（新增）**：`knowledge/route/atlas.md` §二 补一条 —— 要本地翻大正文就用平台已落好的那份
  回包，确要自己落盘写系统临时目录、同一轮删掉；§三「回包被截断」那条同步指向它。
- **搜索先收窄那条补上功能组**：`knowledge/route/atlas.md` §四 —— 功能组里的 include 与函数模块不是名字搜索
  列得出来的对象，按功能组限定扫（上游对应 `adt_text_search` 的 `group`）。
- **工具层事实退回 MCP（审校）**：工具自己会报的字段不再写进卡片与知识册 —— 激活那处改为「回包说激活执行了
  才算」；回包字段清单改为「回包自带的机判值（哈希、行数、回读校验）」。涉及
  `cards/abap-object-edit/SKILL.md` §3·§6、`knowledge/verify/atlas-evidence.md`、`knowledge/route/modes.md` §三.3、
  `knowledge/route/atlas.md` §四、`knowledge/gotchas/index.md`、`cards/abap-migrate-object/SKILL.md`。
- **写法门（新增）**：`tools/check.mjs` 的「返回字段」规则补进工具自己会报的那些名字 —— 写进散文里就是第二个
  真源。
- **闸门瘦身**：`tools/check.mjs` 删掉 `cards/index.json` 的体量核对（改卡片正文不必再跑 `npm run index`），
  `block` / `description` 偏离检查保留；`CONTRIBUTING.md` 对应一句同步改掉。

- **激活没执行的第三条真因（8.16 重测）：正文保存不被登记**：`cards/abap-object-edit/SKILL.md` §3·§6 与
  `knowledge/gotchas/index.md` 改为 —— 正文只落在非激活版、系统还在跑旧代码时，读工具报的两版比对；
  两版不同就查 `DWINACTIV` 有没有当前用户该对象的行：没有 ⇒ 8.16 这次保存没登记为待激活（时成时败：同样形状下一次就登记；`version=inactive` / `version=active` / 不带 / `?action=add`（回 304）/ 先语法检查 / 同正文再存，换参数都一样），ADT 侧无解 ⇒ 一步到位请用户在 SE38 新开的编辑器里按一次激活；
  有 ⇒ 激活被挡，仍不行同样 SE38。§3 同条写明「别在保存参数上耗时间」。
- **临时文件不写工作区（新增）**：`knowledge/route/atlas.md` §二 补一条 —— 要本地翻大正文就用平台已落好的那份回包，确要自己落盘写系统临时目录、同一轮删掉；§三「回包被截断」那条同步指向它。依据：实际发生过把 4 份工具回包正文写进用户工作区根目录（123 KB 的一个程序源等），既不是交付物也没人认领。
- **搜索先收窄那条补上功能组**：`knowledge/route/atlas.md` §四 —— 功能组里的 include 与函数模块不是名字搜索列得出来的对象，按功能组限定扫（上游对应 `adt_text_search` 的 `group`）。
- **工具层事实退回 MCP（审校）**：工具自己会报的字段不再写进卡片与知识册 —— 激活那处由「读
  `answer` 里的 `activationExecuted`」改为「回包说激活执行了才算」；回包字段清单由「`sha256` /
  `lines` / `verified`」改为「回包自带的机判值（哈希、行数、回读校验）」；`knowledge/verify/proof-protocol.md`
  的条数上限一行去掉参数与字段名。涉及 `cards/abap-object-edit/SKILL.md` §3·§6、
  `knowledge/verify/atlas-evidence.md`、`knowledge/route/modes.md` §三.3、`knowledge/route/atlas.md` §四、
  `knowledge/gotchas/index.md`、`cards/abap-migrate-object/SKILL.md`。
- **写法门（新增）**：`tools/check.mjs` 的「返回字段」规则补进 `activationExecuted`、`chkl:properties`、
  `inactiveIdenticalToActive`、`nextOffset`、`responseFormat`、`maxResults`、`truncated` —— 这些名字由
  工具自己报，写进散文里就是第二个真源。
- **提效（排查规矩）**：`knowledge/verify/proof-protocol.md` §一 加两条 —— 同一个动作两次表现不同，先造
  `$TMP` 三五行探针，一次只改一个变量，并拿 SAP 侧可直接查的事实当判据（`DWINACTIV` 行、两版正文哈希），
  别接着翻源码；判状态别靠重复读对象（读回的源码有缓存），读版本历史的那个版本，或用写/激活回包自带的哈希与行数。

## [1.0.4] - 2026-12-21

### Changed

- The skill is now invocable by the model, not only by hand: `SKILL.md` no longer sets
  `disable-model-invocation`, and the shim the CLI writes no longer carries it either. The
  description of `SKILL.md` and of `agents/abap-atlas.agent.md` is bilingual, so a model finds the
  pack from an English or a Chinese request; `docs/DESIGN.md` and `docs/USAGE.md` follow.
- `knowledge/route/atlas.md` states two rules for calling the server: a call refused for its
  arguments is retried once with what the refusal's next step names, and a family tool is read with
  `adt_help tool=<name>` once instead of one action after another.
- Licence moved to the PolyForm Noncommercial License 1.0.0 (`LICENSE`, `package.json`, README
  section 13); the package keywords now cover DDIC, SAP ADT, ABAP Cloud, SAP BTP, skills and
  AI agents.
- Transport booking is stated as one rule across `knowledge/intake/dev-process.md` §六,
  `knowledge/deliver/deliver.md` §二, `knowledge/route/modes.md`, `knowledge/verify/quality-gates.md`,
  `knowledge/build/file.md`, `knowledge/verify/atlas-evidence.md`, `contracts/00-nonnegotiables.md`
  §4 and the `abap-object-edit` / `abap-object-build` / `abap-deliver` cards: objects are recorded
  only in a child task; a request/task number is usable only when it is unreleased and the caller's
  own, and then the caller's open task under it is used as it stands (one is created under the
  request when there is none); `adt_transport action=preflight` is the entry point and its
  `transport` block checks a named number. An object booked in no open request is not attached to an
  existing request — the user is asked whether to create a new request, because each change
  requirement gets its own.
- `cards/index.json` regenerated for the card wording changes.

## [1.0.3] - 2026-12-19

### Changed

- Updated the naming flow after `adt_validate_name` was removed: pre-create existence checks use
  `adt_search` and `adt_package action=get`, while validation belongs to `adt_object_create` and
  read-back; adjusted `README.md`, `config/defaults.json`, `contracts/10-naming.md` and
  `knowledge/build/rap.md`.
- Removed keyword-documentation-tool references after `adt_keyword_doc` was removed: statement and
  parameter evidence now cites readable implementations or knowledge sheets, with an explicit
  "unverified" outcome when no evidence is available; updated the non-negotiables contract, the
  interface card, the RAP knowledge sheet and evaluation case `16-interface`.
- Replaced removed runtime diagnostics in the debug-silent card and knowledge sheets with the
  remaining `adt_dump`, `adt_trace`, `adt_application_log` and `adt_logpoint` guidance.
- Regenerated `cards/index.json` and route metadata.

## [1.0.2] - 2026-12-18

### Changed

- `cards/abap-object-edit/SKILL.md` now requires a local `node tools/lint.mjs <file> --warn-as-error`
  pass with 0 errors before any write, uses the batch `activate:false` → `adt_object_check` → single
  `adt_object_activate` → active read-back state machine, and requires interface/BDT/import runtime
  evidence or an explicit "unverified" note.
- `knowledge/route/modes.md` and `knowledge/verify/atlas-evidence.md` record the read plan/evidence
  ledger, branch enumeration, runtime evidence for standard interfaces, and transport booking
  confirmation through the object booking or `E071`/`E070`.
- `knowledge/cases/bp-credit-auto-expand.md` now covers CVI/CMD partner functions (`CMD_API 116`,
  `CMDS_EI_FUNCTIONS` task flags, empty-value protection) and create/modify paths; the gotcha index
  links to it and the case index adds trigger terms.
- Two behavior eval cases were added (`24-standard-table-guard`, `25-object-edit-batch-activation`),
  and `cards/index.json` was regenerated.
- Documentation updates: check counts are now 23 in the PR template and CONTRIBUTING; USAGE section
  numbering, DESIGN cases directory, README knowledge/cases grouping and the backend-only agent
  scope were aligned; `evals/README.md` spacing was cleaned.

## [1.0.1] - 2026-12-17

### Changed

- `cards/cds-model/SKILL.md` and `knowledge/build/cds-modeling.md` now note that a classic CDS
  view's `@AbapCatalog.sqlViewName` can be passed directly to `adt_object_read` / `adt_object_meta`;
  the tool maps it to the CDS view (`DDLS`) and returns a `typeNote`, which matters on older
  releases where the CDS name does not fit in SE11.
- `knowledge/verify/query.md` now records the DDIC cross-type self-heal (TABL / STRU / TTYP / VIEW /
  DDLS resolved in one call with `requestedType`, `resolvedType` and `typeNote`) and the 7.50
  filtered-preview fallback to the DDIC statement route (`route: ddic-statement`), so a single
  freestyle name refusal is not treated as the end of filtering.
- `cards/index.json` was regenerated for the updated card.
- `ci.yml` no longer clones and builds `abap-atlas` `main`: the tool-surface contract check
  (tools, actions, parameters, version range) runs from `contract.yml` after an app release, from
  `workflow_dispatch`, or locally when both repositories sit side by side. An upstream rename or a
  temporarily broken upstream commit therefore no longer reddens everyday skill commits, while the
  check itself is unchanged.

## [1.0.0] - 2026-12-15

### Added

- The `abap-atlas` skill pack: 21 task cards, 51 knowledge sheets, six red lines and the naming flow.
- One command installs the pack as a skill directory plus one agent; workspace and user-level
  installs, multi-client `--for` roots and refusal-safe uninstall are supported.
- A contract test (`tools/check.mjs`) checks references, tool names, actions, parameters and the
  generated cross-repository contract block against a running `abap-atlas` MCP server.
- The skill pack pairs with the `abap-atlas` MCP server and stays usable without it.
