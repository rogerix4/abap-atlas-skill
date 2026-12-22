#!/usr/bin/env node
// abap-atlas-skill —— 安装 / 卸载 / 自检。
// 只做本地文件编排：不联网、不碰 SAP、不读任何凭据。
//
// 装出来只有两样东西：
//
//   1) 一个 skill 目录 —— 包体全在里面，按下面的方式细分：
//        工作区  <target>/.agents/skills/abap-atlas/
//        用户级  ~/.agents/skills/abap-atlas/
//          SKILL.md              唯一入口：路由到块地图与卡片
//          cards/<名>/SKILL.md   任务卡
//          knowledge/ contracts/ templates/ config/ tools/
//          VERSION               包版本
//          .manifest.json        安装记录（哈希表，卸载与自检按它走）
//
//   2) 一个 agent 文件（--for 含 copilot 时才装）—— 只有选中它，本包才会进会话：
//        工作区  <target>/.github/agents/abap-atlas.agent.md
//        用户级  VS Code 的 User/prompts/abap-atlas.agent.md
//
// 默认**不**写 copilot-instructions.md / CLAUDE.md / AGENTS.md / GEMINI.md / .cursor/rules：
// 那些文件一装就全局生效，会把本包带进每一个会话。要它们加 --client（见 help）。
// 本包不带钩子：确定性拦截由 abap-atlas MCP 的工具校验负责，本包只放规则、卡片与知识。

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { walk, readText, writeText, sha256, PACK } from "../tools/lib.mjs";

const VERSION = readText(path.join(PACK, "VERSION")).trim();

const SKILL_NAME = "abap-atlas";
const MANIFEST_NAME = ".manifest.json";
// 旧版把包体铺在 `.github/` 下，升级时按这份清单收尾。
const PACKAGE_DIR_LEGACY = ".github";
const BEGIN = "<!-- abap-atlas-skill:begin -->";
const END = "<!-- abap-atlas-skill:end -->";

// agent 名与文件名一致；旧版叫 abap-developer，与 SAP 扩展自带的 agent 同名。
const AGENT_NAME = "abap-atlas";
const AGENT_SOURCE = "agents/abap-atlas.agent.md";
const LEGACY_AGENT = "agents/abap-developer.agent.md";

// 包体：这些目录与文件整体落到 skill 目录里，相对路径照旧。
const PAYLOAD_DIRS = ["cards", "config", "contracts", "knowledge", "templates", "tools"];
const PAYLOAD_FILES = ["SKILL.md", "VERSION"];

// 可选入口：默认一个都不写。它们是「一装就全局生效」的指令文件。
const CLIENTS = {
  copilot: {
    label: "GitHub Copilot / VS Code",
    source: "entry/copilot-instructions.md",
    target: ".github/copilot-instructions.md",
    kind: "whole",
  },
  claude: { label: "Claude Code", source: "entry/claude.md.block", target: "CLAUDE.md", kind: "block" },
  cursor: { label: "Cursor", source: "entry/cursor.mdc", target: ".cursor/rules/abap-atlas.mdc", kind: "whole" },
  "agents-md": {
    label: "Codex / 任何读 AGENTS.md 的代理",
    source: "entry/agents.md.block",
    target: "AGENTS.md",
    kind: "block",
  },
  "gemini-md": {
    label: "Gemini CLI",
    source: "entry/gemini.md.block",
    target: "GEMINI.md",
    kind: "block",
  },
  windsurf: {
    label: "Windsurf",
    source: "entry/windsurf.md",
    target: ".windsurf/rules/abap-atlas.md",
    kind: "whole",
  },
  aider: {
    label: "Aider",
    source: "entry/aider.md.block",
    target: "CONVENTIONS.md",
    kind: "block",
  },
};

/**
 * skill 能被看见的根：一家客户端一个位置。
 *
 * 第一个 `--for` 拿到全量包体，其余的只放一个指向它的 `SKILL.md`（几个 KB）——
 * 一份包体多处引用，既不会四份拷贝走神，也不会把包模成四份。
 */
const SKILL_HOMES = {
  copilot: {
    label: "GitHub Copilot / VS Code",
    workspace: [".github", "skills"],
    user: () => path.join(copilotHome(), "skills"),
  },
  claude: {
    label: "Claude Code",
    workspace: [".claude", "skills"],
    user: () => path.join(claudeHome(), "skills"),
  },
  agents: {
    label: "通用 .agents 约定",
    workspace: [".agents", "skills"],
    user: () => path.join(os.homedir(), ".agents", "skills"),
  },
};

// ── 小工具 ────────────────────────────────────────────────────────────────

const out = (line = "") => process.stdout.write(line + "\n");
const bullet = (line) => out("  " + line);

function fail(message) {
  process.stderr.write("[abap-atlas-skill] " + message + "\n");
  process.exitCode = 1;
}

