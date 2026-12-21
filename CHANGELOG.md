# Changelog

Notable changes to this package, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
