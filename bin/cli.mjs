#!/usr/bin/env node
// abap-atlas-skill —— 安装 / 卸载 / 自检（普通 IDE 模式 + Orca ADE 模式）。
// 只做本地文件编排：不联网、不碰 SAP、不读任何凭据（配置文件只看存在性）。
//
// 普通模式只有唯一安装根：
//   工作区  <target>/.agents/skills/abap-atlas/   （默认 <target> = 当前目录）
//   用户级  ~/.agents/skills/abap-atlas/
// 包体：SKILL.md、cards/<名>/card.md、knowledge/ contracts/ templates/ config/ tools/ VERSION，
//       外加 .manifest.json（哈希表，幂等 / 冲突 / 卸载 / doctor 都按它走）。
//
// Orca ADE 模式（--orca）默认针对单个开发 bot `abap-atlas`（--bot <名称> 只针对该单个 bot）：
// 把同一包体装到该 bot home 的 skills/abap-atlas/，写 SOUL.md 与 MEMORY.md，并挂
// abap-atlas MCP；不写 bot.json / AGENTS.md / CLAUDE.md，不无头创建 bot。
//
// 默认预演（不加 --apply 不落盘）。--json 时 stdout 只有 JSON。

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { walk, readText, writeText, sha256, PACK } from "../tools/lib.mjs";
import { ORCA_BOTS, MAIN_BOT_NAME, findOrcaBot } from "../tools/orca-bots.mjs";

const VERSION = readText(path.join(PACK, "VERSION")).trim();

const SKILL_NAME = "abap-atlas";
const MANIFEST_NAME = ".manifest.json";
const SCHEMA_VERSION = 3;
const BEGIN = "<!-- abap-atlas-skill:begin -->";
const END = "<!-- abap-atlas-skill:end -->";

const DEFAULT_BOT = "abap-atlas";
const ORCA_MCP_NAME = "abap-atlas";

// 包体：这些目录与文件整体落到 skill 目录里，相对路径照旧。
const PAYLOAD_DIRS = ["cards", "config", "contracts", "knowledge", "templates", "tools"];
const PAYLOAD_FILES = ["SKILL.md", "VERSION"];

// 旧版四个标记块入口（entry/*.md.block 去掉首尾空白后的整段）的哈希：
// 迁移时只有内容仍与旧版一致才摘块，用户改过的保留。
const LEGACY_BLOCK_HASHES = new Set(["19f961b3afd05904791c27f6b6ecbe9a71528e47986e9deffad77e3da6aa26ee"]);

// ── 小工具 ────────────────────────────────────────────────────────────────

const out = (line = "") => {
  if (!state.json) process.stdout.write(line + "\n");
};
const bullet = (line) => out("  " + line);

const state = { json: false };

function displayHome(value) {
  return value.split(path.sep).join("/");
}

function pathsEqual(a, b) {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === "win32" ? left.toLowerCase() === right.toLowerCase() : left === right;
}

function copilotHome() {
  return path.resolve(process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot"));
}

function claudeHome() {
  return path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"));
}

function normalizeNewlines(text) {
  return String(text ?? "").replace(/\r\n/g, "\n");
}

function parseJsonOutput(stdout) {
  const text = String(stdout ?? "").trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

// ── 参数 ──────────────────────────────────────────────────────────────────

function takeValue(argv, index, flag) {
  const value = argv[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`缺少 ${flag} 的值`);
  return value;
}

function parseArgs(command, argv) {
  const opts = {
    command,
    apply: false,
    force: false,
    json: false,
    user: false,
    orca: false,
    target: null,
    bot: DEFAULT_BOT,
    botSet: false,
    agent: null,
    sapConfig: null,
    mcpCommand: null,
    requireSapConfig: false,
    skillsOnly: false,
    forceSoul: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--user") opts.user = true;
    else if (arg === "--orca") opts.orca = true;
    else if (arg === "--skills-only") opts.skillsOnly = true;
    else if (arg === "--force-soul") opts.forceSoul = true;
    else if (arg === "--require-sap-config") opts.requireSapConfig = true;
    else if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--target") {
      opts.target = takeValue(argv, i, arg);
      i += 1;
    } else if (arg.startsWith("--target=")) {
      opts.target = arg.slice("--target=".length) || null;
      if (!opts.target) throw new Error("缺少 --target 的值");
    } else if (arg === "--bot") {
      opts.bot = takeValue(argv, i, arg);
      opts.botSet = true;
      i += 1;
    } else if (arg.startsWith("--bot=")) {
      opts.bot = arg.slice("--bot=".length);
      if (!opts.bot) throw new Error("缺少 --bot 的值");
      opts.botSet = true;
    } else if (arg === "--agent") {
      opts.agent = takeValue(argv, i, arg);
      i += 1;
    } else if (arg.startsWith("--agent=")) {
      opts.agent = arg.slice("--agent=".length);
      if (!opts.agent) throw new Error("缺少 --agent 的值");
    } else if (arg === "--sap-config") {
      opts.sapConfig = takeValue(argv, i, arg);
      i += 1;
    } else if (arg.startsWith("--sap-config=")) {
      opts.sapConfig = arg.slice("--sap-config=".length);
      if (!opts.sapConfig) throw new Error("缺少 --sap-config 的值");
    } else if (arg === "--mcp-command") {
      opts.mcpCommand = takeValue(argv, i, arg);
      i += 1;
    } else if (arg.startsWith("--mcp-command=")) {
      opts.mcpCommand = arg.slice("--mcp-command=".length);
      if (!opts.mcpCommand) throw new Error("缺少 --mcp-command 的值");
    } else if (arg.startsWith("-")) {
      throw new Error("未知参数：" + arg);
    } else {
      throw new Error("未知参数：" + arg);
    }
  }
  if (opts.skillsOnly) {
    if (!opts.orca || opts.command !== "install") throw new Error("--skills-only 只用于 install --orca");
    if (opts.agent || opts.sapConfig || opts.mcpCommand || opts.requireSapConfig) {
      throw new Error("--skills-only 与 --agent / --sap-config / --mcp-command / --require-sap-config 互斥：只安装 skill 包体");
    }
  }
  if (opts.forceSoul) {
    if (!opts.orca || opts.command !== "install") throw new Error("--force-soul 只用于 install --orca");
    if (opts.skillsOnly) throw new Error("--force-soul 与 --skills-only 互斥：skills-only 不写 SOUL");
  }
  if (opts.orca) {
    if (opts.user) throw new Error("--orca 与 --user 互斥：Orca 模式装到 bot home");
    if (opts.target) throw new Error("--orca 与 --target 互斥：Orca 模式装到 bot home");
    if (!["install", "uninstall", "doctor"].includes(opts.command)) {
      throw new Error("--orca 只用于 install / uninstall / doctor");
    }
    if (opts.agent && opts.command !== "install") throw new Error("--agent 只用于 install --orca");
    if (opts.command !== "install" && (opts.sapConfig || opts.mcpCommand || opts.requireSapConfig)) {
      throw new Error("--sap-config / --mcp-command / --require-sap-config 只用于 install --orca");
    }
  } else {
    if (opts.user && opts.target) throw new Error("--user 与 --target 互斥：用户级目录由系统决定");
    if (opts.botSet) throw new Error("--bot 只用于 --orca");
    if (opts.agent) throw new Error("--agent 只用于 install --orca");
    if (opts.sapConfig && !(opts.command === "install" && opts.orca)) {
      throw new Error("--sap-config 只用于 install --orca");
    }
    if (opts.mcpCommand && !(opts.command === "install" && opts.orca)) {
      throw new Error("--mcp-command 只用于 install --orca");
    }
    if (opts.requireSapConfig && !(opts.command === "install" && opts.orca)) {
      throw new Error("--require-sap-config 只用于 install --orca");
    }
  }
  opts.targetRoot = opts.user || opts.orca ? null : path.resolve(opts.target || process.cwd());
  return opts;
}

// ── 结果与步骤 ────────────────────────────────────────────────────────────

function addStep(result, step, ok, skipped, message, extra = {}) {
  const entry = { step, ok, skipped, message, ...extra };
  result.steps.push(entry);
  return entry;
}

function baseResult(opts, command, extra = {}) {
  return {
    ok: true,
    command,
    mode: opts.orca ? "orca" : opts.user ? "user" : "workspace",
    version: VERSION,
    ...extra,
    steps: [],
    warnings: [],
  };
}

function emitResult(opts, result) {
  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + "\n");
  }
}

function humanFailure(message) {
  process.stderr.write("[abap-atlas-skill] " + message + "\n");
}

// ── 清单与哈希 ────────────────────────────────────────────────────────────

function manifestFile(skillRoot) {
  return path.join(skillRoot, MANIFEST_NAME);
}

function readManifest(skillRoot) {
  const file = manifestFile(skillRoot);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(readText(file));
  } catch {
    return null;
  }
}

function payloadEntries(skillRoot) {
  const entries = [];
  for (const dir of PAYLOAD_DIRS) {
    for (const abs of walk(path.join(PACK, dir))) {
      const rel = path.relative(PACK, abs).split(path.sep).join("/");
      entries.push({ rel, to: path.join(skillRoot, ...rel.split("/")), text: readText(abs) });
    }
  }
  for (const rel of PAYLOAD_FILES) {
    const abs = path.join(PACK, rel);
    if (!fs.existsSync(abs)) {
      throw new Error("包体不全：缺 " + rel + "（npm 包的 files 字段是不是漏了它？）");
    }
    entries.push({ rel, to: path.join(skillRoot, rel), text: readText(abs) });
  }
  return entries;
}

function emptyPlan() {
  return { copy: [], same: [], conflict: [], overwrite: [], foreign: [], warnings: [] };
}

/**
 * 一个文件该怎么处理：
 *   不在位（或旧版清理会删掉）→ 写；内容相同 → 跳过；本地就是上次装的那份 → 写新版；
 *   本地改过 → 默认保留（冲突），--force 才先备份再覆盖；从没记录过 → 外来同名，默认不动。
 */
function classify(plan, item, knownHash, opts, removedPaths = new Set()) {
  const abs = item.to;
  const hash = sha256(item.text);
  const gone = removedPaths.has(path.resolve(abs));
  if (!fs.existsSync(abs) || gone) {
    plan.copy.push({ ...item, hash });
    return;
  }
  const current = sha256(readText(abs));
  if (current === hash) {
    plan.same.push({ ...item, hash });
    return;
  }
  if (knownHash && current === knownHash) {
    plan.copy.push({ ...item, hash });
    return;
  }
  if (opts.force) plan.overwrite.push({ ...item, hash, backup: true });
  else if (knownHash) plan.conflict.push(item);
  else plan.foreign.push(item);
}

function planSummary(plan) {
  return {
    copy: plan.copy.length,
    same: plan.same.length,
    overwrite: plan.overwrite.length,
    conflict: plan.conflict.map((item) => item.to),
    foreign: plan.foreign.map((item) => item.to),
  };
}

function reportPlan(plan, opts, { where, lines = [] }) {
  out("abap-atlas-skill " + VERSION + " → " + where);
  out("");
  for (const line of lines) bullet(line);
  bullet(
    "包体：" +
      plan.copy.length +
      " 个文件待写" +
      (plan.same.length ? "（" + plan.same.length + " 个已在位，跳过）" : "") +
      (plan.overwrite.length ? "（--force 覆盖 " + plan.overwrite.length + " 个，先备份）" : ""),
  );
  if (plan.conflict.length) {
    bullet(
      "上游也变了、你本地也改过：" +
        plan.conflict.length +
        " 个 —— " +
        plan.conflict
          .slice(0, 5)
          .map((item) => item.to)
          .join(", ") +
        (plan.conflict.length > 5 ? " …" : "") +
        "（默认保留你的版本；要上游版加 --force，会先备份）",
    );
  }
  if (plan.foreign.length) {
    bullet(
      "外来同名文件：" +
        plan.foreign.map((item) => item.to).join(", ") +
        (opts.force ? "（--force 会先备份再覆盖）" : "（默认不动，加 --force 才覆盖）"),
    );
  }
  for (const note of plan.warnings) bullet("提醒：" + note);
}

function backup(file) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = file + "." + stamp + ".bak";
  fs.copyFileSync(file, dest);
  return dest;
}

function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) pruneEmptyDirs(path.join(dir, entry.name));
  }
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

