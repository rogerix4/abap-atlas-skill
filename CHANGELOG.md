# Changelog

Notable changes to this package, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