function parseArgs(argv) {
  const opts = { _: [], clients: [], homes: [], apply: false, force: false, json: false, user: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--user") opts.user = true;
    else if (arg === "--target") opts.target = argv[++i];
    else if (arg.startsWith("--target=")) opts.target = arg.slice(9);
    else if (arg === "--client") opts.clients.push(...String(argv[++i] || "").split(","));
    else if (arg.startsWith("--client=")) opts.clients.push(...arg.slice(9).split(","));
    else if (arg === "--for") opts.homes.push(...String(argv[++i] || "").split(","));
    else if (arg.startsWith("--for=")) opts.homes.push(...arg.slice(6).split(","));
    else if (arg.startsWith("-")) fail("未知参数：" + arg);
    else opts._.push(arg);
  }
  opts.clients = opts.clients.map((s) => s.trim()).filter(Boolean);
  opts.homes = opts.homes.map((s) => s.trim()).filter(Boolean);
  if (opts.clients.includes("all")) opts.clients = Object.keys(CLIENTS);
  if (opts.homes.includes("all")) opts.homes = Object.keys(SKILL_HOMES);
  if (opts.homes.length === 0) opts.homes = ["agents"];
  for (const home of opts.homes) {
    if (!SKILL_HOMES[home]) fail("未知 skill 根：" + home + "（可选：" + Object.keys(SKILL_HOMES).join(" / ") + " / all）");
  }
  opts.homes = [...new Set(opts.homes)].filter((home) => SKILL_HOMES[home]);
  if (opts.user && opts.clients.length > 0) fail("--user 不接受 --client：用户级只装 skill 目录与 agent");
  if (opts.user && opts.target) fail("--user 不接受 --target：用户级目录由系统决定");
  opts.targetRoot = opts.user ? null : path.resolve(opts.target || process.cwd());
  return opts;
}

/** 工作区的 skill 根（不带 `abap-atlas` 那一层）。 */
function workspaceSkillDir(root, home) {
  return path.join(root, ...SKILL_HOMES[home].workspace);
}

/** 用户级的 skill 根（不带 `abap-atlas` 那一层）。 */
function userSkillDir(home) {
  return SKILL_HOMES[home].user();
}

/** 工作区的 skill 根：`<target>/.agents/skills/abap-atlas`（默认那一家）。 */
function workspaceSkillRoot(root) {
  return path.join(workspaceSkillDir(root, "agents"), SKILL_NAME);
}

/** 工作区的 agent：`<target>/.github/agents/abap-atlas.agent.md`。 */
function workspaceAgent(root) {
  return path.join(root, ".github", "agents", AGENT_NAME + ".agent.md");
}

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

/** 安装记录装在哪家就从哪家读：包体只有一个，根可能有三个。 */
function installedWorkspace(root) {
  for (const home of Object.keys(SKILL_HOMES)) {
    const skillRoot = path.join(workspaceSkillDir(root, home), SKILL_NAME);
    const manifest = readManifest(skillRoot);
    if (manifest) return { skillRoot, manifest };
  }
  return null;
}

function installedUser() {
  for (const home of Object.keys(SKILL_HOMES)) {
    const skillRoot = path.join(userSkillDir(home), SKILL_NAME);
    const manifest = readManifest(skillRoot);
    if (manifest) return { skillRoot, manifest };
  }
  return null;
}

/** Copilot 的用户目录：`COPILOT_HOME` 优先，其次 `~/.copilot`。 */
function copilotHome() {
  return path.resolve(process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot"));
}

/** Claude Code 的配置目录：`CLAUDE_CONFIG_DIR` 优先，其次 `~/.claude`。 */
function claudeHome() {
  return path.resolve(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"));
}

/** VS Code 的 user prompts 候选目录；按平台给，选第一个存在的。 */
function vscodePromptCandidates() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return [
      path.join(appData, "Code", "User", "prompts"),
      path.join(appData, "Code - Insiders", "User", "prompts"),
    ];
  }
  if (process.platform === "darwin") {
    return [
      path.join(os.homedir(), "Library", "Application Support", "Code", "User", "prompts"),
      path.join(os.homedir(), "Library", "Application Support", "Code - Insiders", "User", "prompts"),
    ];
  }
  const config = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return [
    path.join(config, "Code", "User", "prompts"),
    path.join(config, "Code - Insiders", "User", "prompts"),
  ];
}

function detectVscodePrompts() {
  const candidates = vscodePromptCandidates();
  const prompts = candidates.find((candidate) => fs.existsSync(candidate)) || null;
  return { candidates, prompts, userDir: prompts ? path.dirname(prompts) : null };
}

function displayHome(value) {
  return value.split(path.sep).join("/");
}

// ── 包体 ──────────────────────────────────────────────────────────────────

/** 包体条目：相对 skill 根的路径照拄。 */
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

/** agent 文件：装出去的就是源码那一份（包根定义在包内 SKILL.md，agent 只指过去）。 */
function agentEntry(to) {
  const abs = path.join(PACK, AGENT_SOURCE);
  if (!fs.existsSync(abs)) throw new Error("包体不全：缺 " + AGENT_SOURCE);
  return { rel: AGENT_SOURCE, to, text: readText(abs) };
}

/** `SKILL.md` 的 description 原文：其余客户端的指针要写得一字不差，路由才一致。 */
function skillDescription() {
  const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readText(path.join(PACK, "SKILL.md")));
  const line = (head ? head[1] : "")
    .split(/\r?\n/)
    .find((row) => row.startsWith("description:"));
  return line ? line.slice("description:".length).trim() : '"ABAP / CDS / RAP 后端任务包"';
}

/**
 * 其余客户端的 skill 根里只放这一份：它指向真正的包体。
 *
 * 一家客户端一个目录是它们的硬要求（`<root>/<name>/SKILL.md`），但四份拷贝会四份走神。
 * 所以包体只装一份，其余各家放一个指过去的 `SKILL.md` —— 几百字节，卸载时跟着一起走。
 */