function pruneEmptyChain(filePath, stops) {
  let dir = path.dirname(path.resolve(filePath));
  for (let depth = 0; depth < 12; depth += 1) {
    const resolved = path.resolve(dir);
    if (stops.has(resolved)) return;
    if (!fs.existsSync(dir)) {
      const parent = path.dirname(dir);
      if (parent === dir) return;
      dir = parent;
      continue;
    }
    try {
      if (fs.readdirSync(dir).length > 0) return;
      fs.rmdirSync(dir);
    } catch {
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

function missingDirs(from, stopAt) {
  const gone = [];
  let dir = path.resolve(from);
  const stop = path.resolve(stopAt);
  while (dir !== stop && !fs.existsSync(dir)) {
    gone.push(dir);
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return gone;
}

// ── 旧版迁移 ──────────────────────────────────────────────────────────────

function extractBlockSegment(text) {
  const clean = normalizeNewlines(text);
  const at = clean.indexOf(BEGIN);
  const until = clean.indexOf(END);
  if (at < 0 || until <= at) return null;
  return clean.slice(at, until + END.length).trim();
}

function removeBlock(existing) {
  const at = existing.indexOf(BEGIN);
  const until = existing.indexOf(END);
  if (at < 0 || until <= at) return null;
  const head = existing.slice(0, at).replace(/\s*$/, "");
  const tail = existing.slice(until + END.length).replace(/^\s*/, "");
  const joined = [head, tail].filter((s) => s.length > 0).join("\n\n");
  return joined ? joined + "\n" : "";
}

function blockHashMatches(text) {
  const segment = extractBlockSegment(text);
  if (!segment) return false;
  const normalized = normalizeNewlines(segment).trim();
  return LEGACY_BLOCK_HASHES.has(sha256(normalized));
}

/**
 * 收集要清理的旧版安装（只读，不改文件）。
 *
 * 旧根：工作区 .github/skills / .claude/skills；用户级 ~/.copilot/skills / ~/.claude/skills；
 * 旧摊开式 .abap-atlas-skill/manifest.json；以及新包体根（.agents/skills）里旧 manifest 记录
 * 的过期文件、outside 指针与旧标记块。旧 manifest 的 skillRoot 可能与实际包体目录漂移
 *（例如 skillRoot 记在 .copilot 而文件在 .agents），所以找不到时按同层旧根再找一遍。
 * 所有删除只在哈希一致时发生；改过的文件保留并列入 kept。
 */
function collectLegacyCleanup({ scope, root, homeDir, newSkillRoot, previousManifest, newPayloadRels }) {
  const actions = { removeFiles: [], trimBlocks: [], removeManifests: [], kept: [], warnings: [] };
  const removeMap = new Map();
  const keptMap = new Map();
  const trimSet = new Set();
  const manifestSet = new Set();
  const realRoot = scope === "user" ? homeDir : root;
  const copilot = copilotHome();
  const claude = claudeHome();
  const blockBase = scope === "user" ? homeDir : root;

  const addRemove = (abs, reason) => removeMap.set(path.resolve(abs), reason);
  const addKept = (abs, reason) => {
    const key = path.resolve(abs);
    if (!keptMap.has(key)) keptMap.set(key, reason);
  };
  const addTrim = (abs) => trimSet.add(path.resolve(abs));
  const addManifest = (file) => manifestSet.add(path.resolve(file));

  const skillRoots =
    scope === "user"
      ? [
          path.join(copilot, "skills", SKILL_NAME),
          path.join(claude, "skills", SKILL_NAME),
          path.join(homeDir, ".agents", "skills", SKILL_NAME),
        ]
      : [
          path.join(root, ".github", "skills", SKILL_NAME),
          path.join(root, ".claude", "skills", SKILL_NAME),
          path.join(root, ".agents", "skills", SKILL_NAME),
        ];
  const allBases = [...new Set(skillRoots.map((p) => path.resolve(p)))];

  const resolveDeclared = (value, manifestRoot) => {
    const list = [];
    if (typeof value !== "string" || !value.trim()) return list;
    const raw = value.trim();
    if (path.isAbsolute(raw)) list.push(path.resolve(raw));
    else {
      list.push(path.resolve(manifestRoot, raw));
      list.push(path.resolve(blockBase, raw));
    }
    return list;
  };

  const processManifestData = (manifest, { manifestFile = null, manifestRoot, staleRels = null }) => {
    if (!manifest || typeof manifest !== "object") return;
    const files = manifest.files && typeof manifest.files === "object" ? manifest.files : {};
    const outside = manifest.outside && typeof manifest.outside === "object" ? manifest.outside : {};
    const blocks = Array.isArray(manifest.blocks) ? manifest.blocks : [];
    const primary = [path.resolve(manifestRoot)];
    for (const declared of resolveDeclared(manifest.skillRoot, manifestRoot)) {
      if (!primary.some((p) => pathsEqual(p, declared))) primary.push(path.resolve(declared));
    }
    const fallback = allBases.filter((base) => !primary.some((p) => pathsEqual(p, base)));

    for (const [key, hash] of Object.entries(files)) {
      if (staleRels && !staleRels.has(key)) continue;
      if (typeof hash !== "string") continue;
      const rel = String(key);
      let candidates = [];
      if (path.isAbsolute(rel)) {
        candidates = [path.resolve(rel)];
      } else {
        candidates = primary.map((base) => path.resolve(base, rel));
        const anyExists = candidates.some((abs) => fs.existsSync(abs));
        if (!anyExists) {
          candidates = candidates.concat(fallback.map((base) => path.resolve(base, rel)));
        }
      }
      for (const abs of candidates) {
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
        try {
          if (sha256(readText(abs)) === hash) addRemove(abs, "旧版文件哈希一致");
          else addKept(abs, "旧版文件已改过（哈希不一致），保留");
        } catch {
          addKept(abs, "旧版文件读不了，保留");
        }
      }
    }

    for (const [key, hash] of Object.entries(outside)) {
      if (typeof hash !== "string") continue;
      const abs = path.isAbsolute(key) ? path.resolve(key) : path.resolve(blockBase, key);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      try {
        if (sha256(readText(abs)) === hash) addRemove(abs, "旧版指针文件哈希一致");
        else addKept(abs, "旧版指针文件已改过（哈希不一致），保留");
      } catch {
        addKept(abs, "旧版指针文件读不了，保留");
      }
    }

    for (const rel of blocks) {
      const abs = path.isAbsolute(rel) ? path.resolve(rel) : path.resolve(blockBase, rel);
      if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
      try {
        const text = readText(abs);
        if (!extractBlockSegment(text)) continue;
        if (blockHashMatches(text)) addTrim(abs);
        else addKept(abs, "旧版标记块内容已改过，保留");
      } catch {
        addKept(abs, "旧版标记块文件读不了，保留");
      }
    }

    if (manifestFile) addManifest(manifestFile);
  };

  // 旧摊开式安装（schemaVersion 1）：包体摊在 .github/ 或 ~/.copilot/ 下。
  const flatManifests =
    scope === "user"
      ? [
          { manifestFile: path.join(copilot, ".abap-atlas-skill", "manifest.json"), baseRoot: copilot },
          {
            manifestFile: path.join(homeDir, ".agents", ".abap-atlas-skill", "manifest.json"),
            baseRoot: path.join(homeDir, ".agents"),
          },
        ]
      : [{ manifestFile: path.join(root, ".abap-atlas-skill", "manifest.json"), baseRoot: root }];
  for (const flat of flatManifests) {
    if (!fs.existsSync(flat.manifestFile)) continue;
    try {
      const manifest = JSON.parse(readText(flat.manifestFile));
      processManifestData(manifest, { manifestFile: flat.manifestFile, manifestRoot: flat.baseRoot });
    } catch {
      // 旧清单坏了就不动它，交给用户处理。
    }
  }

  // 旧 skill 根里的 manifest（schemaVersion 2 及更早）。
  for (const oldRoot of skillRoots) {
    if (pathsEqual(oldRoot, newSkillRoot)) continue;
    const mf = path.join(oldRoot, MANIFEST_NAME);
    if (!fs.existsSync(mf)) continue;
    try {
      const manifest = JSON.parse(readText(mf));
      processManifestData(manifest, { manifestFile: mf, manifestRoot: oldRoot });
    } catch {
      // 坏清单不动。
    }
  }

  // 新包体根里的旧 manifest：包体文件走正常升级（冲突策略），只清过期文件与额外指针/标记块。
  if (previousManifest) {
    const staleRels = new Set(
      Object.keys(previousManifest.files ?? {}).filter((rel) => !newPayloadRels.has(rel)),
    );
    processManifestData(
      { files: previousManifest.files ?? {}, outside: previousManifest.outside ?? {}, blocks: previousManifest.blocks ?? [] },
      { manifestRoot: newSkillRoot, staleRels },
    );
    if (typeof previousManifest.skillRoot === "string" && previousManifest.skillRoot.trim()) {
      const declared = resolveDeclared(previousManifest.skillRoot, newSkillRoot);
      for (const dir of declared) {
        if (pathsEqual(dir, newSkillRoot)) continue;
        if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
        processManifestData(
          { files: previousManifest.files ?? {}, outside: {}, blocks: [] },
          { manifestRoot: dir },
        );
      }
    }
  }

  const removeSet = new Set(removeMap.keys());
  actions.removeFiles = [...removeMap.entries()].map(([file, reason]) => ({ path: file, reason }));
  actions.trimBlocks = [...trimSet].filter((file) => !removeSet.has(file)).map((file) => ({ path: file }));
  actions.removeManifests = [...manifestSet].filter((file) => !removeSet.has(file));
  actions.kept = [...keptMap.entries()]
    .filter(([file]) => !removeSet.has(file) && !trimSet.has(file))
    .map(([file, reason]) => ({ path: file, reason }));
  return actions;
}

function legacySummary(legacy) {
  return {
    removeFiles: legacy.removeFiles.length,
    trimBlocks: legacy.trimBlocks.length,
    removeManifests: legacy.removeManifests.length,
    kept: legacy.kept.map((item) => item.path),
    keptReasons: legacy.kept,
  };
}

function applyLegacyCleanup(legacy, { scope, root, homeDir }) {
  const removed = [];
  const trimmed = [];
  const manifests = [];
  for (const item of legacy.removeFiles) {
    try {
      if (fs.existsSync(item.path)) fs.rmSync(item.path, { force: true });
      removed.push(item.path);
    } catch {
      // 删不掉不影响其余清理。
    }
  }
  for (const item of legacy.trimBlocks) {
    if (!fs.existsSync(item.path)) continue;
    try {
      const next = removeBlock(readText(item.path));
      if (next === null) continue;
      if (!next.trim()) {
        fs.rmSync(item.path, { force: true });
        removed.push(item.path);
      } else {
        writeText(item.path, next);
        trimmed.push(item.path);
      }
    } catch {
      // 摘块失败就保留原文件。
    }
  }
  for (const file of legacy.removeManifests) {
    try {
      if (fs.existsSync(file)) fs.rmSync(file, { force: true });
      manifests.push(file);
    } catch {
      // 旧清单删不掉不影响其余清理。
    }
  }
  const stops = new Set([path.resolve(scope === "user" ? homeDir : root)]);
  if (scope === "user") {
    stops.add(path.resolve(copilotHome()));
    stops.add(path.resolve(claudeHome()));
  }
  for (const file of [...removed, ...trimmed, ...manifests]) pruneEmptyChain(file, stops);
  return { removed, trimmed, manifests };
}

function reportLegacy(legacy) {
  if (legacy.removeFiles.length || legacy.trimBlocks.length || legacy.removeManifests.length) {
    bullet(
      "旧版清理：" +
        legacy.removeFiles.length +
        " 个文件（哈希一致）、" +
        legacy.trimBlocks.length +
        " 处旧标记块、" +
        legacy.removeManifests.length +
        " 份旧清单" +
        "；用户改过的保留 " +
        legacy.kept.length +
        " 个",
    );
    if (legacy.kept.length) {
      bullet("旧版保留（已改过）：" + legacy.kept.slice(0, 5).map((item) => item.path).join(", ") + (legacy.kept.length > 5 ? " …" : ""));
    }
  }
}

// ── 普通模式 install ──────────────────────────────────────────────────────

function installNormal(opts) {
  const scope = opts.user ? "user" : "workspace";
  const root = opts.user ? os.homedir() : opts.targetRoot;
  const skillRoot = opts.user
    ? path.join(os.homedir(), ".agents", "skills", SKILL_NAME)
    : path.join(root, ".agents", "skills", SKILL_NAME);
  const previous = readManifest(skillRoot);
  const newPayload = payloadEntries(skillRoot);
  const newRels = new Set(newPayload.map((item) => item.rel));
  const legacy = collectLegacyCleanup({
    scope,
    root,
    homeDir: os.homedir(),
    newSkillRoot: skillRoot,
    previousManifest: previous,
    newPayloadRels: newRels,
  });
  const removedPaths = new Set(legacy.removeFiles.map((item) => path.resolve(item.path)));
  const plan = emptyPlan();
  for (const item of newPayload) classify(plan, item, previous?.files?.[item.rel], opts, removedPaths);
  const createdDirs = missingDirs(skillRoot, opts.user ? os.homedir() : root);

  const result = baseResult(opts, "install", {
    dryRun: !opts.apply,
    root,
    skillRoot,
    plan: planSummary(plan),
    legacy: legacySummary(legacy),
  });

  reportPlan(plan, opts, {
    where: opts.user ? "用户级（" + displayHome(skillRoot) + "）" : root,
    lines: ["skill 目录：" + displayHome(skillRoot)],
  });
  reportLegacy(legacy);
  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    addStep(result, "payload", true, true, "预演：将写 " + plan.copy.length + " 个文件（--apply 落盘）");
    addStep(result, "legacy", true, true, "预演：将清理旧版安装 " + (legacy.removeFiles.length + legacy.trimBlocks.length + legacy.removeManifests.length) + " 处");
    addStep(result, "manifest", true, true, "预演：落盘后写安装记录");
    emitResult(opts, result);
    return { code: 0, result };
  }

  const appliedLegacy = applyLegacyCleanup(legacy, { scope, root, homeDir: os.homedir() });
  if (appliedLegacy.removed.length || appliedLegacy.trimmed.length || appliedLegacy.manifests.length) {
    bullet(
      "已清理旧版：" +
        appliedLegacy.removed.length +
        " 个文件、" +
        appliedLegacy.trimmed.length +
        " 处标记块、" +
        appliedLegacy.manifests.length +
        " 份旧清单",
    );
  }
  let written = 0;
  const backups = [];
  for (const item of [...plan.copy, ...plan.overwrite]) {
    if (item.backup && fs.existsSync(item.to)) {
      const dest = backup(item.to);
      backups.push(dest);
      bullet("已备份 " + dest);
    }
    writeText(item.to, item.text);
    written += 1;
  }
  const files = {};
  for (const item of newPayload) files[item.rel] = sha256(item.text);
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    pack: "abap-atlas-skill",
    version: VERSION,
    installedAt: new Date().toISOString(),
    mode: scope,
    skillRoot,
    createdDirs,
    files,
  };
  writeText(manifestFile(skillRoot), JSON.stringify(manifest, null, 2) + "\n");

  out("");
  bullet("已写入 " + written + " 处。安装记录：" + displayHome(manifestFile(skillRoot)));
  bullet("下一步：node " + displayHome(path.join(skillRoot, "tools", "check.mjs")) + " 验结构；doctor 看安装记录与入口。");
  addStep(result, "payload", true, false, "已写入 " + written + " 个包体文件");
  addStep(result, "legacy", true, false, "已清理旧版 " + (appliedLegacy.removed.length + appliedLegacy.trimmed.length + appliedLegacy.manifests.length) + " 处");
  addStep(result, "manifest", true, false, "安装记录：" + manifestFile(skillRoot));
  result.written = written;
  result.backups = backups;
  result.manifest = manifestFile(skillRoot);
  result.applied = { legacy: appliedLegacy };
  emitResult(opts, result);
  return { code: 0, result };
}

// ── 普通模式 uninstall ────────────────────────────────────────────────────

function uninstallNormal(opts) {
  const scope = opts.user ? "user" : "workspace";
  const root = opts.user ? os.homedir() : opts.targetRoot;
  const skillRoot = opts.user
    ? path.join(os.homedir(), ".agents", "skills", SKILL_NAME)
    : path.join(root, ".agents", "skills", SKILL_NAME);
  const result = baseResult(opts, "uninstall", {
    dryRun: !opts.apply,
    root,
    skillRoot,
    removed: [],
    kept: [],
    trimmedBlocks: [],
  });
  const manifest = readManifest(skillRoot);
  if (!manifest) {
    const message = "没有安装记录（找了 " + displayHome(manifestFile(skillRoot)) + "），没法确认哪些文件是本包写的。";
    result.ok = false;
    result.error = { message };
    addStep(result, "manifest", false, false, message);
    if (!opts.json) humanFailure(message);
    emitResult(opts, result);
    return { code: 1, result };
  }

  const toRemove = [];
  const kept = [];
  for (const [rel, hash] of Object.entries(manifest.files ?? {})) {
    const abs = path.join(skillRoot, ...rel.split("/"));
    if (!fs.existsSync(abs)) continue;
    try {
      if (sha256(readText(abs)) === hash) toRemove.push(abs);
      else kept.push(abs);
    } catch {
      kept.push(abs);
    }
  }
  for (const [key, hash] of Object.entries(manifest.outside ?? {})) {
    const abs = path.isAbsolute(key) ? key : path.join(root, key);
    if (!fs.existsSync(abs)) continue;
    try {
      if (sha256(readText(abs)) === hash) toRemove.push(abs);
      else kept.push(abs);
    } catch {
      kept.push(abs);
    }
  }
  const blockBase = scope === "user" ? os.homedir() : root;
  const blockFiles = [];
  for (const rel of manifest.blocks ?? []) {
    const abs = path.isAbsolute(rel) ? rel : path.join(blockBase, rel);
    if (!fs.existsSync(abs)) continue;
    try {
      const text = readText(abs);
      if (blockHashMatches(text)) blockFiles.push(abs);
      else kept.push(abs);
    } catch {
      kept.push(abs);
    }
  }

  out("abap-atlas-skill " + (manifest.version ?? VERSION) + " 卸载（装于 " + (manifest.installedAt ?? "未知") + "）");
  out("");
  bullet("skill 目录：" + displayHome(skillRoot));
  bullet("将删除：" + toRemove.length + " 个文件（哈希与记录一致）");
  if (kept.length) {
    bullet("已改过、保留：" + kept.length + " 个 —— " + kept.slice(0, 8).map(displayHome).join(", ") + (kept.length > 8 ? " …" : ""));
  }
  if (blockFiles.length) bullet("将摘掉旧标记块：" + blockFiles.map(displayHome).join(", "));
  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    addStep(result, "files", true, true, "预演：将删除 " + toRemove.length + " 个文件");
    addStep(result, "manifest", true, true, "预演：落盘后删除安装记录");
    result.removed = toRemove;
    result.kept = kept;
    result.trimmedBlocks = blockFiles;
    emitResult(opts, result);
    return { code: 0, result };
  }

  for (const abs of toRemove) {
    try {
      fs.rmSync(abs, { force: true });
    } catch {
      // 删不掉的文件留给用户。
    }
  }
  for (const abs of blockFiles) {
    try {
      const next = removeBlock(readText(abs));
      if (next === null) continue;
      if (!next.trim()) fs.rmSync(abs, { force: true });
      else writeText(abs, next);
    } catch {
      // 摘块失败就保留原文件。
    }
  }
  fs.rmSync(manifestFile(skillRoot), { force: true });
  const stops = new Set([path.resolve(scope === "user" ? os.homedir() : root)]);
  if (scope === "user") {
    stops.add(path.resolve(copilotHome()));
    stops.add(path.resolve(claudeHome()));
  }
  for (const abs of [...toRemove, ...blockFiles]) pruneEmptyChain(abs, stops);
  pruneEmptyChain(manifestFile(skillRoot), stops);
  for (const dir of manifest.createdDirs ?? []) {
    if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) pruneEmptyChain(path.join(dir, "x"), stops);
  }

  out("");
  bullet("已删除 " + toRemove.length + " 个文件，安装记录已清。" + (kept.length ? " 保留的 " + kept.length + " 个需要你自己处理。" : ""));
  addStep(result, "files", true, false, "已删除 " + toRemove.length + " 个文件");
  addStep(result, "manifest", true, false, "安装记录已清");
  result.removed = toRemove;
  result.kept = kept;
  result.trimmedBlocks = blockFiles;
  emitResult(opts, result);
  return { code: 0, result };
}

