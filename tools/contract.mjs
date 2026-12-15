// 与 abap-atlas 的唯一静态契约：读 config/mcp-contract.json，渲染 README 里的关系图块。
// 只做文件与字符串处理 —— 不碰网络、不碰 SAP、不起进程。
import fs from "node:fs";
import path from "node:path";
import { PACK, readText } from "./lib.mjs";

export const CONTRACT_BEGIN = "<!-- abap-atlas:contract:begin -->";
export const CONTRACT_END = "<!-- abap-atlas:contract:end -->";
export const ATLAS_README_FILES = ["README.md", "README.zh-CN.md"];

export function loadContract(pack = PACK) {
  return JSON.parse(readText(path.join(pack, "config", "mcp-contract.json")));
}

/** 关系图与契约行由契约文件生成；两个仓库的 README 写着同一块。 */
export function renderContractBlock(contract) {
  const range = contract.compatible ?? "";
  const versionLine = range ? ` · compatible with \`${range}\`` : "";
  return [
    CONTRACT_BEGIN,
    "```mermaid",
    "flowchart LR",
    '  atlas["abap-atlas<br/>MCP server<br/>tools · policy · read-back"]',
    '  skill["abap-atlas-skill<br/>workflows · platform gates · evidence"]',
    '  atlas -->|"runtime: MCP self-description<br/>tools/list · adt_help · adt_catalog_search"| skill',
    '  skill -.->|"dev: contract test<br/>tools/check.mjs"| atlas',
    '  atlas -.->|"release: repository_dispatch"| skill',
    "```",
    "",
    `Contract: server \`${contract.server}\` · tool prefix \`${contract.toolPrefix}\`${versionLine}`,
    CONTRACT_END,
  ].join("\n");
}

/** "v1.2.3-rc.1" → [1, 2, 3]；缺的段补 0，不是版本号就回 null。 */
export function parseVersion(text) {
  const core = String(text ?? "")
    .trim()
    .replace(/^v/i, "")
    .split(/[-+]/)[0];
  if (!/^\d+(\.\d+){0,2}$/.test(core)) return null;
  const parts = core.split(".").map((part) => Number.parseInt(part, 10));
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/** 比较两个解析后的版本：小于回 -1，等于回 0，大于回 1。 */
function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] < right[index] ? -1 : 1;
  }
  return 0;
}

/**
 * 语义化版本范围：空格分隔的比较式同时成立（如 >=1.0.0 <2.0.0）。
 * 只写边界、不列版本号 —— 上游发小版本时这里不用改。
 */
export function satisfiesRange(version, range) {
  const parsed = parseVersion(version);
  if (!parsed) return false;
  const clauses = String(range ?? "").trim().split(/\s+/).filter(Boolean);
  if (!clauses.length) return false;
  return clauses.every((clause) => {
    const match = /^(>=|<=|>|<|=)?\s*(.+)$/.exec(clause);
    const bound = match ? parseVersion(match[2]) : null;
    if (!bound) return false;
    const order = compareVersions(parsed, bound);
    switch (match[1] ?? "=") {
      case ">=":
        return order >= 0;
      case ">":
        return order > 0;
      case "<=":
        return order <= 0;
      case "<":
        return order < 0;
      default:
        return order === 0;
    }
  });
}

/** 读出文件里的契约块；没有标记时返回 null。 */
export function readContractBlock(text) {
  const start = text.indexOf(CONTRACT_BEGIN);
  const end = text.indexOf(CONTRACT_END);
  if (start === -1 || end === -1 || end < start) return null;
  return text.slice(start, end + CONTRACT_END.length);
}

/** 用新块替换旧块；没有标记时返回 null。 */
export function replaceContractBlock(text, block) {
  const start = text.indexOf(CONTRACT_BEGIN);
  const end = text.indexOf(CONTRACT_END);
  if (start === -1 || end === -1 || end < start) return null;
  return text.slice(0, start) + block + text.slice(end + CONTRACT_END.length);
}

/** 上游 abap-atlas 仓库根：ABAP_ATLAS_HOME → siblings（默认同级 abap-atlas）。 */
export function findAtlasRoot(contract, pack = PACK) {
  const settings = contract.upstream ?? {};
  return [process.env[settings.env ?? "ABAP_ATLAS_HOME"], ...(settings.siblings ?? [])]
    .filter(Boolean)
    .map((candidate) => path.resolve(pack, String(candidate)))
    .find((candidate) => fs.existsSync(candidate));
}