function shimText(primarySkillRoot) {
  return [
    "---",
    "name: " + SKILL_NAME,
    "description: " + skillDescription(),
    "user-invocable: true",
    "---",
    "",
    "# abap-atlas（指到本机包体）",
    "",
    "本机包体在 `" + displayHome(primarySkillRoot) + "/`。",
    "先读它的 `SKILL.md`，按那里的路由走 —— `cards/`、`knowledge/`、`contracts/`、`templates/` 都在那个根下。",
    "",
  ].join("\n");
}

function entryText(client) {
  return readText(path.join(PACK, CLIENTS[client].source));
}

// ── 落盘计划 ──────────────────────────────────────────────────────────────

function emptyPlan() {
  return { copy: [], same: [], keepLocal: [], conflict: [], overwrite: [], foreign: [], entries: [], warnings: [] };
}

/**
 * 一个文件该怎么处理：
 *   不在位 → 写；内容相同 → 跳过；本地就是上次装的那份 → 写新版；
 *   本地改过 → 默认保留（冲突），--force 才先备份再覆盖；从没记录过 → 外来同名，默认不动。
 */
function classify(plan, item, knownHash, opts) {
  const abs = item.to;
  const hash = sha256(item.text);
  if (!fs.existsSync(abs)) {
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

function reportPlan(plan, opts, { where, notes = [], lines = [] }) {
  out("abap-atlas-skill " + VERSION + " → " + where);
  out("");
  for (const line of lines) bullet(line);
  bullet("包体：" + plan.copy.length + " 个文件" + (plan.same.length ? "（" + plan.same.length + " 个已在位，跳过）" : ""));
  if (plan.entries.length) bullet("附加入口：" + plan.entries.map((entry) => entry.to).join(" · "));
  if (plan.keepLocal.length) bullet("本地已改过，保留：" + plan.keepLocal.map((item) => item.to).join(", "));
  if (plan.conflict.length)
    bullet(
      "上游也变了、你本地也改过：" +
        plan.conflict.length +
        " 个 —— " +
        plan.conflict.slice(0, 5).map((item) => item.to).join(", ") +
        (plan.conflict.length > 5 ? " …" : "") +
        "（默认保留你的版本；要上游版加 --force，会先备份）",
    );
  if (plan.foreign.length)
    bullet(
      "外来同名文件：" +
        plan.foreign.map((item) => item.to).join(", ") +
        (opts.force ? "（--force 会先备份再覆盖）" : "（默认不动，加 --force 才覆盖）"),
    );
  for (const note of [...notes, ...plan.warnings]) bullet("提醒：" + note);
}

/** 把一个带标记的块写进用户自有文件：有标记就替换，没有就追加。 */
function upsertBlock(existing, block) {
  const at = existing.indexOf(BEGIN);
  const until = existing.indexOf(END);
  const body = block.trim();
  if (at >= 0 && until > at) {
    return existing.slice(0, at) + body + existing.slice(until + END.length);
  }
  if (!existing.trim()) return body + "\n";
  return existing.replace(/\s*$/, "") + "\n\n" + body + "\n";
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

function backup(file) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dest = file + "." + stamp + ".bak";
  fs.copyFileSync(file, dest);
  return dest;
}

/** 只删空目录：有文件就保留，所以不会碰到用户自己的东西。 */
function pruneEmptyDirs(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) pruneEmptyDirs(path.join(dir, entry.name));
  }
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

/**
 * 删掉一个文件之后，把它留下的空目录往上收：一层不够（`.windsurf/rules/x.md` 要收两层）。
 * `stops` 里的目录不碰 —— 项目根、家目录这类地方不是本包建的。
 */
function pruneAncestors(abs, stops) {
  let dir = path.dirname(abs);
  for (let depth = 0; depth < 3; depth += 1) {
    if (stops.has(path.resolve(dir))) return;
    if (!fs.existsSync(dir) || fs.readdirSync(dir).length > 0) return;
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

/**
 * 旧版安装把包体摊在七个目录里（`.github/{knowledge,skills,…}` 或 `~/.copilot/{…}`），
 * 外加 instructions / prompt 两份入口。升级时按旧清单清掉：哈希对得上才删，删不动的留着。
 */
function cleanupLegacy(oldRoot, oldManifestFile, dirs) {
  const result = { removed: 0, kept: [] };
  if (!fs.existsSync(oldManifestFile)) return result;
  let legacy;
  try {
    legacy = JSON.parse(readText(oldManifestFile));
  } catch {
    return result;
  }
  if ((legacy.schemaVersion ?? 1) >= 2) return result;
  for (const [key, hash] of Object.entries(legacy.files || {})) {
    const abs = path.isAbsolute(key) ? key : path.join(oldRoot, key);
    if (!fs.existsSync(abs)) continue;
    if (sha256(readText(abs)) === hash) {
      fs.rmSync(abs, { force: true });
      result.removed += 1;
    } else {
      result.kept.push(abs);
    }
  }
  for (const rel of legacy.blocks || []) {
    const abs = path.isAbsolute(rel) ? rel : path.join(oldRoot, rel);
    if (!fs.existsSync(abs)) continue;
    const next = removeBlock(readText(abs));
    if (next === null) continue;
    if (next.trim() === "") fs.rmSync(abs, { force: true });
    else writeText(abs, next);
    result.removed += 1;
  }
  fs.rmSync(oldManifestFile, { force: true });
  for (const dir of dirs) pruneEmptyDirs(path.join(oldRoot, dir));
  return result;
}

/** 安装前不存在的目录（深的在前）：卸载时只收这些，不碰你本来就有的目录。 */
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
function pruneLegacyAgent(manifest, root) {
  const removed = [];
  for (const [key, hash] of Object.entries(manifest.outside || {})) {
    if (!key.split(path.sep).join("/").endsWith(LEGACY_AGENT)) continue;
    if (!fs.existsSync(key)) {
      delete manifest.outside[key];
      continue;
    }
    if (sha256(readText(key)) !== hash) continue;
    fs.rmSync(key, { force: true });
    delete manifest.outside[key];
    removed.push(key);
  }
  return removed;
}

// ── install（工作区） ─────────────────────────────────────────────────────

function install(opts) {
  if (opts.user) return installUser(opts);
  const root = opts.targetRoot;
  const primary = opts.homes[0];
  const skillRoot = path.join(workspaceSkillDir(root, primary), SKILL_NAME);
  const withAgent = opts.homes.includes("copilot");
  const agentTo = workspaceAgent(root);
  const previous = readManifest(skillRoot) || { files: {}, outside: {}, blocks: [] };
  const knownFiles = previous.files || {};
  const knownOutside = previous.outside || {};
  const plan = emptyPlan();
  let agent = null;

  const payload = payloadEntries(skillRoot);
  for (const item of payload) classify(plan, item, knownFiles[item.rel], opts);

  if (withAgent) {
    agent = agentEntry(agentTo);
    classify(plan, agent, knownOutside[agentTo], opts);
  }

  const homes = { [primary]: skillRoot };
  const shims = [];
  for (const home of opts.homes.slice(1)) {
    const dir = path.join(workspaceSkillDir(root, home), SKILL_NAME);
    homes[home] = dir;
    const shim = { rel: "@shim/" + home, to: path.join(dir, "SKILL.md"), text: shimText(skillRoot) };
    shims.push(shim);
    classify(plan, shim, knownOutside[shim.to], opts);
  }
  const createdDirs = [...new Set(Object.values(homes).flatMap((dir) => missingDirs(dir, root)))];

  for (const client of opts.clients) {
    const spec = CLIENTS[client];
    if (!spec) {
      fail("未知客户端：" + client + "（可选：" + Object.keys(CLIENTS).join(" / ") + " / all）");
      continue;
    }
    const abs = path.join(root, spec.target);
    const block = entryText(client);
    if (spec.kind === "whole") {
      const owned = Boolean(knownOutside[abs]);
      if (fs.existsSync(abs) && !owned && !opts.force) {
        plan.foreign.push({ to: spec.target, rel: spec.target });
        continue;
      }
      if (fs.existsSync(abs) && owned && readText(abs) !== block && !opts.force) {
        plan.conflict.push({ to: spec.target, rel: spec.target });
        continue;
      }
      plan.entries.push({
        client,
        to: abs,
        rel: spec.target,
        kind: "whole",
        text: block,
        backup: fs.existsSync(abs) && readText(abs) !== block,
      });
    } else {
      const existing = fs.existsSync(abs) ? readText(abs) : "";
      plan.entries.push({
        client,
        to: abs,
        rel: spec.target,
        kind: "block",
        text: existing ? upsertBlock(existing, block) : block.trim() + "\n",
      });
    }
  }

  reportPlan(plan, opts, {
    where: root,
    lines: [
      "skill 目录（" + SKILL_HOMES[primary].label + "）：" + displayHome(skillRoot),
      ...opts.homes
        .slice(1)
        .map((home) => "指向上面那一份（" + SKILL_HOMES[home].label + "）：" + displayHome(homes[home])),
      ...(withAgent ? ["agent：" + displayHome(agentTo) + "（选中它才会用本包）"] : []),
    ],
  });

  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    return;
  }

  for (const item of [...plan.copy, ...plan.overwrite]) {
    if (item.backup && fs.existsSync(item.to)) bullet("已备份 " + path.relative(root, backup(item.to)));
    writeText(item.to, item.text);
  }
  for (const item of plan.entries) {
    if (item.backup && fs.existsSync(item.to)) bullet("已备份 " + path.relative(root, backup(item.to)));
    writeText(item.to, item.text);
  }

  const files = {};
  for (const item of payload) files[item.rel] = sha256(item.text);
  const outside = { ...knownOutside };
  if (withAgent) outside[agentTo] = sha256(agent.text);
  for (const shim of shims) outside[shim.to] = sha256(shim.text);
  const blocks = new Set(previous.blocks || []);
  for (const item of plan.entries) {
    if (item.kind === "block") {
      // 标记块文件里还夹着用户自己的内容：只记「要摘块」，不记「整份可以删」。
      blocks.add(item.rel);
      delete outside[item.to];
    } else {
      outside[item.to] = sha256(item.text);
      blocks.delete(item.rel);
    }
  }
  const manifest = {
    schemaVersion: 2,
    pack: "abap-atlas-skill",
    version: VERSION,
    installedAt: new Date().toISOString(),
    mode: "workspace",
    skillRoot,
    homes,
    createdDirs,
    clients: [...new Set([...(previous.clients || []), ...opts.clients])].sort(),
    blocks: [...blocks].sort(),
    files,
    outside,
  };

  const legacy = pruneLegacyAgent(manifest, root);
  const cleaned = cleanupLegacy(root, path.join(root, ".abap-atlas-skill", "manifest.json"), [
    PACKAGE_DIR_LEGACY,
    "skills",
    "knowledge",
    "contracts",
    "config",
    "templates",
    "tools",
    "agents",
    "instructions",
    ".claude",
    ".cursor",
  ]);
  if (legacy.length) bullet("已按旧名清理 " + legacy.map((file) => path.relative(root, file)).join(", "));
  if (cleaned.removed) bullet("已清理旧版安装的 " + cleaned.removed + " 个文件（旧清单里哈希一致的那些）");

  writeText(manifestFile(skillRoot), JSON.stringify(manifest, null, 2) + "\n");

  out("");
  bullet("已写入 " + (plan.copy.length + plan.overwrite.length + plan.entries.length) + " 处。安装记录：" + displayHome(manifestFile(skillRoot)));
  bullet("下一步：node " + displayHome(path.join(skillRoot, "tools", "check.mjs")) + " 验结构；doctor 看安装记录与入口。");
}

/** 旧版把包体铺在 `<root>/.github/` 下，清理时按这些子目录收尾。 */

// ── install --user ────────────────────────────────────────────────────────

function installUser(opts) {
  if (opts.clients.length > 0) {
    fail("--user 只装 skill 目录与 agent；全局指令文件请用工作区模式加 --client");
    return;
  }
  const primary = opts.homes[0];
  const copilot = copilotHome();
  const vscode = detectVscodePrompts();
  const skillRoot = path.join(userSkillDir(primary), SKILL_NAME);
  const withAgent = opts.homes.includes("copilot");
  const previous = readManifest(skillRoot) || { files: {}, outside: {} };
  const knownFiles = previous.files || {};
  const knownOutside = previous.outside || {};
  const plan = emptyPlan();
  let agent = null;

  const payload = payloadEntries(skillRoot);
  for (const item of payload) classify(plan, item, knownFiles[item.rel], opts);

  const agentTo = vscode.prompts
    ? path.join(vscode.prompts, AGENT_NAME + ".agent.md")
    : path.join(copilot, "agents", AGENT_NAME + ".agent.md");
  if (withAgent) {
    if (!vscode.prompts) {
      plan.warnings.push(
        "未找到 VS Code 的 user prompts 目录，agent 落到 " +
          displayHome(agentTo) +
          "；候选：" +
          vscode.candidates.join(" / "),
      );
    }
    agent = agentEntry(agentTo);
    classify(plan, agent, knownOutside[agentTo], opts);
  }

  const homes = { [primary]: skillRoot };
  const shims = [];
  for (const home of opts.homes.slice(1)) {
    const dir = path.join(userSkillDir(home), SKILL_NAME);
    homes[home] = dir;
    const shim = { rel: "@shim/" + home, to: path.join(dir, "SKILL.md"), text: shimText(skillRoot) };
    shims.push(shim);
    classify(plan, shim, knownOutside[shim.to], opts);
  }
  const createdDirs = [...new Set(Object.values(homes).flatMap((dir) => missingDirs(dir, os.homedir())))];

  reportPlan(plan, opts, {
    where: "用户级",
    lines: [
      "skill 目录（" + SKILL_HOMES[primary].label + "）：" + displayHome(skillRoot),
      ...opts.homes
        .slice(1)
        .map((key) => "指向上面那一份（" + SKILL_HOMES[key].label + "）：" + displayHome(homes[key])),
      ...(withAgent ? ["agent：" + displayHome(agentTo) + "（选中它才会用本包）"] : []),
    ],
  });

  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    return;
  }

  for (const item of [...plan.copy, ...plan.overwrite]) {
    if (item.backup && fs.existsSync(item.to)) bullet("已备份 " + displayHome(backup(item.to)));
    writeText(item.to, item.text);
  }

  const files = {};
  for (const item of payload) files[item.rel] = sha256(item.text);
  const outside = {};
  if (withAgent) outside[agentTo] = sha256(agent.text);
  for (const shim of shims) outside[shim.to] = sha256(shim.text);
  const manifest = {
    schemaVersion: 2,
    pack: "abap-atlas-skill",
    version: VERSION,
    installedAt: new Date().toISOString(),
    mode: "user",
    skillRoot,
    homes,
    createdDirs,
    clients: [],
    blocks: [],
    files,
    outside,
  };

  const legacy = pruneLegacyAgent(manifest, copilot);
  const cleaned = cleanupLegacy(copilot, path.join(copilot, ".abap-atlas-skill", "manifest.json"), [
    "skills",
    "knowledge",
    "contracts",
    "config",
    "templates",
    "tools",
    "agents",
    "entry",
    "instructions",
    ".abap-atlas-skill",
  ]);
  if (legacy.length) bullet("已按旧名清理 " + legacy.map((file) => displayHome(file)).join(", "));
  if (cleaned.removed) bullet("已清理旧版装到 ~/.copilot 的 " + cleaned.removed + " 个文件（旧清单里哈希一致的那些）");
  if (cleaned.kept.length)
    bullet("旧版留下 " + cleaned.kept.length + " 个你改过的文件，没动：" + cleaned.kept.slice(0, 5).map(displayHome).join(", "));
  if (vscode.prompts && fs.existsSync(path.join(vscode.prompts, "abap-atlas.prompt.md"))) {
    bullet("旧版的 " + displayHome(path.join(vscode.prompts, "abap-atlas.prompt.md")) + " 若还在，可以手动删掉：现在由 agent 进包。");
  }

  writeText(manifestFile(skillRoot), JSON.stringify(manifest, null, 2) + "\n");

  out("");
  bullet("已写入 " + (plan.copy.length + plan.overwrite.length) + " 处。安装记录：" + displayHome(manifestFile(skillRoot)));
  bullet(
    withAgent
      ? "下一步：在 VS Code 的 agent 列表里选 " + AGENT_NAME + "；doctor --user 看安装记录与入口。"
      : "下一步：新开会话，模型按 SKILL.md 的 description 自动命中本包；doctor --user 看安装记录与入口。",
  );
}

// ── uninstall ─────────────────────────────────────────────────────────────

function removeInstalled(manifest) {
  const skillRoot = manifest.skillRoot;
  const removed = [];
  const kept = [];
  for (const [rel, hash] of Object.entries(manifest.files || {})) {
    const abs = path.join(skillRoot, ...rel.split("/"));
    if (!fs.existsSync(abs)) continue;
    if (sha256(readText(abs)) === hash) removed.push(abs);
    else kept.push(abs);
  }
  for (const [abs, hash] of Object.entries(manifest.outside || {})) {
    if (!fs.existsSync(abs)) continue;
    if (sha256(readText(abs)) === hash) removed.push(abs);
    else kept.push(abs);
  }
  return { removed, kept };
}

function uninstallUser(opts) {
  const installed = installedUser();
  if (!installed) {
    fail(
      "没有用户级安装记录（找了 " +
        Object.keys(SKILL_HOMES)
          .map((home) => displayHome(path.join(userSkillDir(home), SKILL_NAME, MANIFEST_NAME)))
          .join(" / ") +
        "），没法确认哪些文件是本包写的。",
    );
    return;
  }
  const { skillRoot, manifest } = installed;
  const { removed, kept } = removeInstalled(manifest);
  out("abap-atlas-skill " + manifest.version + " 用户级卸载（装于 " + manifest.installedAt + "）");
  out("");
  bullet("skill 目录：" + displayHome(skillRoot));
  bullet("将删除：" + removed.length + " 个文件（哈希与记录一致）");
  if (kept.length) bullet("已改过、保留：" + kept.length + " 个 —— " + kept.slice(0, 8).join(", ") + (kept.length > 8 ? " …" : ""));
  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    return;
  }
  for (const abs of removed) fs.rmSync(abs, { force: true });
  fs.rmSync(manifestFile(skillRoot), { force: true });
  const stops = new Set(
    [os.homedir(), copilotHome(), claudeHome(), path.join(os.homedir(), ".agents")].map((dir) => path.resolve(dir)),
  );
  for (const abs of removed) pruneAncestors(abs, stops);
  pruneEmptyDirs(skillRoot);
  for (const dir of Object.values(manifest.homes || { [SKILL_HOMES.copilot.label]: skillRoot })) {
    pruneEmptyDirs(dir);
    pruneEmptyDirs(path.dirname(dir));
  }
  for (const dir of manifest.createdDirs || []) pruneEmptyDirs(dir);
  pruneEmptyDirs(path.join(copilotHome(), "agents"));
  out("");
  bullet("已删除 " + removed.length + " 个文件，安装记录已清。" + (kept.length ? " 保留的 " + kept.length + " 个需要你自己处理。" : ""));
}

