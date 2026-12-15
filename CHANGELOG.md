# Changelog

Notable changes to this package, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-15

### Added

- The `abap-atlas` skill pack: 21 task cards, 51 knowledge sheets, six red lines and the naming flow.
- One command installs the pack as a skill directory plus one agent; workspace and user-level
  installs, multi-client `--for` roots and refusal-safe uninstall are supported.
- A contract test (`tools/check.mjs`) checks references, tool names, actions, parameters and the
  generated cross-repository contract block against a running `abap-atlas` MCP server.
- The skill pack pairs with the `abap-atlas` MCP server and stays usable without it.