// ── 普通模式 doctor ───────────────────────────────────────────────────────

function rowCheck(rows, ok, label, detail, { warnOnly = false } = {}) {
  rows.push({ level: ok ? "ok" : warnOnly ? "warn" : "fail", label, detail });
}

function integrityRows(rows, manifest, skillRoot, display) {
  const drift = [];
  const missing = [];
  for (const [rel, hash] of Object.entries(manifest.files ?? {})) {
    const abs = path.join(skillRoot, ...rel.split("/"));
    if (!fs.existsSync(abs)) missing.push(abs);
    else if (sha256(readText(abs)) !== hash) drift.push(abs);
  }
  rowCheck(
    rows,
    drift.length === 0,
    "文件完整性",
    drift.length ? drift.length + " 个文件被改过：" + drift.slice(0, 5).map(display).join(", ") : "全部与记录一致",
  );
  rowCheck(
    rows,
    missing.length === 0,
    "文件完整性（缺失）",
    missing.length ? missing.slice(0, 5).map(display).join(", ") : "无缺失",
  );
  const cards = Object.keys(manifest.files ?? {}).filter((rel) => /^cards\/[^/]+\/card\.md$/.test(rel)).length;
  rowCheck(rows, cards > 0, "任务卡", cards + " 张");
  rowCheck(rows, fs.existsSync(path.join(skillRoot, "SKILL.md")), "skill 入口", display(path.join(skillRoot, "SKILL.md")));
  if (manifest.version !== VERSION) {
    rowCheck(rows, false, "版本", "记录 " + manifest.version + "，本地包 " + VERSION + " —— 重跑 install 升级");
  } else {
    rowCheck(rows, true, "版本", VERSION);
  }
}

function printDoctorRows(rows, title, extra = []) {
  out(title);
  out("");
  for (const line of extra) bullet(line);
  if (extra.length) out("");
  const mark = { ok: "✓ ", warn: "! ", fail: "✗ " };
  for (const row of rows) bullet(mark[row.level] + row.label.padEnd(18, " ") + row.detail);
  const bad = rows.filter((row) => row.level === "fail").length;
  const warns = rows.filter((row) => row.level === "warn").length;
  out("");
  if (bad === 0) out(warns === 0 ? "OK 全部就位" : "OK 包体就位；" + warns + " 项与你环境有关，需自己确认");
  else out(bad + " 项需要处理" + (warns ? "，另有 " + warns + " 项提醒" : ""));
}

function doctorNormal(opts) {
  const scope = opts.user ? "user" : "workspace";
  const root = opts.user ? os.homedir() : opts.targetRoot;
  const skillRoot = opts.user
    ? path.join(os.homedir(), ".agents", "skills", SKILL_NAME)
    : path.join(root, ".agents", "skills", SKILL_NAME);
  const rows = [];
  const result = baseResult(opts, "doctor", { dryRun: null, root, skillRoot, rows });
  const major = Number(process.versions.node.split(".")[0]);
  rowCheck(rows, major >= 22, "Node.js ≥ 22", "当前 " + process.versions.node);
  const manifest = readManifest(skillRoot);
  if (!manifest) {
    rowCheck(rows, false, "安装记录", "未安装：先跑 " + (opts.user ? "install --user --apply" : "install --apply"));
  } else {
    rowCheck(rows, true, "安装记录", displayHome(manifestFile(skillRoot)) + "（v" + manifest.version + "）");
    integrityRows(rows, manifest, skillRoot, displayHome);
  }
  const failed = rows.filter((row) => row.level === "fail");
  result.ok = failed.length === 0;
  result.steps = rows.map((row) => ({ step: row.label, ok: row.level !== "fail", skipped: row.level === "warn", message: row.detail }));
  printDoctorRows(rows, "abap-atlas-skill doctor" + (opts.user ? " --user" : ""), [
    "skill 目录：" + displayHome(skillRoot),
    "唯一安装根：" + displayHome(skillRoot),
  ]);
  emitResult(opts, result);
  return { code: result.ok ? 0 : 1, result };
}

// ── Orca 公共 ─────────────────────────────────────────────────────────────

function quoteArg(value) {
  const text = String(value);
  return /[\s"&|<>^]/.test(text) ? '"' + text.replace(/"/g, '\\"') + '"' : text;
}

function runOrca(args) {
  const timeout = 120000;
  const options = { encoding: "utf8", timeout, maxBuffer: 32 * 1024 * 1024, windowsHide: true };
  const res =
    process.platform === "win32"
      ? spawnSync(["orca", ...args.map(quoteArg)].join(" "), { ...options, shell: true })
      : spawnSync("orca", args, options);
  return {
    ok: !res.error && res.status === 0,
    status: res.status,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
    error: res.error,
  };
}

function describeFailure(res) {
  if (res?.error) return String(res.error.message ?? res.error);
  const json = parseJsonOutput(res?.stdout);
  const message = json?.error?.message || json?.message || "";
  const stdout = String(res?.stdout ?? "").trim();
  const stderr = String(res?.stderr ?? "").trim();
  const detail = message || stderr || stdout;
  return detail ? detail + "（exit " + res?.status + "）" : "exit " + res?.status;
}

function formatCommand(command, args) {
  return [command, ...args.map(quoteArg)].join(" ");
}

function findBot(bots, name) {
  const lower = String(name).toLowerCase();
  return bots.find((item) => item && item.name === name) || bots.find((item) => item && String(item.name).toLowerCase() === lower) || null;
}

/** 按 bot id 扫描 %USERPROFILE%\.orca\bots\<dir>\bot.json（兼容 -2 目录名），找不到回退同名目录。 */
function resolveBotHome(bot, homeDir = os.homedir()) {
  const botsRoot = path.join(homeDir, ".orca", "bots");
  const targetId = typeof bot?.id === "string" ? bot.id.trim() : "";
  const botName = typeof bot?.name === "string" && bot.name.trim() ? bot.name.trim() : "";
  let entries = [];
  try {
    entries = fs.readdirSync(botsRoot, { withFileTypes: true });
  } catch {
    entries = [];
  }
  if (targetId) {
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(botsRoot, entry.name);
      try {
        const meta = JSON.parse(readText(path.join(dir, "bot.json")));
        const id = typeof meta?.id === "string" ? meta.id.trim() : "";
        if (id && id.toLowerCase() === targetId.toLowerCase()) return { botHome: dir, matchedBy: "id", fallback: false };
      } catch {
        // 不是 bot 目录，跳过。
      }
    }
  }
  const fallback = path.join(botsRoot, botName);
  let exists = false;
  try {
    exists = fs.existsSync(fallback) && fs.statSync(fallback).isDirectory();
  } catch {
    exists = false;
  }
  return { botHome: fallback, matchedBy: "name-fallback", fallback: true, exists };
}