function uninstall(opts) {
  if (opts.user) return uninstallUser(opts);
  const root = opts.targetRoot;
  const installed = installedWorkspace(root);
  if (!installed) {
    fail("没有安装记录（找了 " + Object.keys(SKILL_HOMES).map((home) => workspaceSkillDir(root, home)).join(" / ") + "），没法确认哪些文件是本包写的。");
    return;
  }
  const { skillRoot, manifest } = installed;
  const { removed, kept } = removeInstalled(manifest);
  // 标记块文件按块摘，不整份删：那份文件里还有用户自己的内容。
  const blockFiles = new Set((manifest.blocks || []).map((rel) => path.join(root, rel)));
  const removable = removed.filter((abs) => !blockFiles.has(abs));
  const trimmed = [];
  for (const rel of manifest.blocks || []) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) continue;
    const next = removeBlock(readText(abs));
    if (next === null) continue;
    trimmed.push(rel);
    if (!opts.apply) continue;
    if (next.trim() === "") fs.rmSync(abs, { force: true });
    else writeText(abs, next);
  }
  out("abap-atlas-skill " + manifest.version + " 卸载（装于 " + manifest.installedAt + "）");
  out("");
  bullet("将删除：" + removable.length + " 个文件（哈希与记录一致）");
  if (kept.length) bullet("已改过、保留：" + kept.length + " 个 —— " + kept.slice(0, 8).join(", ") + (kept.length > 8 ? " …" : ""));
  if (trimmed.length) bullet("将摘掉标记块：" + trimmed.join(", "));
  if (!opts.apply) {
    out("");
    bullet("这是预演。确认无误后加 --apply 落盘。");
    return;
  }
  for (const abs of removed) fs.rmSync(abs, { force: true });
  if (trimmed.length) bullet("已摘掉标记块：" + trimmed.join(", "));
  fs.rmSync(manifestFile(skillRoot), { force: true });
  const stops = new Set([path.resolve(root)]);
  for (const abs of removable) pruneAncestors(abs, stops);
  for (const rel of trimmed) pruneAncestors(path.join(root, rel), stops);
  pruneEmptyDirs(skillRoot);
  for (const dir of Object.values(manifest.homes || {})) {
    pruneEmptyDirs(dir);
    pruneEmptyDirs(path.dirname(dir));
  }
  for (const dir of manifest.createdDirs || []) pruneEmptyDirs(dir);
  if (!removable.includes(path.join(root, ".github", "agents"))) {
    for (const dir of [path.join(root, ".github", "agents"), path.join(root, ".github")]) pruneEmptyDirs(dir);
  }
  out("");
  bullet("已删除 " + removed.length + " 个文件，安装记录已清。" + (kept.length ? " 保留的 " + kept.length + " 个需要你自己处理。" : ""));
}

