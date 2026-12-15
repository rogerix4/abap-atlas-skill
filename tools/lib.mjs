// 共享小工具。只做路径、读文件、frontmatter、体积估算 —— 不碰网络、不碰 SAP。
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PACK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readText(file) {
  return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, "utf8");
}

export function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** 遍历目录，返回绝对路径。 */
export function walk(dir, { skip = [], ext = null } = {}) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (skip.includes(entry.name)) continue;
    if (entry.isDirectory()) out.push(...walk(full, { skip, ext }));
    else if (!ext || full.endsWith(ext)) out.push(full);
  }
  return out;
}

/** 只认 `key: value` 形状的 frontmatter；卡片不需要嵌套 YAML。 */
export function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { data: null, body: text };
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const hit = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!hit) continue;
    let value = hit[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    data[hit[1]] = value;
  }
  return { data, body: text.slice(match[0].length) };
}

/** 粗略 token 估算：CJK 1 字 ≈ 1 tok，其余 4 字符 ≈ 1 tok。只用于体量红线，不用于计费。 */
export function estTokens(text) {
  let cjk = 0;
  let rest = 0;
  for (const ch of text) {
    if (/[\u3400-\u9fff\uf900-\ufaff]/.test(ch)) cjk += 1;
    else rest += 1;
  }
  return Math.ceil(cjk + rest / 4);
}

/** 私有层根目录：ABAP_ATLAS_SKILL_HOME 优先，其次 ~/.abap-atlas-skill。 */
export function packHome() {
  return process.env["ABAP_ATLAS_SKILL_HOME"] || path.join(os.homedir(), ".abap-atlas-skill");
}

export function defaultsPath() {
  return path.join(PACK, "config", "defaults.json");
}

export function loadDefaults() {
  return JSON.parse(readText(defaultsPath()));
}

/** 读私有层；不存在返回 null（不是错误）。 */
export function loadPrivate() {
  const file = path.join(packHome(), "project.json");
  if (!fs.existsSync(file)) return { file, data: null };
  try {
    return { file, data: JSON.parse(readText(file)) };
  } catch (error) {
    return { file, data: null, error: String(error.message ?? error) };
  }
}

/** 生效命名：项目覆盖兜底；命中项目就全程用项目层。 */
export function effectiveNaming(projectCode) {
  const defaults = loadDefaults();
  const priv = loadPrivate();
  const project = projectCode ? priv.data?.projects?.[projectCode] ?? null : null;
  const patterns = { ...defaults.naming.patterns };
  const templates = { ...defaults.naming.templates };
  for (const [key, value] of Object.entries(project?.patterns ?? {})) {
    if (!(key in patterns)) continue; // 项目层不得新增类型
    patterns[key] = { ...patterns[key], re: value };
  }
  const limits = { ...defaults.naming.lengthLimits, ...(project?.lengthLimits ?? {}) };
  return {
    layer: project ? "project+default" : "default",
    project: projectCode ?? null,
    defaults,
    patterns,
    templates,
    limits,
    moduleCodes: { ...defaults.moduleCodes, ...(project?.moduleCodes ?? {}) },
    programTypeCodes: { ...defaults.programTypeCodes, ...(project?.programTypeCodes ?? {}) },
    unknownPatternKeys: Object.keys(project?.patterns ?? {}).filter(
      (key) => !(key in defaults.naming.patterns),
    ),
  };
}