function botHomeExists(dir) {
  try {
    return fs.existsSync(dir) && fs.statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function readBotTools(botName) {
  const res = runOrca(["bot", "tools", "--bot", botName, "--json"]);
  const json = parseJsonOutput(res.stdout);
  const payload = json?.result ?? json;
  if (!res.ok || json?.ok === false || !payload || typeof payload !== "object") {
    return { ok: false, error: describeFailure(res) };
  }
  const names = (list) =>
    new Set(
      (Array.isArray(list) ? list : [])
        .map((entry) => (typeof entry === "string" ? entry : entry?.name))
        .filter(Boolean),
    );
  return {
    ok: true,
    own: names(payload.own),
    inherited: names(payload.inherited),
    hostMcpServers: payload.hostMcpServers === true,
  };
}

function resolveSapConfig(opts) {
  if (opts.sapConfig) {
    const abs = path.resolve(opts.sapConfig);
    return { path: abs, source: "flag", exists: fs.existsSync(abs) };
  }
  const homeConfig = path.join(os.homedir(), ".abap-atlas", "config.jsonc");
  if (fs.existsSync(homeConfig)) return { path: homeConfig, source: "home", exists: true };
  const cwdConfig = path.resolve(process.cwd(), "abap-atlas.config.jsonc");
  if (fs.existsSync(cwdConfig)) return { path: cwdConfig, source: "cwd", exists: true };
  return { path: homeConfig, source: "default-missing", exists: false };
}

function pathDirs() {
  return String(process.env.PATH ?? "")
    .split(path.delimiter)
    .map((entry) => entry.replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function findOnPath(name) {
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT || ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of pathDirs()) {
    for (const ext of exts) {
      const candidate = path.join(dir, name + ext);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
      } catch {
        // 继续找。
      }
    }
  }
  return null;
}

/**
 * 本机 abap-atlas 命令发现：PATH → ABAP_ATLAS_HOME → 同级 abap-atlas 目录。
 * 找不到就回退 npx。只做存在性判断，不执行、不读任何配置内容。
 */
function discoverLocalAtlas() {
  if (findOnPath(SKILL_NAME)) return { source: "path", command: SKILL_NAME };
  const roots = [];
  if (process.env.ABAP_ATLAS_HOME) roots.push({ dir: path.resolve(process.env.ABAP_ATLAS_HOME), source: "ABAP_ATLAS_HOME" });
  roots.push({ dir: path.resolve(PACK, "..", "abap-atlas"), source: "sibling" });
  for (const { dir, source } of roots) {
    if (!botHomeExists(dir)) continue;
    const entry = path.join(dir, "dist", "index.js");
    if (fs.existsSync(entry)) return { source, command: `node ${quoteArg(entry)}` };
    for (const name of ["bin/abap-atlas.mjs", "bin/abap-atlas.js", "bin/abap-atlas", "abap-atlas.cmd", "abap-atlas.exe", "abap-atlas"]) {
      const candidate = path.join(dir, name);
      if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) continue;
      if (candidate.endsWith(".js") || candidate.endsWith(".mjs")) return { source, command: `node ${quoteArg(candidate)}` };
      return { source, command: quoteArg(candidate) };
    }
  }
  return null;
}

function buildMcpCommand(opts, sapConfig) {
  if (opts.mcpCommand) {
    return { command: opts.mcpCommand, source: "flag" };
  }
  const configArg = /[\s"]/.test(sapConfig.path) ? '"' + sapConfig.path + '"' : sapConfig.path;
  const local = discoverLocalAtlas();
  if (local) return { command: `${local.command} --config ${configArg}`, source: local.source };
  return { command: `npx -y abap-atlas --config ${configArg}`, source: "npx" };
}

function soulShouldWrite(existing, lastHash, templateHash) {
  if (existing === null || !existing.trim()) return true;
  const hash = sha256(existing);
  if (hash === templateHash) return true;
  if (lastHash && hash === lastHash) return true;
  return false;
}

function memoryHasFacts(existing, template) {
  if (existing === null || !existing.trim()) return false;
  const templateLines = new Set(
    normalizeNewlines(template)
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean),
  );
  const lines = normalizeNewlines(existing)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.some((line) => {
    if (line.startsWith("#")) return false;
    if (/^<!--.*-->$/.test(line)) return false;
    if (/^-\s*[（(]待填[）)]/.test(line)) return false;
    if (templateLines.has(line)) return false;
    return true;
  });
}

function memoryShouldWrite(existing, lastHash, templateHash, template) {
  if (existing === null || !existing.trim()) return true;
  const hash = sha256(existing);
  if (hash === templateHash) return true;
  if (lastHash && hash === lastHash) return true;
  return !memoryHasFacts(existing, template);
}

function skeletonAction(existing, shouldWrite, templateHash) {
  if (!shouldWrite) return "preserved";
  if (existing !== null && sha256(existing) === templateHash) return "unchanged";
  return "write";
}

// ── Orca 目标与提示（单开发 bot） ──────────────────────────────────────────

function orcaTargets(opts) {
  if (opts.botSet) {
    const known = findOrcaBot(opts.bot);
    if (known) return [known];
    return [{ ...ORCA_BOTS[0], name: opts.bot, role: "custom", label: "指定 bot" }];
  }
  return ORCA_BOTS;
}

function createCommandFor(target) {
  return `orca bot create --offer --name "${target.name}" --purpose "${target.purpose}" --agent dsh --worktree "path:<你的 ABAP 项目父目录>" --json`;
}

function botGuidance(target, { lead } = {}) {
  const lines = [];
  if (lead) lines.push(lead);
  lines.push(
    `1) Orca UI → Bots → New bot：Name = ${target.name}，Agent = dsh，用途填「${target.purpose}」。`,
    "2) 或在任意已有 bot 的聊天里粘贴下面的卡片命令，点 Create bot：",
    `   ${createCommandFor(target)}`,
    "创建完成后重新运行本命令。",
  );
  return lines.join("\n");
}

function orcaEntries(opts, bots) {
  return orcaTargets(opts).map((target) => {
    const bot = findBot(bots, target.name);
    const entry = { target, bot: bot ?? null, present: Boolean(bot), botHome: null, homeMatch: null, homeMissing: false };
    if (bot) {
      const homeMatch = resolveBotHome(bot, os.homedir());
      entry.homeMatch = homeMatch;
      entry.botHome = homeMatch.botHome;
      entry.homeMissing = !botHomeExists(homeMatch.botHome);
    }
    return entry;
  });
}

function createMissingBotResult(target) {
  const command = createCommandFor(target);
  const guidance = botGuidance(target, { lead: `未找到 bot「${target.name}」。` });
  return {
    name: target.name,
    role: target.role,
    label: target.label,
    status: "missing",
    ok: false,
    actions: ["create-bot"],
    createCommand: command,
    guidance,
    steps: [{ step: "bot", ok: false, skipped: false, message: `未找到 bot「${target.name}」`, guidance }],
    warnings: [],
  };
}

function orcaPrecheck(result) {
  const major = Number(process.versions.node.split(".")[0]);
  if (!Number.isFinite(major) || major < 22) {
    const message = `Node.js ${process.versions.node} 低于要求（>= 22）`;
    result.ok = false;
    result.error = { message };
    addStep(result, "node", false, false, message);
    if (!state.json) humanFailure(message);
    return { ok: false, bots: null };
  }
  addStep(result, "node", true, false, "Node.js " + process.versions.node);
  const res = runOrca(["bot", "list", "--json"]);
  const json = parseJsonOutput(res.stdout);
  const bots = json?.result?.bots ?? json?.bots;
  if (!res.ok || json?.ok === false || !Array.isArray(bots)) {
    const message = "orca CLI 不可用或 `orca bot list --json` 不可读：" + describeFailure(res);
    result.ok = false;
    result.error = { message };
    addStep(result, "orca", false, false, message, {
      guidance: "确认 orca 在 PATH 中（`orca --version`），并已有可读的 bot 列表后重跑。",
    });
    if (!state.json) humanFailure(message);
    return { ok: false, bots: null };
  }
  addStep(result, "orca", true, false, "orca CLI 可用，`orca bot list --json` 可读（" + bots.length + " 个 bot）");
  return { ok: true, bots };
}

function checkOrcaConfig(opts, result) {
  const config = resolveSapConfig(opts);
  result.mcpConfig = { path: config.path, source: config.source, exists: config.exists };
  if (!config.exists) {
    const warning = `SAP 配置文件不存在：${config.path}（只检查存在性，不读取内容；可继续，或用 --require-sap-config 严格要求）`;
    if (opts.requireSapConfig) {
      result.ok = false;
      result.error = { message: warning };
      addStep(result, "sap-config", false, false, warning);
      if (!state.json) humanFailure(warning);
      return { ok: false, config };
    }
    result.warnings.push(warning);
    addStep(result, "sap-config", true, true, warning, { warning: true });
  } else {
    addStep(result, "sap-config", true, false, `找到 SAP 配置文件（只检查存在性）：${config.path}`);
  }
  return { ok: true, config };
}

function loadOrcaTemplates(target, result) {
  try {
    return {
      ok: true,
      soulTemplate: readText(path.join(PACK, target.soul)),
      memoryTemplate: readText(path.join(PACK, target.memory)),
    };
  } catch (error) {
    const message = `读取 Orca 安装模板失败（${target.name}）：` + (error?.message ?? error);
    result.ok = false;
    result.error = { message };
    addStep(result, "templates", false, false, message);
    if (!state.json) humanFailure(message);
    return { ok: false };
  }
}

function homeMissingGuidance(entry) {
  return [
    `未找到 bot home：${displayHome(entry.botHome)}（已按 bot id ${entry.bot?.id ?? "未知"} 扫描 %USERPROFILE%\.orca\bots\*\bot.json，回退同名目录也不存在）。`,
    "请确认 Orca 已创建该 bot 并打开过一次，再重跑本命令。",
  ].join("\n");
}

// ── Orca install ──────────────────────────────────────────────────────────

function failBotMissingForInstall(opts, result, entry) {
  const target = entry ? entry.target : orcaTargets(opts)[0];
  const lead = `未在 Orca 中找到 bot「${target.name}」。本命令没有写任何文件。`;
  const guidance = botGuidance(target, { lead });
  const message = `未找到 bot「${target.name}」`;
  result.ok = false;
  result.error = { message, guidance };
  result.bots = [createMissingBotResult(target)];
  result.missingBots = [
    {
      name: target.name,
      role: target.role,
      label: target.label,
      createCommand: createCommandFor(target),
    },
  ];
  result.pending = result.missingBots;
  addStep(result, "bot", false, false, `${message}，未写任何文件`, { guidance });
  if (!state.json) {
    humanFailure(`${message}，未写任何文件。`);
    out(guidance);
  }
}

function failBotHomeMissingForInstall(result, entry) {
  const guidance = homeMissingGuidance(entry);
  const message = "找不到 bot home，未写任何文件";
  result.ok = false;
  result.error = { message, guidance };
  result.bots = [
    {
      name: entry.target.name,
      role: entry.target.role,
      label: entry.target.label,
      status: "failed",
      ok: false,
      actions: ["bot-home-missing"],
      botId: entry.bot.id ?? null,
      botHome: entry.botHome,
      error: { message, guidance },
      guidance,
      steps: [{ step: "bot-home", ok: false, skipped: false, message, guidance }],
      warnings: [],
    },
  ];
  result.missingBots = [];
  result.pending = [];
  addStep(result, "bot-home", false, false, message, { guidance });
  if (!state.json) {
    humanFailure(message + "。");
    out(guidance);
  }
}

function installOrcaBot(opts, entry, templates, mcpCommand, configPath) {
  const { target, bot, botHome } = entry;
  const skillsOnly = opts.skillsOnly === true;
  const forceSoul = opts.forceSoul === true;
  const skillRoot = path.join(botHome, "skills", SKILL_NAME);
  const botResult = {
    name: bot.name,
    role: target.role,
    label: target.label,
    status: "preview",
    ok: true,
    actions: [],
    botId: bot.id ?? null,
    botHome,
    botHomeMatch: entry.homeMatch?.matchedBy ?? null,
    skillRoot,
    steps: [],
    warnings: [],
    written: 0,
    backups: [],
  };
  addStep(botResult, "bot", true, false, `找到 bot「${bot.name}」${bot.id ? `（id ${bot.id}）` : ""}`);
  addStep(
    botResult,
    "bot-home",
    true,
    false,
    entry.homeMatch?.matchedBy === "id"
      ? `按 bot id 匹配到 bot home：${displayHome(botHome)}`
      : `未按 bot id 匹配到 bot home，回退到同名目录：${displayHome(botHome)}`,
  );

  const previous = readManifest(skillRoot);
  const newPayload = payloadEntries(skillRoot);
  const newRels = new Set(newPayload.map((item) => item.rel));
  const plan = emptyPlan();
  for (const item of newPayload) classify(plan, item, previous?.files?.[item.rel], opts);
  const stale = [];
  for (const [rel, hash] of Object.entries(previous?.files ?? {})) {
    if (newRels.has(rel)) continue;
    const abs = path.join(skillRoot, ...rel.split("/"));
    if (!fs.existsSync(abs)) continue;
    let matches = false;
    try {
      matches = sha256(readText(abs)) === hash;
    } catch {
      matches = false;
    }
    stale.push({ path: abs, remove: matches });
  }

  const soulPath = path.join(botHome, "SOUL.md");
  const memoryPath = path.join(botHome, "MEMORY.md");
  let soulTemplateHash = null;
  let memoryTemplateHash = null;
  let soulAction = "skipped";
  let memoryAction = "skipped";
  let existingSoul = null;
  if (!skillsOnly) {
    existingSoul = fs.existsSync(soulPath) ? readText(soulPath) : null;
    const existingMemory = fs.existsSync(memoryPath) ? readText(memoryPath) : null;
    soulTemplateHash = sha256(templates.soulTemplate);
    memoryTemplateHash = sha256(templates.memoryTemplate);
    const soulShould = soulShouldWrite(existingSoul, previous?.soulHash, soulTemplateHash);
    const memoryShould = memoryShouldWrite(existingMemory, previous?.memoryHash, memoryTemplateHash, templates.memoryTemplate);
    soulAction = skeletonAction(existingSoul, soulShould, soulTemplateHash);
    memoryAction = skeletonAction(existingMemory, memoryShould, memoryTemplateHash);
  }
  const soulForced = forceSoul && soulAction === "preserved";
  const soulEffectiveAction = skillsOnly ? "skipped" : soulForced ? "write" : soulAction;

  reportPlan(plan, opts, {
    where: "Orca bot「" + bot.name + "」（" + target.label + "）",
    lines: [
      ...(skillsOnly ? ["范围：skills-only（只写 skill 包体与 manifest，跳过 SOUL / MEMORY / MCP）"] : []),
      ...(soulForced ? ["范围：force-soul（SOUL.md 即使判定保留也覆盖，写前备份旧文件；MEMORY.md 仍保护）"] : []),
      "bot home：" + displayHome(botHome),
      "skill 目录：" + displayHome(skillRoot),
    ],
  });
  if (stale.length) {
    bullet(
      "旧版过期文件：" +
        stale.filter((item) => item.remove).length +
        " 个将删（哈希一致）" +
        (stale.some((item) => !item.remove) ? "；" + stale.filter((item) => !item.remove).length + " 个改过的保留" : ""),
    );
  }
  const soulText = skillsOnly
    ? "SOUL.md：skills-only 跳过（由外部控制面维护）"
    : soulForced
      ? "SOUL.md：--force-soul 将覆盖现有内容（写前备份旧文件）"
      : soulAction === "preserved"
        ? "SOUL.md：已有内容且不是上次安装模板，保留用户内容"
        : soulAction === "unchanged"
          ? "SOUL.md：与模板一致（跳过）"
          : "SOUL.md：写入模板";
  const memoryText = skillsOnly
    ? "MEMORY.md：skills-only 跳过（由外部控制面维护）"
    : memoryAction === "preserved"
      ? "MEMORY.md：已有事实，保留现有内容"
      : memoryAction === "unchanged"
        ? "MEMORY.md：与种子模板一致（跳过）"
        : "MEMORY.md：写入种子模板";
  bullet(soulText);
  bullet(memoryText);
  if (!skillsOnly) {
    if (soulForced) botResult.warnings.push("--force-soul：将覆盖 SOUL.md（旧文件写前备份）");
    else if (soulAction === "preserved") botResult.warnings.push("SOUL.md 已改过，保留用户内容");
    if (memoryAction === "preserved") botResult.warnings.push("MEMORY.md 已有事实，保留现有内容");
  }

  // 先读 MCP 状态（只读）；skills-only 不读也不改 MCP。
  let toolsRead = null;
  let ownHas = false;
  let addArgs = null;
  let addDisplay = null;
  let mcpGuidance = null;
  if (!skillsOnly) {
    toolsRead = readBotTools(bot.name);
    if (toolsRead.ok) ownHas = toolsRead.own.has(ORCA_MCP_NAME);
    addArgs = ["bot", "tools", "add", "--source", mcpCommand.command, "--name", ORCA_MCP_NAME, "--bot", bot.name, "--json"];
    addDisplay = formatCommand("orca", addArgs);
    mcpGuidance = [
      `手工命令：${addDisplay}`,
      "备选：Orca → Bot settings › Tools → 打开 host MCP（让 bot 继承宿主 MCP）。",
    ].join("\n");
    if (!toolsRead.ok) {
      bullet("MCP：无法读取 bot tools：" + toolsRead.error);
    } else if (ownHas) {
      bullet("MCP：orca bot tools own 里已有 abap-atlas，跳过添加");
    } else {
      bullet("MCP：将执行 " + addDisplay);
    }
  } else {
    bullet("MCP：skills-only 跳过挂载（由外部控制面维护）");
  }

  if (opts.apply) {
    // 包体、SOUL、MEMORY。
    for (const item of stale) {
      if (item.remove && fs.existsSync(item.path)) fs.rmSync(item.path, { force: true });
    }
    let written = 0;
    for (const item of [...plan.copy, ...plan.overwrite]) {
      if (item.backup && fs.existsSync(item.to)) {
        const dest = backup(item.to);
        botResult.backups.push(dest);
        bullet("已备份 " + dest);
      }
      writeText(item.to, item.text);
      written += 1;
    }
    let soulRecord;
    let memoryRecord;
    let soulBackup = null;
    if (skillsOnly) {
      soulRecord = "skipped";
      memoryRecord = "skipped";
    } else {
      if (soulForced) {
        if (existingSoul !== null && existingSoul.trim()) {
          soulBackup = backup(soulPath);
          botResult.backups.push(soulBackup);
          bullet("已备份旧 SOUL：" + soulBackup);
        }
        writeText(soulPath, templates.soulTemplate);
        soulRecord = "written";
      } else {
        soulRecord =
          soulAction === "write" ? (writeText(soulPath, templates.soulTemplate), "written") : soulAction === "unchanged" ? "unchanged" : "preserved";
      }
      memoryRecord =
        memoryAction === "write"
          ? (writeText(memoryPath, templates.memoryTemplate), "written")
          : memoryAction === "unchanged"
            ? "unchanged"
            : "preserved";
    }
    botResult.written = written;
    botResult.soul = {
      path: soulPath,
      action: soulRecord,
      ...(soulForced ? { forced: true } : {}),
      ...(soulBackup ? { backup: soulBackup } : {}),
    };
    botResult.memory = { path: memoryPath, action: memoryRecord };
    botResult.actions.push(`payload:written:${written}`, `soul:${soulRecord}`, `memory:${memoryRecord}`);
    if (soulForced) botResult.actions.push("soul:forced");
    addStep(
      botResult,
      "payload",
      true,
      false,
      "已写入 " + written + " 个包体文件到 " + displayHome(skillRoot) + (plan.same.length ? "（" + plan.same.length + " 个已在位）" : ""),
    );
    if (stale.length) {
      addStep(
        botResult,
        "stale",
        true,
        false,
        "清理旧版过期文件 " + stale.filter((item) => item.remove).length + " 个" + (stale.some((item) => !item.remove) ? "，保留改过的 " + stale.filter((item) => !item.remove).length + " 个" : ""),
      );
      botResult.actions.push(`stale:removed:${stale.filter((item) => item.remove).length}`);
    }
    if (skillsOnly) {
      addStep(botResult, "soul", true, true, soulText, { path: soulPath, action: soulRecord });
      addStep(botResult, "memory", true, true, memoryText, { path: memoryPath, action: memoryRecord });
    } else {
      addStep(botResult, "soul", soulRecord !== "preserved", soulRecord === "preserved", soulText, {
        path: soulPath,
        action: soulRecord,
        ...(soulForced ? { forced: true, ...(soulBackup ? { backup: soulBackup } : {}) } : {}),
      });
      addStep(botResult, "memory", memoryRecord !== "preserved", memoryRecord === "preserved", memoryText, { path: memoryPath, action: memoryRecord });
    }

    // MCP 挂载。
    let mcpRecord;
    if (skillsOnly) {
      const preserved = previous?.mcp ?? {
        name: ORCA_MCP_NAME,
        status: "skipped",
        addedByInstaller: false,
        command: null,
        source: "skills-only",
      };
      mcpRecord = preserved;
      botResult.mcp = {
        name: ORCA_MCP_NAME,
        status: "skipped",
        addedByInstaller: preserved.addedByInstaller === true,
        command: preserved.command ?? null,
        source: preserved.source ?? "skills-only",
      };
      botResult.actions.push("mcp:skipped");
      addStep(botResult, "mcp", true, true, "skills-only：跳过 MCP 挂载");
    } else if (!toolsRead.ok) {
      const message = "读取 bot tools 失败：" + toolsRead.error;
      botResult.ok = false;
      addStep(botResult, "mcp", false, false, message, { guidance: mcpGuidance });
      mcpRecord = {
        name: ORCA_MCP_NAME,
        status: "failed",
        addedByInstaller: previous?.mcp?.addedByInstaller === true,
        command: mcpCommand.command,
        source: mcpCommand.source,
        configPath,
        error: message,
      };
      botResult.mcp = mcpRecord;
      botResult.actions.push("mcp:failed");
      bullet("MCP 失败：" + message);
      bullet(mcpGuidance);
    } else if (ownHas) {
      addStep(botResult, "mcp", true, true, "orca bot tools own 里已有 abap-atlas，跳过添加");
      mcpRecord = {
        name: ORCA_MCP_NAME,
        status: "existing",
        addedByInstaller: previous?.mcp?.addedByInstaller === true,
        command: previous?.mcp?.command ?? null,
        source: previous?.mcp?.source ?? "existing",
        configPath,
      };
      botResult.mcp = mcpRecord;
      botResult.actions.push("mcp:existing");
    } else {
      const res = runOrca(addArgs);
      const json = parseJsonOutput(res.stdout);
      const success = res.ok && json?.ok !== false;
      if (success) {
        addStep(botResult, "mcp", true, false, "已给 bot 挂上 abap-atlas MCP（orca bot tools add）", { command: addDisplay });
        mcpRecord = {
          name: ORCA_MCP_NAME,
          status: "added",
          addedByInstaller: true,
          command: mcpCommand.command,
          source: mcpCommand.source,
          configPath,
        };
        botResult.mcp = mcpRecord;
        botResult.actions.push("mcp:added");
        bullet("MCP：已添加 abap-atlas（" + mcpCommand.source + "）");
      } else {
        const message = "orca bot tools add 失败：" + describeFailure(res);
        botResult.ok = false;
        addStep(botResult, "mcp", false, false, message, { command: addDisplay, guidance: mcpGuidance });
        mcpRecord = {
          name: ORCA_MCP_NAME,
          status: "failed",
          addedByInstaller: previous?.mcp?.addedByInstaller === true,
          command: mcpCommand.command,
          source: mcpCommand.source,
          configPath,
          error: message,
        };
        botResult.mcp = mcpRecord;
        botResult.actions.push("mcp:failed");
        bullet("MCP 失败：" + message);
        bullet("包体与 SOUL/MEMORY 已保留；" + mcpGuidance);
      }
    }

    // 可选：--agent 显式传入时才改 bot 设置；skills-only 跳过。
    if (skillsOnly) {
      addStep(botResult, "bot-settings", true, true, "skills-only：不改 bot 默认 agent、不改 code-work");
    } else if (opts.agent) {
      const setArgs = ["bot", "set", "--bot", bot.name, "--agent", opts.agent, "--json"];
      const res = runOrca(setArgs);
      const json = parseJsonOutput(res.stdout);
      if (res.ok && json?.ok !== false) {
        addStep(botResult, "bot-settings", true, false, "已设置 bot 默认 agent：" + opts.agent, { command: formatCommand("orca", setArgs) });
        botResult.actions.push(`agent:${opts.agent}`);
      } else {
        const message = "orca bot set 失败：" + describeFailure(res);
        botResult.ok = false;
        addStep(botResult, "bot-settings", false, false, message, {
          command: formatCommand("orca", setArgs),
          guidance: "可在 Orca 的 bot 设置里手工改 agent，或重跑本命令并传 --agent。",
        });
        botResult.actions.push("agent:failed");
      }
    } else {
      addStep(botResult, "bot-settings", true, true, "未传 --agent：不改 bot 默认 agent、不改 code-work");
    }

    const manifest = {
      schemaVersion: SCHEMA_VERSION,
      pack: "abap-atlas-skill",
      version: VERSION,
      installedAt: new Date().toISOString(),
      mode: "orca",
      skillRoot,
      botId: bot.id ?? null,
      botName: bot.name,
      botRole: target.role,
      botHome,
      ...(skillsOnly ? { skillsOnly: true } : {}),
      soulHash: skillsOnly ? (previous?.soulHash ?? null) : soulRecord === "preserved" ? (previous?.soulHash ?? null) : soulTemplateHash,
      memoryHash: skillsOnly ? (previous?.memoryHash ?? null) : memoryRecord === "preserved" ? (previous?.memoryHash ?? null) : memoryTemplateHash,
      mcp: mcpRecord,
      files: {},
    };
    for (const item of newPayload) manifest.files[item.rel] = sha256(item.text);
    writeText(manifestFile(skillRoot), JSON.stringify(manifest, null, 2) + "\n");
    botResult.manifest = manifestFile(skillRoot);
    botResult.actions.push("manifest:written");
    addStep(botResult, "manifest", true, false, "安装记录：" + manifestFile(skillRoot));

    botResult.status = botResult.ok ? "installed" : "failed";
    out("");
    if (botResult.ok) bullet("已写入 " + written + " 处。安装记录：" + displayHome(manifestFile(skillRoot)));
    else bullet("安装未完全成功（见上面失败项）。安装记录：" + displayHome(manifestFile(skillRoot)));
    return botResult;
  }

  // 预演。
  botResult.soul = { path: soulPath, action: soulEffectiveAction, ...(soulForced ? { forced: true } : {}) };
  botResult.memory = { path: memoryPath, action: skillsOnly ? "skipped" : memoryAction };
  if (skillsOnly) {
    botResult.mcp = {
      name: ORCA_MCP_NAME,
      status: "skipped",
      addedByInstaller: previous?.mcp?.addedByInstaller === true,
      command: previous?.mcp?.command ?? null,
      source: previous?.mcp?.source ?? "skills-only",
    };
  } else {
    botResult.mcp = ownHas
      ? {
          name: ORCA_MCP_NAME,
          status: "existing",
          addedByInstaller: previous?.mcp?.addedByInstaller === true,
          command: previous?.mcp?.command ?? null,
          source: previous?.mcp?.source ?? "existing",
          configPath,
        }
      : {
          name: ORCA_MCP_NAME,
          status: "planned",
          addedByInstaller: false,
          command: mcpCommand.command,
          source: mcpCommand.source,
          configPath,
        };
  }
  addStep(botResult, "payload", true, true, "预演：将写 " + plan.copy.length + " 个包体文件（--apply 落盘）");
  addStep(botResult, "soul", true, true, soulText, soulForced ? { warning: true } : {});
  addStep(botResult, "memory", true, true, memoryText);
  if (skillsOnly) {
    addStep(botResult, "mcp", true, true, "skills-only：跳过 MCP 挂载");
    addStep(botResult, "bot-settings", true, true, "skills-only：不改 bot 默认 agent、不改 code-work");
    botResult.actions.push("payload:preview", "soul:skipped", "memory:skipped", "mcp:skipped");
  } else {
    if (!toolsRead.ok) {
      addStep(botResult, "mcp", true, true, "预演：无法读取 bot tools（" + toolsRead.error + "），--apply 时按失败处理", { warning: true });
      bullet("MCP：无法读取 bot tools（" + toolsRead.error + "）");
      botResult.actions.push("mcp:unreadable");
    } else if (ownHas) {
      addStep(botResult, "mcp", true, true, "预演：orca bot tools own 里已有 abap-atlas，将跳过添加");
      botResult.actions.push("mcp:existing");
    } else {
      addStep(botResult, "mcp", true, true, "预演：将执行 " + addDisplay, { command: addDisplay });
      botResult.actions.push("mcp:plan-add");
    }
    if (opts.agent) {
      const setArgs = ["bot", "set", "--bot", bot.name, "--agent", opts.agent, "--json"];
      addStep(botResult, "bot-settings", true, true, "预演：将执行 " + formatCommand("orca", setArgs), {
        command: formatCommand("orca", setArgs),
      });
      botResult.actions.push(`agent:plan:${opts.agent}`);
    } else {
      addStep(botResult, "bot-settings", true, true, "未传 --agent：不改 bot 默认 agent、不改 code-work");
    }
    botResult.actions.push("payload:preview", `soul:${soulEffectiveAction}`, `memory:${memoryAction}`);
    if (soulForced) botResult.actions.push("soul:forced");
  }
  addStep(botResult, "manifest", true, true, "预演：落盘后写安装记录");
  botResult.status = botResult.ok ? "preview" : "failed";
  out("");
  bullet("这是预演。确认无误后加 --apply 落盘。");
  return botResult;
}

function installOrca(opts) {
  const result = baseResult(opts, "install", {
    dryRun: !opts.apply,
    bots: [],
    missingBots: [],
    pending: [],
  });
  const pre = orcaPrecheck(result);
  if (!pre.ok) {
    emitResult(opts, result);
    return { code: 1, result };
  }
  const entries = orcaEntries(opts, pre.bots);
  const entry = entries[0];
  if (!entry || !entry.present) {
    failBotMissingForInstall(opts, result, entry);
    emitResult(opts, result);
    return { code: 1, result };
  }
  if (entry.homeMissing) {
    failBotHomeMissingForInstall(result, entry);
    emitResult(opts, result);
    return { code: 1, result };
  }
  let config = null;
  if (opts.skillsOnly) {
    result.mcpConfig = null;
    addStep(result, "sap-config", true, true, "skills-only：跳过 SAP 配置检查（不挂 MCP）");
  } else {
    const configCheck = checkOrcaConfig(opts, result);
    if (!configCheck.ok) {
      result.bots = [
        { name: entry.target.name, role: entry.target.role, label: entry.target.label, status: "skipped", ok: false, actions: ["sap-config-missing"], steps: [], warnings: [] },
      ];
      if (!state.json) out("未写任何文件。");
      emitResult(opts, result);
      return { code: 1, result };
    }
    config = configCheck.config;
  }
  let templates = null;
  if (!opts.skillsOnly) {
    const loaded = loadOrcaTemplates(entry.target, result);
    if (!loaded.ok) {
      result.bots = [
        { name: entry.target.name, role: entry.target.role, label: entry.target.label, status: "skipped", ok: false, actions: ["templates-missing"], steps: [], warnings: [] },
      ];
      emitResult(opts, result);
      return { code: 1, result };
    }
    templates = loaded;
  }

  const mcpCommand = opts.skillsOnly ? null : buildMcpCommand(opts, config);
  const botResult = installOrcaBot(opts, entry, templates, mcpCommand, config?.path ?? null);
  result.bots = [botResult];
  result.steps = [
    ...result.steps,
    ...(botResult.steps ?? []).map((step) => ({ ...step, bot: botResult.name })),
  ];
  result.ok = result.ok && botResult.ok !== false;
  result.missingBots = [];
  result.pending = [];
  result.written = botResult.written ?? 0;
  result.backups = botResult.backups ?? [];
  result.warnings = [...new Set([...result.warnings, ...(botResult.warnings ?? [])])];
  result.bot = botResult.name;
  result.botId = botResult.botId ?? null;
  result.botHome = botResult.botHome ?? null;
  result.botHomeMatch = botResult.botHomeMatch ?? null;
  result.skillRoot = botResult.skillRoot ?? null;
  result.manifest = botResult.manifest ?? null;
  result.soul = botResult.soul;
  result.memory = botResult.memory;
  result.mcp = botResult.mcp;
  if (botResult.error) result.error = botResult.error;
  if (!state.json) {
    out("");
    bullet(
      opts.skillsOnly
        ? "下一步：abap-atlas-skill doctor --orca；skills-only 只写了 skill 包体，SOUL / MEMORY / MCP 由外部控制面维护。"
        : "下一步：abap-atlas-skill doctor --orca；在 Orca 里给该 bot 发一条 ABAP 请求验证。",
    );
  }
  emitResult(opts, result);
  return { code: result.ok ? 0 : 1, result };
}

// ── Orca uninstall ────────────────────────────────────────────────────────

function uninstallOrcaBot(opts, entry) {
  const { target, bot, botHome } = entry;
  const skillRoot = path.join(botHome, "skills", SKILL_NAME);
  const botResult = {
    name: bot.name,
    role: target.role,
    label: target.label,
    status: "preview",
    ok: true,
    actions: [],
    botId: bot.id ?? null,
    botHome,
    botHomeMatch: entry.homeMatch?.matchedBy ?? null,
    skillRoot,
    soulPath: path.join(botHome, "SOUL.md"),
    memoryPath: path.join(botHome, "MEMORY.md"),
    removed: [],
    kept: [],
    trimmedBlocks: [],
    mcpRemoved: false,
    mcpAddedByInstaller: false,
    soulPreserved: true,
    memoryPreserved: true,
    steps: [],
    warnings: [],
  };
  addStep(botResult, "bot", true, false, `找到 bot「${bot.name}」${bot.id ? `（id ${bot.id}）` : ""}`);
  addStep(
    botResult,
    "bot-home",
    true,
    false,
    entry.homeMatch?.matchedBy === "id"
      ? `按 bot id 匹配到 bot home：${displayHome(botHome)}`
      : `未按 bot id 匹配到 bot home，回退到同名目录：${displayHome(botHome)}`,
  );

  out("abap-atlas-skill 卸载（Orca bot「" + bot.name + "」（" + target.label + "））");
  out("");
  bullet("bot home：" + displayHome(botHome));
  bullet("skill 目录：" + displayHome(skillRoot));

  const manifest = readManifest(skillRoot);
  if (!manifest) {
    const message = "没有 Orca 安装记录（找了 " + displayHome(manifestFile(skillRoot)) + "），没法确认哪些文件是本包写的。";
    addStep(botResult, "manifest", false, false, message);
    botResult.actions.push("manifest:missing");
    if (opts.botSet) {
      botResult.ok = false;
      botResult.status = "failed";
      botResult.error = { message };
      if (!state.json) humanFailure(message);
    } else {
      botResult.status = "not-installed";
      botResult.warnings.push(message);
    }
    return botResult;
  }
  addStep(botResult, "manifest", true, false, "安装记录：" + displayHome(manifestFile(skillRoot)) + "（v" + manifest.version + "）");

  const toRemove = [];
  const kept = [];
  for (const [rel, hash] of Object.entries(manifest.files ?? {})) {
    const abs = path.join(skillRoot, ...rel.split("/"));
    if (!fs.existsSync(abs)) continue;
    try {
      if (sha256(readText(abs)) === hash) toRemove.push(abs);
      else kept.push(abs);
    } catch {
      kept.push(abs);
    }
  }
  bullet("将删除：" + toRemove.length + " 个 skill 文件（哈希与记录一致）");
  if (kept.length) {
    bullet("已改过、保留：" + kept.length + " 个 —— " + kept.slice(0, 8).map(displayHome).join(", ") + (kept.length > 8 ? " …" : ""));
  }
  const addedByInstaller = manifest.mcp?.addedByInstaller === true;
  const rmArgs = ["bot", "tools", "rm", ORCA_MCP_NAME, "--bot", bot.name, "--json"];
  if (addedByInstaller) {
    bullet("MCP：manifest 记录 abap-atlas 由本安装器添加，将执行 " + formatCommand("orca", rmArgs));
  } else {
    bullet("MCP：不是本安装器添加的（或未记录），保留不动");
  }
  bullet("SOUL.md / MEMORY.md：默认保留");
  botResult.mcpAddedByInstaller = addedByInstaller;

  if (!opts.apply) {
    addStep(botResult, "files", true, true, "预演：将删除 " + toRemove.length + " 个 skill 文件");
    addStep(botResult, "mcp", true, true, addedByInstaller ? "预演：将执行 " + formatCommand("orca", rmArgs) : "不是本安装器添加的，跳过");
    addStep(botResult, "manifest", true, true, "预演：落盘后删除安装记录");
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    botResult.removed = toRemove;
    botResult.kept = kept;
    botResult.status = botResult.ok ? "preview" : "failed";
    botResult.actions.push(
      `files:plan-remove:${toRemove.length}`,
      `files:keep:${kept.length}`,
      addedByInstaller ? "mcp:plan-remove" : "mcp:preserve",
      "manifest:plan-clear",
    );
    return botResult;
  }

  for (const abs of toRemove) {
    try {
      fs.rmSync(abs, { force: true });
    } catch {
      // 删不掉的文件留给用户。
    }
  }
  botResult.removed = toRemove;
  botResult.kept = kept;
  addStep(botResult, "files", true, false, "已删除 " + toRemove.length + " 个 skill 文件");
  botResult.actions.push(`files:removed:${toRemove.length}`, `files:keep:${kept.length}`);
  bullet("SOUL.md / MEMORY.md 保留：" + displayHome(botResult.soulPath) + " · " + displayHome(botResult.memoryPath));

  let mcpOk = true;
  if (addedByInstaller) {
    const res = runOrca(rmArgs);
    const json = parseJsonOutput(res.stdout);
    mcpOk = res.ok && json?.ok !== false;
    if (mcpOk) {
      botResult.mcpRemoved = true;
      addStep(botResult, "mcp", true, false, "已从 bot 移除 abap-atlas MCP（orca bot tools rm）");
      bullet("MCP：已移除 abap-atlas");
      botResult.actions.push("mcp:removed");
    } else {
      botResult.ok = false;
      const message = "orca bot tools rm 失败：" + describeFailure(res);
      addStep(botResult, "mcp", false, false, message, {
        command: formatCommand("orca", rmArgs),
        guidance: "手工清理：orca bot tools rm abap-atlas --bot " + quoteArg(bot.name) + " --json",
      });
      bullet("MCP 移除失败：" + message);
      bullet("手工清理：orca bot tools rm abap-atlas --bot " + quoteArg(bot.name) + " --json");
      botResult.error = { message };
      botResult.actions.push("mcp:failed");
    }
  } else {
    addStep(botResult, "mcp", true, true, "MCP 不是本安装器添加的，保留不动");
    botResult.actions.push("mcp:preserved");
  }

  if (mcpOk) {
    fs.rmSync(manifestFile(skillRoot), { force: true });
    addStep(botResult, "manifest", true, false, "安装记录已清");
    botResult.actions.push("manifest:cleared");
  } else {
    addStep(botResult, "manifest", true, true, "MCP 移除失败，安装记录保留以便重试卸载");
    botResult.actions.push("manifest:kept");
  }
  const stops = new Set([path.resolve(botHome)]);
  for (const abs of toRemove) pruneEmptyChain(abs, stops);
  if (mcpOk) pruneEmptyChain(manifestFile(skillRoot), stops);
  // 不删 bot home 本身；只清空的 skills/abap-atlas（以及空的 skills 目录）。
  if (fs.existsSync(skillRoot) && fs.readdirSync(skillRoot).length === 0) fs.rmdirSync(skillRoot);
  const skillsDir = path.join(botHome, "skills");
  if (fs.existsSync(skillsDir) && fs.readdirSync(skillsDir).length === 0 && !pathsEqual(skillsDir, botHome)) {
    try {
      fs.rmdirSync(skillsDir);
    } catch {
      // 收不掉不影响结果。
    }
  }
  out("");
  bullet("已删除 " + toRemove.length + " 个 skill 文件；SOUL.md / MEMORY.md 与 bot 目录保留。");
  botResult.status = botResult.ok ? "removed" : "failed";
  return botResult;
}

function uninstallOrca(opts) {
  const result = baseResult(opts, "uninstall", {
    dryRun: !opts.apply,
    bots: [],
    missingBots: [],
    pending: [],
    removed: [],
    kept: [],
  });
  const pre = orcaPrecheck(result);
  if (!pre.ok) {
    emitResult(opts, result);
    return { code: 1, result };
  }
  const entries = orcaEntries(opts, pre.bots);
  const entry = entries[0];
  if (!entry || !entry.present) {
    const target = entry ? entry.target : orcaTargets(opts)[0];
    const guidance = botGuidance(target, { lead: `未在 Orca 中找到 bot「${target.name}」。本命令没有写任何文件。` });
    result.ok = false;
    result.error = { message: `未找到 bot「${target.name}」`, guidance };
    result.bots = [createMissingBotResult(target)];
    result.missingBots = [
      {
        name: target.name,
        role: target.role,
        label: target.label,
        createCommand: createCommandFor(target),
      },
    ];
    result.pending = result.missingBots;
    addStep(result, "bot", false, false, `未找到 bot「${target.name}」，未写任何文件`, { guidance });
    if (!state.json) {
      humanFailure(`未找到 bot「${target.name}」，未写任何文件。`);
      out(guidance);
    }
    emitResult(opts, result);
    return { code: 1, result };
  }
  if (entry.homeMissing) {
    const guidance = homeMissingGuidance(entry);
    const message = "找不到 bot home，未写任何文件";
    const failed = {
      name: entry.target.name,
      role: entry.target.role,
      label: entry.target.label,
      status: "failed",
      ok: false,
      actions: ["bot-home-missing"],
      botId: entry.bot.id ?? null,
      botHome: entry.botHome,
      error: { message, guidance },
      guidance,
      steps: [{ step: "bot-home", ok: false, skipped: false, message, guidance }],
      warnings: [],
    };
    if (!state.json) {
      humanFailure(`bot「${entry.target.name}」${message}。`);
      out(guidance);
    }
    result.bots = [failed];
    result.ok = false;
    result.missingBots = [];
    result.pending = [];
    addStep(result, "bot-home", false, false, message, { guidance });
    emitResult(opts, result);
    return { code: 1, result };
  }
  const b = uninstallOrcaBot(opts, entry);
  result.bots = [b];
  result.steps = [
    ...result.steps,
    ...(b.steps ?? []).map((step) => ({ ...step, bot: b.name })),
  ];
  result.removed = b.removed ?? [];
  result.kept = b.kept ?? [];
  result.ok = result.ok && b.ok !== false;
  result.missingBots = [];
  result.pending = [];
  result.bot = b.name;
  result.botId = b.botId ?? null;
  result.botHome = b.botHome ?? null;
  result.botHomeMatch = b.botHomeMatch ?? null;
  result.skillRoot = b.skillRoot ?? null;
  result.soulPath = b.soulPath ?? null;
  result.memoryPath = b.memoryPath ?? null;
  result.trimmedBlocks = b.trimmedBlocks ?? [];
  result.mcpRemoved = b.mcpRemoved === true;
  result.mcpAddedByInstaller = b.mcpAddedByInstaller === true;
  result.soulPreserved = b.soulPreserved !== false;
  result.memoryPreserved = b.memoryPreserved !== false;
  if (b.error) result.error = b.error;
  emitResult(opts, result);
  return { code: result.ok ? 0 : 1, result };
}

// ── Orca doctor ───────────────────────────────────────────────────────────

function rowStep(row, botName) {
  return {
    step: row.label,
    ok: row.level !== "fail",
    skipped: row.level === "warn",
    message: row.detail,
    ...(botName ? { bot: botName } : {}),
  };
}

function doctorOrcaBot(entry, bots) {
  const { target, bot } = entry;
  const botRows = [];
  const botResult = {
    name: target.name,
    role: target.role,
    label: target.label,
    status: "ok",
    ok: true,
    actions: [],
    rows: botRows,
    steps: [],
    warnings: [],
  };
  if (!entry.present) {
    rowCheck(botRows, false, "bot", `未找到 bot「${target.name}」—— 按 install --orca 的指引创建`);
    botResult.ok = false;
    botResult.status = "missing";
    botResult.createCommand = createCommandFor(target);
    botResult.guidance = botGuidance(target, { lead: `未找到 bot「${target.name}」。` });
    botResult.actions.push("create-bot");
    botResult.steps = botRows.map((row) => rowStep(row));
    return { botResult };
  }
  botResult.botId = bot.id ?? null;
  botResult.botHome = entry.botHome;
  botResult.botHomeMatch = entry.homeMatch?.matchedBy ?? null;
  rowCheck(botRows, true, "bot", `「${bot.name}」${bot.id ? "（id " + bot.id + "）" : ""}`);
  if (!botHomeExists(entry.botHome)) {
    rowCheck(botRows, false, "bot home", "未找到：" + displayHome(entry.botHome));
    botResult.ok = false;
    botResult.status = "failed";
    botResult.actions.push("bot-home-missing");
    botResult.steps = botRows.map((row) => rowStep(row));
    return { botResult };
  }
  rowCheck(botRows, true, "bot home", displayHome(entry.botHome) + (entry.homeMatch?.matchedBy === "id" ? "（按 bot id 匹配）" : "（回退同名目录）"));
  const skillRoot = path.join(entry.botHome, "skills", SKILL_NAME);
  botResult.skillRoot = skillRoot;
  botResult.soulPath = path.join(entry.botHome, "SOUL.md");
  botResult.memoryPath = path.join(entry.botHome, "MEMORY.md");
  rowCheck(botRows, fs.existsSync(skillRoot) && fs.existsSync(path.join(skillRoot, "SKILL.md")), "bot skill", displayHome(skillRoot));
  const manifest = readManifest(skillRoot);
  if (!manifest) {
    rowCheck(botRows, false, "安装记录", "未安装 Orca 模式：先跑 install --orca --apply");
  } else {
    botResult.manifest = manifestFile(skillRoot);
    rowCheck(botRows, true, "安装记录", displayHome(manifestFile(skillRoot)) + "（v" + manifest.version + "）");
    if (manifest.mode && manifest.mode !== "orca") {
      rowCheck(botRows, false, "安装模式", "manifest.mode=" + manifest.mode + "，不是 orca");
    } else {
      rowCheck(
        botRows,
        true,
        "安装模式",
        "orca · botId " + (manifest.botId ?? "未记录") + " · botRole " + (manifest.botRole ?? "未记录") + (manifest.skillsOnly === true ? " · skillsOnly" : ""),
      );
    }
    if (manifest.botRole && manifest.botRole !== target.role) {
      rowCheck(botRows, false, "bot 角色", `manifest.botRole=${manifest.botRole}，角色应为 ${target.role}`);
    }
    integrityRows(botRows, manifest, skillRoot, displayHome);
  }
  const skillsOnly = manifest?.skillsOnly === true;
  if (skillsOnly) {
    rowCheck(botRows, true, "SOUL.md", "skills-only 安装：跳过检查（由外部控制面维护）");
    rowCheck(botRows, true, "MEMORY.md", "skills-only 安装：跳过检查（由外部控制面维护）");
    rowCheck(botRows, true, "abap-atlas MCP", "skills-only 安装：跳过检查（不挂 MCP）");
    rowCheck(botRows, true, "配置文件", "skills-only 安装：跳过检查（不挂 MCP）");
  } else {
    rowCheck(botRows, fs.existsSync(botResult.soulPath), "SOUL.md", fs.existsSync(botResult.soulPath) ? displayHome(botResult.soulPath) : "不存在（install --orca --apply 会按条件写模板）", { warnOnly: true });
    rowCheck(botRows, fs.existsSync(botResult.memoryPath), "MEMORY.md", fs.existsSync(botResult.memoryPath) ? displayHome(botResult.memoryPath) : "不存在（install --orca --apply 会按条件写种子）", { warnOnly: true });

    const toolsRead = readBotTools(bot.name);
    if (!toolsRead.ok) {
      rowCheck(botRows, false, "abap-atlas MCP", "读取 bot tools 失败：" + toolsRead.error);
    } else if (toolsRead.own.has(ORCA_MCP_NAME)) {
      rowCheck(botRows, true, "abap-atlas MCP", "orca bot tools own 已包含 abap-atlas");
    } else if (toolsRead.hostMcpServers) {
      rowCheck(botRows, true, "abap-atlas MCP", "host MCP 已开启（own 未列 abap-atlas，以宿主配置为准）", { warnOnly: true });
    } else {
      rowCheck(botRows, false, "abap-atlas MCP", "own 与 host 都没有 abap-atlas —— 重跑 install --orca --apply 或 Bot settings › Tools");
    }

    const config = manifest?.mcp?.configPath
      ? { path: manifest.mcp.configPath, exists: fs.existsSync(manifest.mcp.configPath), source: "manifest" }
      : resolveSapConfig({ sapConfig: null });
    botResult.config = { path: config.path, exists: config.exists, source: config.source };
    if (config.exists) {
      rowCheck(botRows, true, "配置文件", displayHome(config.path) + "（只检查存在性）");
    } else {
      rowCheck(botRows, false, "配置文件", "不存在：" + displayHome(config.path) + "（--require-sap-config 可严格要求）", { warnOnly: true });
    }
  }
  const fails = botRows.filter((row) => row.level === "fail").length;
  const warns = botRows.filter((row) => row.level === "warn").length;
  botResult.ok = fails === 0;
  botResult.status = fails ? "failed" : warns ? "warning" : "ok";
  botResult.actions.push(fails ? "fix" : warns ? "review-warnings" : "verified");
  botResult.steps = botRows.map((row) => rowStep(row));
  return { botResult };
}

function printDoctorSummary(rows) {
  const bad = rows.filter((row) => row.level === "fail").length;
  const warns = rows.filter((row) => row.level === "warn").length;
  if (bad === 0) out(warns === 0 ? "OK 全部就位" : "OK 包体就位；" + warns + " 项与你环境有关，需自己确认");
  else out(bad + " 项需要处理" + (warns ? "，另有 " + warns + " 项提醒" : ""));
}

function printDoctorRowsOrca(rows, title, extra = []) {
  out(title);
  out("");
  for (const line of extra) bullet(line);
  if (extra.length) out("");
  const mark = { ok: "✓ ", warn: "! ", fail: "✗ " };
  for (const row of rows) bullet(mark[row.level] + row.label.padEnd(18, " ") + row.detail);
  out("");
  printDoctorSummary(rows);
}

function doctorOrca(opts) {
  const result = baseResult(opts, "doctor", { dryRun: null, bots: [], rows: [], pending: [], missingBots: [] });
  const rows = result.rows;
  const major = Number(process.versions.node.split(".")[0]);
  rowCheck(rows, major >= 22, "Node.js ≥ 22", "当前 " + process.versions.node);

  const listRes = runOrca(["bot", "list", "--json"]);
  const listJson = parseJsonOutput(listRes.stdout);
  const bots = listJson?.result?.bots ?? listJson?.bots;
  if (!listRes.ok || listJson?.ok === false || !Array.isArray(bots)) {
    rowCheck(rows, false, "orca CLI", "orca bot list --json 不可读：" + describeFailure(listRes));
    result.ok = rows.every((row) => row.level !== "fail");
    result.steps = rows.map((row) => rowStep(row));
    if (!opts.json) printDoctorRowsOrca(rows, "abap-atlas-skill doctor --orca" + (opts.botSet ? " --bot " + opts.bot : ""));
    emitResult(opts, result);
    return { code: result.ok ? 0 : 1, result };
  }
  rowCheck(rows, true, "orca CLI", "orca bot list --json 可读（" + bots.length + " 个 bot）");
  const entries = orcaEntries(opts, bots);
  const entry = entries[0];
  const { botResult } = doctorOrcaBot(entry, bots);
  const pending = [];
  if (botResult.status === "missing") {
    pending.push({
      name: botResult.name,
      role: botResult.role,
      label: botResult.label,
      createCommand: botResult.createCommand,
      guidance: botResult.guidance,
    });
  }
  result.bots = [botResult];
  result.pending = pending;
  result.missingBots = pending;
  result.rows = [...rows, ...botResult.rows];
  result.bot = botResult.name;
  result.botId = botResult.botId ?? null;
  result.botHome = botResult.botHome ?? null;
  result.botHomeMatch = botResult.botHomeMatch ?? null;
  result.skillRoot = botResult.skillRoot ?? null;
  result.manifest = botResult.manifest;
  result.ok = result.rows.every((row) => row.level !== "fail");
  result.steps = result.rows.map((row) => rowStep(row, row.bot));
  if (!opts.json) {
    const extra = ["bot：" + botResult.name + (botResult.botId ? "（id " + botResult.botId + "）" : "")];
    if (botResult.botHome) extra.push("bot home：" + displayHome(botResult.botHome));
    if (botResult.skillRoot) extra.push("skill 目录：" + displayHome(botResult.skillRoot));
    printDoctorRowsOrca(result.rows, "abap-atlas-skill doctor --orca" + (opts.botSet ? " --bot " + opts.bot : ""), extra);
    if (pending.length) {
      out("");
      out(botGuidance(entry.target, { lead: `未找到 bot「${entry.target.name}」，按下面方式创建后重跑：` }));
    }
  }
  emitResult(opts, result);
  return { code: result.ok ? 0 : 1, result };
}
// ── list / help ───────────────────────────────────────────────────────────

function rootState(skillRoot) {
  const manifest = readManifest(skillRoot);
  if (manifest) return { state: "已安装", version: manifest.version ?? null, mode: manifest.mode ?? null };
  if (fs.existsSync(path.join(skillRoot, "SKILL.md"))) return { state: "有入口无安装记录", version: null, mode: null };
  return { state: "未安装", version: null, mode: null };
}

function listCommand(opts) {
  const root = process.cwd();
  const workspaceRoot = path.join(root, ".agents", "skills", SKILL_NAME);
  const userRoot = path.join(os.homedir(), ".agents", "skills", SKILL_NAME);
  const workspace = { path: workspaceRoot, ...rootState(workspaceRoot) };
  const user = { path: userRoot, ...rootState(userRoot) };
  const result = baseResult(opts, "list", { workspace, user });
  result.ok = true;
  out("abap-atlas-skill " + VERSION);
  out("");
  out("工作区（当前目录）：");
  bullet(displayHome(workspaceRoot) + "（" + workspace.state + (workspace.version ? " v" + workspace.version : "") + "）");
  out("用户级：");
  bullet(displayHome(userRoot) + "（" + user.state + (user.version ? " v" + user.version : "") + "）");
  out("Orca ADE：单个开发 bot abap-atlas（--bot <名称> 可指定单 bot 名）—— install --orca / uninstall --orca / doctor --orca（写该 bot home 的 skills/abap-atlas）");
  out("Orca bot 说明：按 <bot home>/SOUL.md → skills/abap-atlas/SKILL.md 工作；大任务 / 并行任务可用 Orca worker（orca orchestration worker-start ...）按需协助，无常驻协作 bot；文件夹 / 群聊由 owner 在 Orca UI 管理。");
  emitResult(opts, result);
  return { code: 0, result };
}

function helpLines() {
  return [
    "abap-atlas-skill " + VERSION,
    "",
    "用法：",
    "  abap-atlas-skill install [--target 目录] [--apply] [--force] [--json]",
    "  abap-atlas-skill install --user [--apply] [--force] [--json]",
    "  abap-atlas-skill uninstall [--target 目录] [--apply] [--json]",
    "  abap-atlas-skill uninstall --user [--apply] [--json]",
    "  abap-atlas-skill doctor [--target 目录 | --user] [--json]",
    "  abap-atlas-skill list [--json]",
    "  abap-atlas-skill install --orca [--bot 名称] [--agent id] [--sap-config 路径]",
    '                                  [--mcp-command "命令"] [--require-sap-config] [--apply] [--force] [--json]',
    "  abap-atlas-skill install --orca --skills-only [--bot 名称] [--apply] [--force] [--json]",
    "  abap-atlas-skill install --orca --force-soul [--bot 名称] [--apply] [--force] [--json]",
    "  abap-atlas-skill uninstall --orca [--bot 名称] [--apply] [--json]",
    "  abap-atlas-skill doctor --orca [--bot 名称] [--json]",
    "",
    "普通 IDE 模式（唯一安装根）：",
    "  工作区  <target>/.agents/skills/abap-atlas/   （默认 <target> = 当前目录）",
    "  用户级  ~/.agents/skills/abap-atlas/         （--user）",
    "  旧版 .github/skills、.claude/skills、~/.copilot/skills、~/.claude/skills、",
    "  ~/.agents/skills 的旧安装按旧 manifest 哈希清理；改过的保留并提示。",
    "",
    "Orca ADE 模式（--orca，与 --target / --user 互斥）：",
    "  默认目标 = 单个开发 bot abap-atlas；传 --bot <名称> 只针对该单个 bot（缺失时按该名字给创建指引）。",
    "  大任务 / 并行任务可用 Orca worker（orca orchestration worker-start ...）按需协助，没有常驻协作 bot；",
    "  Bots 文件夹与群聊由 owner 在 Orca UI 管理（单 bot 归属即可）；",
    "  install --orca 只写 bot home 文件 / MCP / 设置，不改文件夹、群聊或成员关系。",
    "  --skills-only：只写 skill 包体与 manifest，跳过 SOUL / MEMORY / MCP / 配置检查与 bot 设置；",
    "  可与 --bot <名称> 配合（给 SOUL/MEMORY 由外部控制面维护的角色 bot 装 skill）；",
    "  与 --agent / --sap-config / --mcp-command / --require-sap-config 互斥。",
    "  --force-soul：仅 install --orca；SOUL.md 即使判定 preserved 也覆盖为 bot 模板（用于刷新单 bot SOUL），",
    "  写前把旧 SOUL 备份为 <文件名>.<时间戳>.bak 并记入结果；MEMORY.md 仍保护不覆盖；",
    "  预演会显示将覆盖并 warning；与 --skills-only 互斥。",
    "  bot 缺失 → 零写入非零退出并给单个 Create bot 指引与卡片命令。",
    "  bot home：包体装到 <bot home>/skills/abap-atlas/，manifest 记 botId/botName/botRole/mode/mcp；",
    "  写 SOUL.md（orca/SOUL.md）与 MEMORY.md（orca/MEMORY.md）；",
    "  SOUL.md 只在不存在/为空/等于上次安装模板时写；MEMORY.md 只在不存在/为空/模板头时写种子；",
    "  按 orca bot tools own 决定是否 orca bot tools add --source <命令> --name abap-atlas；",
    "  默认不改 bot 设置与 code-work，只有显式传 --agent 才调用 orca bot set。",
    "  配置文件只检查存在性（默认候选 ~/.abap-atlas/config.jsonc、./abap-atlas.config.jsonc），",
    "  缺失给警告；--require-sap-config 时缺失直接失败且零写入。",
    "",
    "默认预演，落盘要 --apply；--json 时 stdout 只有 JSON。",
    "冲突策略：内容相同跳过；未改旧版升级；本地改过保留（--force 先备份 <文件名>.<时间戳>.bak 再覆盖）；",
    "外来同名文件默认不动。",
    "不写任何钩子：确定性拦截由 abap-atlas MCP 负责。",
  ];
}

function helpCommand(opts) {
  const lines = helpLines();
  const result = baseResult(opts, "help", { ok: true, usage: lines });
  for (const line of lines) out(line);
  emitResult(opts, result);
  return { code: 0, result };
}

// ── 入口 ──────────────────────────────────────────────────────────────────

function main() {
  const argv = process.argv.slice(2);
  const wantsJson = argv.includes("--json");
  plan: {
    // 先判命令，再解析参数（help 不带子命令参数）。
    const first = argv[0];
    const command = !first || first.startsWith("-") ? "help" : first;
    if (!["install", "uninstall", "doctor", "list", "help", "--help", "-h"].includes(command)) {
      const message = "未知命令：" + command;
      if (wantsJson) {
        process.stdout.write(
          JSON.stringify({ ok: false, command, error: { message }, steps: [{ step: "args", ok: false, skipped: false, message }], warnings: [] }, null, 2) + "\n",
        );
      } else {
        humanFailure(message);
        helpCommand({ json: false });
      }
      process.exitCode = 1;
      break plan;
    }
    const normalizedCommand = command === "--help" || command === "-h" ? "help" : command;
    const rest = normalizedCommand === "help" ? [] : argv.slice(1);
    if (normalizedCommand === "help") {
      // 允许 help --json。
      state.json = wantsJson;
      if (wantsJson) helpCommand({ json: true });
      else {
        const lines = helpLines();
        for (const line of lines) out(line);
      }
      process.exitCode = 0;
      break plan;
    }
    let opts;
    try {
      opts = parseArgs(normalizedCommand, rest);
    } catch (error) {
      const message = String(error?.message ?? error);
      if (wantsJson) {
        process.stdout.write(
          JSON.stringify({ ok: false, command: normalizedCommand, error: { message }, steps: [{ step: "args", ok: false, skipped: false, message }], warnings: [] }, null, 2) + "\n",
        );
      } else {
        humanFailure(message);
        out("");
        for (const line of helpLines()) out(line);
      }
      process.exitCode = 1;
      break plan;
    }
    if (opts.help) {
      state.json = opts.json;
      const lines = helpLines();
      if (opts.json) {
        process.stdout.write(JSON.stringify({ ok: true, command: "help", version: VERSION, usage: lines }, null, 2) + "\n");
      } else {
        for (const line of lines) out(line);
      }
      process.exitCode = 0;
      break plan;
    }
    state.json = Boolean(opts.json);
    try {
      let outcome;
      if (opts.command === "install") outcome = opts.orca ? installOrca(opts) : installNormal(opts);
      else if (opts.command === "uninstall") outcome = opts.orca ? uninstallOrca(opts) : uninstallNormal(opts);
      else if (opts.command === "doctor") outcome = opts.orca ? doctorOrca(opts) : doctorNormal(opts);
      else if (opts.command === "list") outcome = listCommand(opts);
      else outcome = helpCommand(opts);
      process.exitCode = outcome.code ?? 0;
    } catch (error) {
      const message = String(error?.stack ?? error?.message ?? error);
      if (opts.json) {
        process.stdout.write(
          JSON.stringify({ ok: false, command: opts.command, mode: opts.orca ? "orca" : opts.user ? "user" : "workspace", version: VERSION, error: { message }, steps: [{ step: "fatal", ok: false, skipped: false, message }], warnings: [] }, null, 2) + "\n",
        );
      } else {
        humanFailure(message);
      }
      process.exitCode = 1;
    }
  }
}

main();