// ── doctor ────────────────────────────────────────────────────────────────

function check(rows, ok, label, detail, { warnOnly = false } = {}) {
  rows.push({ level: ok ? "ok" : warnOnly ? "warn" : "fail", label, detail });
}

/** SAP 扩展提供的同名 agent；本包不写扩展目录，只提示会并列显示。 */
function sapAgentCollision(name) {
  const roots = [
    path.join(os.homedir(), ".vscode", "extensions"),
    path.join(os.homedir(), ".vscode-insiders", "extensions"),
  ];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root)) {
      if (!dir.startsWith("sapse.adt-vscode-")) continue;
      const candidate = path.join(root, dir, "agents", name + ".agent.md");
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function integrityRows(rows, manifest, skillRoot, display) {
  const drift = [];
  const missing = [];
  const entries = Object.entries(manifest.files || {}).map(([rel, hash]) => [
    path.join(skillRoot, ...rel.split("/")),
    hash,
  ]);
  for (const [abs, hash] of Object.entries(manifest.outside || {})) entries.push([abs, hash]);
  for (const [abs, hash] of entries) {
    if (!fs.existsSync(abs)) missing.push(abs);
    else if (sha256(readText(abs)) !== hash) drift.push(abs);
  }
  check(rows, drift.length === 0, "文件完整性", drift.length ? drift.length + " 个文件被改过：" + drift.slice(0, 5).map(display).join(", ") : "全部与记录一致");
  check(rows, missing.length === 0, "文件完整性（缺失）", missing.length ? missing.slice(0, 5).map(display).join(", ") : "无缺失");
  if (manifest.version !== VERSION) {
    check(rows, false, "版本", "记录 " + manifest.version + "，本地包 " + VERSION + " —— 重跑 install 升级");
  } else {
    check(rows, true, "版本", VERSION);
  }
}

function printDoctor(rows, title, extra = []) {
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
  if (bad > 0) process.exitCode = 1;
}

function doctorUser() {
  const copilot = copilotHome();
  const vscode = detectVscodePrompts();
  const rows = [];
  const major = Number(process.versions.node.split(".")[0]);
  check(rows, major >= 22, "Node.js ≥ 22", "当前 " + process.versions.node);
  check(
    rows,
    Boolean(vscode.prompts),
    "VS Code prompts",
    vscode.prompts ? displayHome(vscode.prompts) : "未找到；候选：" + vscode.candidates.map(displayHome).join(" / "),
    { warnOnly: true },
  );

  const installed = installedUser();
  if (!installed) {
    check(rows, false, "安装记录", "未安装：先跑 install --user --apply");
    printDoctor(rows, "abap-atlas-skill doctor --user", userRootLines());
    return;
  }
  const { skillRoot, manifest } = installed;
  check(rows, true, "安装记录", displayHome(manifestFile(skillRoot)) + "（v" + manifest.version + "）");
  integrityRows(rows, manifest, skillRoot, displayHome);

  const cards = Object.keys(manifest.files || {}).filter((rel) => /^cards\/[^/]+\/SKILL\.md$/.test(rel)).length;
  check(rows, cards > 0, "任务卡", cards + " 张在 " + displayHome(path.join(skillRoot, "cards")));
  check(rows, fs.existsSync(path.join(skillRoot, "SKILL.md")), "skill 入口", displayHome(path.join(skillRoot, "SKILL.md")));

  const agent = Object.keys(manifest.outside || {}).find((abs) => abs.endsWith(AGENT_NAME + ".agent.md"));
  check(
    rows,
    Boolean(agent) && fs.existsSync(agent),
    "agent",
    agent && fs.existsSync(agent) ? displayHome(agent) : "未装（--for 里没有 copilot 时不装 agent）",
    { warnOnly: true },
  );
  const collision = sapAgentCollision(AGENT_NAME);
  if (agent && fs.existsSync(agent) && collision) {
    check(
      rows,
      false,
      "同名 agent",
      "sap 扩展也提供 " + AGENT_NAME + "：" + collision + "（本包不写扩展目录；VS Code 会并列两个同名项）",
      { warnOnly: true },
    );
  }

  const mcpCandidates = [path.join(copilot, "mcp-config.json"), path.join(copilot, "settings.json")];
  const mcpHit = mcpCandidates.filter((file) => fs.existsSync(file) && readText(file).includes("abap-atlas"));
  check(
    rows,
    mcpHit.length > 0,
    "abap-atlas MCP",
    mcpHit.length ? "在 " + mcpHit.map(displayHome).join(", ") + " 里配了" : "（可选）未在 " + displayHome(copilot) + " 里找到 —— 用别的 ADT 通道时本包照常可用",
    { warnOnly: true },
  );
  check(rows, true, "钩子", "本包不带钩子；装了 abap-atlas 时确定性规则由它的工具校验负责");

  printDoctor(rows, "abap-atlas-skill doctor --user", [
    ...userRootLines(),
    "agent：" + (agent ? displayHome(agent) : "（无）"),
  ]);
}

function doctor(opts) {
  if (opts.user) return doctorUser();
  const root = opts.targetRoot;
  const rows = [];
  const major = Number(process.versions.node.split(".")[0]);
  check(rows, major >= 22, "Node.js ≥ 22", "当前 " + process.versions.node);

  const installed = installedWorkspace(root);
  if (installed) {
    const { skillRoot, manifest } = installed;
    check(rows, true, "安装记录", displayHome(path.relative(root, manifestFile(skillRoot))) + "（v" + manifest.version + "）");
    integrityRows(rows, manifest, skillRoot, (abs) => path.relative(root, abs));
    const cards = Object.keys(manifest.files || {}).filter((rel) => /^cards\/[^/]+\/SKILL\.md$/.test(rel)).length;
    check(rows, cards > 0, "任务卡", cards + " 张在 " + displayHome(path.relative(root, path.join(skillRoot, "cards"))));
    const agent = workspaceAgent(root);
    check(rows, fs.existsSync(agent), "agent", fs.existsSync(agent) ? path.relative(root, agent) : "未装（--for 里没有 copilot 时不装 agent）", { warnOnly: true });
  } else {
    check(rows, false, "安装记录", "未安装：先跑 install --apply");
  }

  check(rows, true, "确定性规则", "本包不带钩子；建表类名字与传输描述 ASCII 由 abap-atlas 在发送前拒绝");

  printDoctor(rows, "abap-atlas-skill doctor", [
    ...workspaceRootLines(root),
    "agent：" + displayHome(workspaceAgent(root)),
  ]);
}

/** 一行一家：这条 skill 根装的是包体、是指针，还是空着。 */
function workspaceRootLines(root) {
  return Object.entries(SKILL_HOMES).map(([key, home]) => {
    const dir = path.join(workspaceSkillDir(root, key), SKILL_NAME);
    const entry = path.join(dir, "SKILL.md");
    const state = readManifest(dir) ? "包体" : fs.existsSync(entry) ? "指针" : "未装";
    return home.label + "：" + displayHome(path.relative(root, dir)) + "（" + state + "）";
  });
}

function userRootLines() {
  return Object.entries(SKILL_HOMES).map(([key, home]) => {
    const dir = path.join(userSkillDir(key), SKILL_NAME);
    const entry = path.join(dir, "SKILL.md");
    const state = readManifest(dir) ? "包体" : fs.existsSync(entry) ? "指针" : "未装";
    return home.label + "：" + displayHome(dir) + "（" + state + "）";
  });
}

// ── list / help ───────────────────────────────────────────────────────────

function list() {
  const root = process.cwd();
  out("abap-atlas-skill " + VERSION);
  out("");
  out("工作区（当前目录）：");
  for (const line of workspaceRootLines(root)) bullet(line);
  const agent = workspaceAgent(root);
  bullet("agent：" + displayHome(agent) + (fs.existsSync(agent) ? "（存在）" : "（未装）"));
  out("用户级：");
  for (const line of userRootLines()) bullet(line);
  const vscode = detectVscodePrompts();
  bullet("VS Code prompts：" + (vscode.prompts ? displayHome(vscode.prompts) : "未找到；候选：" + vscode.candidates.map(displayHome).join(" / ")));
}

function help() {
  out("abap-atlas-skill " + VERSION);
  out("");
  out("用法：");
  out("  abap-atlas-skill install [--target 目录] [--for 根] [--client 客户端] [--apply] [--force]");
  out("  abap-atlas-skill install --user [--for 根] [--apply] [--force]");
  out("  abap-atlas-skill uninstall [--target 目录] [--apply]");
  out("  abap-atlas-skill uninstall --user [--apply]");
  out("  abap-atlas-skill doctor [--target 目录] [--user]");
  out("  abap-atlas-skill list");
  out("");
  out("--for：哪个 skill 根（可多写，默认 agents）。第一个放全量包体，其余各家放一个指向它的 SKILL.md：");
  out("  agents   .agents/skills/   ·  ~/.agents/skills/");
  out("  copilot  .github/skills/  ·  ~/.copilot/skills/（含 agent）");
  out("  claude   .claude/skills/   ·  ~/.claude/skills/（或 CLAUDE_CONFIG_DIR）");
  out("--client：额外写一份全局指令文件（默认不写，因为一装就进每一个会话）：");
  out("  " + Object.keys(CLIENTS).join(" / ") + " / all");
  out("");
  out("默认预演，落盘要 --apply；默认目录是当前目录。");
  out("选中 agent 才会用本包（VS Code）；其他客户端用 skill 或 --client 写的入口。");
  out("外来同名文件默认不动；--force 会先备份成 <文件名>.<时间戳>.bak 再覆盖。");
  out("不写任何钩子：确定性拦截由 abap-atlas MCP 负责。");
  out("");
  out("装完这条：node <包体根>/tools/check.mjs；doctor / list 告诉你每个根装的是什么。");
}

// ── 入口 ──────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "help";
const opts = parseArgs(argv.slice(command === "help" ? 0 : 1));

if (command === "install") install(opts);
else if (command === "uninstall") uninstall(opts);
else if (command === "doctor") doctor(opts);
else if (command === "list") list();
else if (command === "help" || command === "--help" || command === "-h") help();
else {
  fail("未知命令：" + command);
  help();
}
