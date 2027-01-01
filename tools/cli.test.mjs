// 安装 / 卸载 / 自检脚本的行为测试：每个用例一个临时沙箱，不碰真实 home。
// 普通模式覆盖：默认 .agents、--user、预演、幂等、冲突、--force 备份、旧版迁移、卸载、--json。
// Orca 模式用 mock orca 可执行文件与临时 HOME，覆盖：默认单个开发 bot abap-atlas、
// 无 bot 零写入、-2 目录定位、SOUL/MEMORY 规则、MCP own 跳过 / 添加 / 失败、卸载只删自加项、doctor。
// 用法：node tools/cli.test.mjs（父进程并发跑子进程；`--case <index>` 单用例子模式；
// 并发上限默认按 CPU 自适应，可用环境变量 AAS_CLI_TEST_CONCURRENCY 覆盖）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PACK, readText } from "./lib.mjs";
import { ORCA_BOTS } from "./orca-bots.mjs";

const CLI = path.join(PACK, "bin", "cli.mjs");
const CARD_COUNT = fs
  .readdirSync(path.join(PACK, "cards"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(PACK, "cards", entry.name, "card.md")))
  .length;
const SOUL_TEMPLATE = readText(path.join(PACK, "orca", "SOUL.md"));
const MEMORY_TEMPLATE = readText(path.join(PACK, "orca", "MEMORY.md"));
const LEGACY_BLOCK =
  "<!-- abap-atlas-skill:begin -->\n\n## ABAP 任务包\n\n**包根** = 当前客户端 skill 根里的 `abap-atlas/` 目录（Copilot `.github/skills/` · Claude `.claude/skills/` · 通用 `.agents/skills/`；用户级为对应用户目录下的 `skills/`）。`cards/…`、`knowledge/…`、`contracts/…`、`templates/…` 都相对包根解析，不是相对本文件。\n\n本文件只做入口指针；规则与路由的唯一真源在包内：\n\n- 路由：先读包根 `SKILL.md`。块地图 `knowledge/blocks/abap.md` · `knowledge/blocks/cds.md` · `knowledge/blocks/rap.md`；直连卡 `cards/fs-intake/SKILL.md` · `cards/abap-tech-design/SKILL.md`；无 MCP `knowledge/route/no-mcp.md`。\n- 规则：红线 `contracts/00-nonnegotiables.md` · 命名流程 `contracts/10-naming.md` · 通道 `knowledge/route/atlas.md`。\n- 模式与门禁：执行模式 `knowledge/route/modes.md` · 平台门 `knowledge/intake/platform-gate.md` · 质量门 `knowledge/verify/quality-gates.md` · 症状索引 `knowledge/gotchas/index.md`。\n\n<!-- abap-atlas-skill:end -->";

const boxes = [];
const sandbox = (label) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aas-cli-" + label + "-"));
  boxes.push(dir);
  return dir;
};

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const exists = (...parts) => fs.existsSync(path.join(...parts));
const text = (...parts) => readText(path.join(...parts));
const skillOf = (root) => path.join(root, ".agents", "skills", "abap-atlas");
const cardPath = (root, name) => path.join(skillOf(root), "cards", name, "card.md");
const sha = (value) => createHash("sha256").update(value, "utf8").digest("hex");

/** 跑一次 CLI。`env` 覆盖进程环境；`cwd` 默认仓根。 */
function cli(args, { env = {}, cwd = PACK } = {}) {
  const merged = { ...process.env, ...env };
  if (process.platform === "win32" && merged.Path && !env.PATH) merged.PATH = merged.Path;
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    env: merged,
    encoding: "utf8",
    timeout: 60000,
  });
  return {
    code: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
    out: (result.stdout ?? "") + (result.stderr ?? ""),
  };
}

function parseJson(run, label = "stdout") {
  try {
    return JSON.parse(run.stdout);
  } catch (error) {
    throw new Error(`${label} 不是合法 JSON：${error.message}\n${run.out.slice(0, 600)}`);
  }
}

/** 用户级沙箱：把 home 与客户端配置目录都指进沙箱。 */
function userBox(label) {
  const box = sandbox(label);
  const home = path.join(box, "home");
  fs.mkdirSync(home, { recursive: true });
  const env = {
    USERPROFILE: home,
    HOME: home,
    COPILOT_HOME: path.join(home, ".copilot"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
  };
  return { box, home, env };
}

// ── mock orca ─────────────────────────────────────────────────────────────

const MOCK_ORCA_SCRIPT = `
import fs from "node:fs";
const stateFile = process.env.MOCK_ORCA_STATE;
const args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
state.calls = state.calls || [];
state.calls.push(args);
const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
const done = (obj, code = 0) => { save(); process.stdout.write(JSON.stringify(obj)); process.exit(code); };
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] ?? null : null; };
const [cmd, sub] = args;
if (cmd === "bot" && sub === "list") done({ ok: true, result: { bots: state.bots || [] } });
  if (cmd === "bot" && sub === "tools") {
    if (args[2] === "add") {
    const bot = opt("--bot");
    const failFor = Array.isArray(state.failToolsAddFor) ? state.failToolsAddFor : [];
    if (state.failToolsAdd || failFor.includes(bot)) done({ ok: false, error: { code: "mock_add_failed", message: "mock tools add failed" } }, 1);
    const name = opt("--name");
    const source = opt("--source");
    state.tools = state.tools || {};
    state.tools[bot] = state.tools[bot] || { own: [], inherited: [], hostMcpServers: false };
    const own = state.tools[bot].own = state.tools[bot].own || [];
    if (!own.some((e) => (typeof e === "string" ? e : e && e.name) === name)) {
      own.push({ name, detail: String(source || ""), remote: false, signIn: null });
    }
    done({ ok: true, result: {} });
  }
  if (args[2] === "rm") {
    if (state.failToolsRm) done({ ok: false, error: { code: "mock_rm_failed", message: "mock tools rm failed" } }, 1);
    const name = args[3];
    const bot = opt("--bot");
    state.tools = state.tools || {};
    if (state.tools[bot]) {
      const own = state.tools[bot].own || [];
      state.tools[bot].own = own.filter((e) => (typeof e === "string" ? e : e && e.name) !== name);
    }
    done({ ok: true, result: {} });
  }
  const bot = opt("--bot");
  const entry = (state.tools || {})[bot] || { own: [], inherited: [], hostMcpServers: false };
  done({ ok: true, result: { agent: "dsh", own: entry.own || [], inherited: entry.inherited || [], hostMcpServers: entry.hostMcpServers === true } });
}
if (cmd === "bot" && sub === "set") done({ ok: true, result: {} });
done({ ok: false, error: { code: "mock_unknown", message: "unknown mock orca: " + args.join(" ") } }, 1);
`;

function makeMockOrca(box, state = {}) {
  const binDir = path.join(box, "mock-bin");
  fs.mkdirSync(binDir, { recursive: true });
  const stateFile = path.join(box, "mock-orca-state.json");
  const scriptFile = path.join(box, "mock-orca.mjs");
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), "utf8");
  fs.writeFileSync(scriptFile, MOCK_ORCA_SCRIPT, "utf8");
  if (process.platform === "win32") {
    fs.writeFileSync(path.join(binDir, "orca.cmd"), `@echo off\r\n"${process.execPath}" "${scriptFile}" %*\r\n`, "utf8");
  } else {
    const file = path.join(binDir, "orca");
    fs.writeFileSync(file, `#!/bin/sh\nexec "${process.execPath}" "${scriptFile}" "$@"\n`, "utf8");
    fs.chmodSync(file, 0o755);
  }
  return {
    binDir,
    stateFile,
    read: () => JSON.parse(fs.readFileSync(stateFile, "utf8")),
    env: {
      PATH: binDir + path.delimiter + (process.env.PATH || process.env.Path || ""),
      MOCK_ORCA_STATE: stateFile,
    },
  };
}

function writeBotMeta(home, folder, meta) {
  const dir = path.join(home, ".orca", "bots", folder);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "bot.json"), JSON.stringify(meta, null, 2) + "\n", "utf8");
  return dir;
}

function orcaBox(label, { bots = [], tools = {}, fold = "abap-atlas", botMeta = null } = {}) {
  const box = sandbox(label);
  const home = path.join(box, "home");
  fs.mkdirSync(home, { recursive: true });
  const mock = makeMockOrca(box, { bots, tools });
  const env = {
    USERPROFILE: home,
    HOME: home,
    COPILOT_HOME: path.join(home, ".copilot"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    ABAP_ATLAS_HOME: "",
    ...mock.env,
  };
  let botHome = null;
  if (botMeta) botHome = writeBotMeta(home, fold, botMeta);
  return { box, home, env, mock, botHome };
}

/** 单 bot 沙箱：默认开发 bot abap-atlas 故意放 -2 目录与诱饵目录。 */
function orcaSingleBox(label, { missing = false, existingMcp = false, failToolsAdd = false, tools = {}, botName = "abap-atlas" } = {}) {
  const box = sandbox(label);
  const home = path.join(box, "home");
  fs.mkdirSync(home, { recursive: true });
  const bots = [];
  const botHomes = {};
  if (!missing) {
    const id = `bot-id-${botName}`;
    bots.push({ id, name: botName, agent: "dsh" });
    const folder = botName === "abap-atlas" ? `${botName}-2` : botName;
    botHomes[botName] = writeBotMeta(home, folder, { id, name: botName });
    if (botName === "abap-atlas") {
      writeBotMeta(home, "abap-atlas", { id: "decoy-id", name: "abap-atlas" });
    }
  }
  const entry = { own: existingMcp ? [{ name: "abap-atlas" }] : [], inherited: [], hostMcpServers: false, ...tools };
  const mock = makeMockOrca(box, { bots, tools: { [botName]: entry }, failToolsAdd, failToolsAddFor: [] });
  const env = {
    USERPROFILE: home,
    HOME: home,
    COPILOT_HOME: path.join(home, ".copilot"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    ABAP_ATLAS_HOME: "",
    ...mock.env,
  };
  return { box, home, env, mock, botHomes, bots };
}

function writeSapConfig(home, secret = "SECRET_TEAM_CONFIG_XYZ") {
  const configFile = path.join(home, ".abap-atlas", "config.jsonc");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, '{"secret":"' + secret + '"}\n', "utf8");
  return configFile;
}

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

// ── 普通模式 ──────────────────────────────────────────────────────────────

test("普通模式预演不落盘", () => {
  const ws = sandbox("dry");
  const run = cli(["install", "--target", ws]);
  check(run.code === 0, "预演退出码不是 0：" + run.out);
  check(/这是预演/.test(run.out), "预演没提示");
  check(!exists(ws, ".agents"), "预演写了文件");
  check(!exists(ws, ".github"), "预演写了 .github");
  return null;
});

test("工作区默认只装 .agents/skills/abap-atlas，卡片用 card.md", () => {
  const ws = sandbox("shape");
  const run = cli(["install", "--target", ws, "--apply"]);
  check(run.code === 0, "安装失败：" + run.out);
  const skill = skillOf(ws);
  for (const rel of ["SKILL.md", "VERSION", ".manifest.json", "cards", "knowledge", "contracts", "templates", "config", "tools"]) {
    check(exists(skill, rel), "缺 " + rel);
  }
  const cardDirs = fs
    .readdirSync(path.join(skill, "cards"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory());
  check(cardDirs.length === CARD_COUNT, `卡片数 ${cardDirs.length} ≠ 包内 ${CARD_COUNT}`);
  for (const dir of cardDirs) {
    check(exists(skill, "cards", dir.name, "card.md"), "缺 card.md：" + dir.name);
    check(!exists(skill, "cards", dir.name, "SKILL.md"), "不该再有 cards/*/SKILL.md：" + dir.name);
  }
  const top = fs.readdirSync(ws).sort();
  check(JSON.stringify(top) === JSON.stringify([".agents"]), "工作区多写了东西：" + top.join(", "));
  check(!exists(ws, ".github"), "默认不该写 .github");
  for (const foreign of ["copilot-instructions.md", "CLAUDE.md", "AGENTS.md", "GEMINI.md"]) {
    check(!exists(ws, foreign), "默认写了全局入口 " + foreign);
  }
  return null;
});

test("装好的副本自己能过检查", () => {
  const ws = sandbox("selfcheck");
  cli(["install", "--target", ws, "--apply"]);
  const skill = skillOf(ws);
  const run = spawnSync(process.execPath, [path.join(skill, "tools", "check.mjs")], {
    cwd: skill,
    encoding: "utf8",
    timeout: 60000,
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  check(run.status === 0, "副本自检失败：" + out.slice(-600));
  return null;
});

test("重装幂等：第二次写 0 个文件", () => {
  const ws = sandbox("idempotent");
  cli(["install", "--target", ws, "--apply"]);
  const run = cli(["install", "--target", ws, "--apply", "--json"]);
  check(run.code === 0, "重装失败：" + run.out);
  const json = parseJson(run);
  check(json.written === 0, "重装又写了文件：" + run.out);
  check(/写入 0/.test(json.steps.find((step) => step.step === "payload")?.message ?? ""), "步骤没报 0 写入");
  return null;
});

test("doctor 认得出装好的形状", () => {
  const ws = sandbox("doctor");
  cli(["install", "--target", ws, "--apply"]);
  const run = cli(["doctor", "--target", ws]);
  check(run.code === 0, "doctor 退出码不是 0：" + run.out);
  check(run.out.includes(`${CARD_COUNT} 张`), "doctor 没报卡片数");
  check(run.out.includes("全部与记录一致"), "doctor 没报完整性");
  return null;
});

test("外来同名文件默认不动，--force 先备份再覆盖", () => {
  const ws = sandbox("foreign");
  const foreign = cardPath(ws, "abap-report");
  fs.mkdirSync(path.dirname(foreign), { recursive: true });
  fs.writeFileSync(foreign, "MY OWN CARD\n", "utf8");
  const run = cli(["install", "--target", ws, "--apply"]);
  check(run.code === 0, "安装失败：" + run.out);
  check(text(foreign) === "MY OWN CARD\n", "默认覆盖了外来文件");
  check(/外来同名文件/.test(run.out), "没提示外来同名文件");
  const forced = cli(["install", "--target", ws, "--apply", "--force"]);
  check(forced.code === 0, "--force 失败：" + forced.out);
  check(text(foreign) !== "MY OWN CARD\n", "--force 没覆盖");
  const backups = fs.readdirSync(path.dirname(foreign)).filter((name) => name.endsWith(".bak"));
  check(backups.length === 1, "--force 没留备份");
  return null;
});

test("本地改过的包体：重装保留，doctor 报漂移，卸载不删", () => {
  const ws = sandbox("local");
  cli(["install", "--target", ws, "--apply"]);
  const skill = skillOf(ws);
  const card = cardPath(ws, "abap-report");
  fs.appendFileSync(card, "\n<!-- 本地改动 -->\n", "utf8");
  const run = cli(["install", "--target", ws, "--apply"]);
  check(run.code === 0, "重装失败：" + run.out);
  check(/你本地也改过/.test(run.out), "没报告冲突：" + run.out);
  check(text(card).includes("本地改动"), "重装覆盖了本地改动");
  const doctor = cli(["doctor", "--target", ws]);
  check(doctor.code === 1, "doctor 应报漂移（退出码 1）");
  const removed = cli(["uninstall", "--target", ws, "--apply"]);
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(exists(card), "卸载删了改过的文件");
  check(!exists(skill, "SKILL.md"), "卸载没删未改过的文件");
  return null;
});

test("旧版工作区安装迁移：哈希一致才删，改过的保留，标记块与 agent 指针按哈希清掉", () => {
  const ws = sandbox("legacy-ws");
  const oldRoot = path.join(ws, ".github", "skills", "abap-atlas");
  const oldManifest = path.join(oldRoot, ".manifest.json");
  const oldFiles = {
    "SKILL.md": ["old skill\n", true],
    "cards/abap-report/SKILL.md": ["old card\n", true],
    "knowledge/old.md": ["old sheet\n", true],
    "knowledge/modified.md": ["old original\n", false],
  };
  const manifestFiles = {};
  for (const [rel, [content, matches]] of Object.entries(oldFiles)) {
    const abs = path.join(oldRoot, ...rel.split("/"));
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, matches ? content : "我改过这份\n", "utf8");
    manifestFiles[rel] = sha(content);
  }
  const agentFile = path.join(ws, ".github", "agents", "abap-atlas.agent.md");
  const shimFile = path.join(ws, ".claude", "skills", "abap-atlas", "SKILL.md");
  for (const [file, content] of [[agentFile, "old agent\n"], [shimFile, "old shim\n"]]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content, "utf8");
  }
  const claudeMd = path.join(ws, "CLAUDE.md");
  fs.writeFileSync(claudeMd, "# 我自己的文件\n\n用户内容\n\n" + LEGACY_BLOCK + "\n", "utf8");
  fs.writeFileSync(
    oldManifest,
    JSON.stringify(
      {
        schemaVersion: 2,
        pack: "abap-atlas-skill",
        version: "1.0.4",
        mode: "workspace",
        skillRoot: oldRoot,
        files: manifestFiles,
        outside: { [agentFile]: sha("old agent\n"), [shimFile]: sha("old shim\n") },
        blocks: ["CLAUDE.md"],
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );

  const run = cli(["install", "--target", ws, "--apply", "--json"]);
  check(run.code === 0, "迁移失败：" + run.out);
  const json = parseJson(run);
  check(json.ok === true, "JSON ok 不是 true");
  check(!exists(oldRoot, "SKILL.md"), "旧 SKILL.md 没清掉");
  check(!exists(oldRoot, "cards", "abap-report", "SKILL.md"), "旧卡片没清掉");
  check(!exists(oldRoot, "knowledge", "old.md"), "旧知识册没清掉");
  check(exists(oldRoot, "knowledge", "modified.md"), "改过的旧文件被删了");
  check(text(oldRoot, "knowledge", "modified.md") === "我改过这份\n", "改过的旧文件内容变了");
  check(!exists(oldManifest), "旧 manifest 没清掉");
  check(!exists(agentFile), "旧 agent 指针没清掉");
  check(!exists(shimFile), "旧 shim 没清掉");
  const claude = text(claudeMd);
  check(!claude.includes("abap-atlas-skill:begin"), "旧标记块没摘掉");
  check(claude.includes("# 我自己的文件") && claude.includes("用户内容"), "摘块伤了用户内容");
  check(exists(skillOf(ws), "SKILL.md"), "新 skill 没装上");
  check(exists(cardPath(ws, "abap-report")), "新卡片没装上");
  return null;
});

test("旧版摊开式用户安装：哈希一致的清掉，改过的留着", () => {
  const { home, env } = userBox("legacy-flat");
  const copilot = env.COPILOT_HOME;
  const files = {
    [path.join(copilot, "knowledge", "old.md")]: ["旧版内容\n", true],
    [path.join(copilot, "skills", "abap-report", "SKILL.md")]: ["旧版内容\n", true],
    [path.join(copilot, "instructions", "abap-atlas.instructions.md")]: ["旧版内容\n", true],
    [path.join(copilot, "knowledge", "mine.md")]: ["old hash\n", false],
  };
  const manifestFiles = {};
  for (const [file, [content, matches]] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, matches ? content : "旧版里我改过的那份（哈希对不上）\n", "utf8");
    manifestFiles[file] = sha(content);
  }
  fs.mkdirSync(path.join(copilot, ".abap-atlas-skill"), { recursive: true });
  fs.writeFileSync(
    path.join(copilot, ".abap-atlas-skill", "manifest.json"),
    JSON.stringify({ schemaVersion: 1, pack: "abap-atlas-skill", version: "1.0.0", files: manifestFiles }, null, 2) + "\n",
    "utf8",
  );
  const run = cli(["install", "--user", "--apply"], { env });
  check(run.code === 0, "迁移失败：" + run.out);
  check(!exists(copilot, "knowledge", "old.md"), "旧知识册没清掉");
  check(!exists(copilot, "skills", "abap-report", "SKILL.md"), "旧卡片没清掉");
  check(!exists(copilot, "instructions", "abap-atlas.instructions.md"), "旧入口没清掉");
  check(!exists(copilot, ".abap-atlas-skill"), "旧安装记录没清掉");
  check(exists(copilot, "knowledge", "mine.md"), "改过的旧文件被删了");
  check(exists(home, ".agents", "skills", "abap-atlas", "SKILL.md"), "新 skill 目录没装上");
  return null;
});

test("旧 manifest skillRoot 在 .copilot 而包体在 .agents 的漂移场景", () => {
  const { home, env } = userBox("legacy-drift");
  const oldCopilotRoot = path.join(env.COPILOT_HOME, "skills", "abap-atlas");
  const actualRoot = path.join(home, ".agents", "skills", "abap-atlas");
  fs.mkdirSync(oldCopilotRoot, { recursive: true });
  const driftFile = path.join(actualRoot, "knowledge", "drift-old.md");
  const driftSkill = path.join(actualRoot, "SKILL.md");
  fs.mkdirSync(path.dirname(driftFile), { recursive: true });
  fs.writeFileSync(driftFile, "drift\n", "utf8");
  fs.writeFileSync(driftSkill, "old drift skill\n", "utf8");
  fs.writeFileSync(
    path.join(oldCopilotRoot, ".manifest.json"),
    JSON.stringify(
      {
        schemaVersion: 2,
        pack: "abap-atlas-skill",
        version: "1.0.4",
        mode: "user",
        skillRoot: oldCopilotRoot,
        files: { "knowledge/drift-old.md": sha("drift\n"), "SKILL.md": sha("old drift skill\n") },
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  const run = cli(["install", "--user", "--apply"], { env });
  check(run.code === 0, "迁移失败：" + run.out);
  check(!exists(driftFile), "漂移场景下旧包体文件没清掉");
  check(!exists(oldCopilotRoot, ".manifest.json"), "旧 manifest 没清掉");
  check(!text(actualRoot, "SKILL.md").includes("old drift skill"), "新入口没覆盖旧内容");
  check(text(actualRoot, "SKILL.md").includes("ABAP 任务包入口"), "新 SKILL.md 不对");
  return null;
});

test("用户级安装、doctor、卸载后 home 不留空壳", () => {
  const { home, env } = userBox("user");
  const run = cli(["install", "--user", "--apply"], { env });
  check(run.code === 0, "用户级安装失败：" + run.out);
  const skill = path.join(home, ".agents", "skills", "abap-atlas");
  check(exists(skill, "SKILL.md"), "缺 SKILL.md");
  check(exists(skill, "cards"), "缺 cards");
  check(!exists(home, ".copilot"), "不该往 ~/.copilot 写");
  check(!exists(home, ".claude"), "不该往 ~/.claude 写");
  const top = fs.readdirSync(home);
  check(JSON.stringify(top) === JSON.stringify([".agents"]), "家目录下摊开了：" + top.join(", "));
  const doctor = cli(["doctor", "--user"], { env });
  check(doctor.code === 0, "doctor --user 退出码不是 0：" + doctor.out);
  const removed = cli(["uninstall", "--user", "--apply"], { env });
  check(removed.code === 0, "用户级卸载失败：" + removed.out);
  check(!exists(skill), "卸载后 skill 目录还在");
  check(fs.readdirSync(home).length === 0, "卸载后 home 里还有东西：" + fs.readdirSync(home).join(", "));
  return null;
});

test("--user 与 --target 互斥，--orca 与两者互斥", () => {
  const ws = sandbox("mutex");
  const a = cli(["install", "--user", "--target", ws]);
  check(a.code === 1, "--user --target 应失败，实际 " + a.code);
  check(/互斥/.test(a.out), "没说明互斥");
  const b = cli(["install", "--orca", "--target", ws]);
  check(b.code === 1, "--orca --target 应失败，实际 " + b.code);
  const c = cli(["install", "--orca", "--user"]);
  check(c.code === 1, "--orca --user 应失败，实际 " + c.code);
  return null;
});

test("Orca 专属参数不静默生效：错命令或漏 --orca 直接失败", () => {
  const a = cli(["doctor", "--orca", "--agent", "dsh"]);
  check(a.code === 1 && /--agent/.test(a.out), "doctor --orca --agent 应失败，实际 " + a.code);
  const b = cli(["install", "--agent", "dsh", "--target", sandbox("agentflag")]);
  check(b.code === 1 && /--orca/.test(b.out), "普通 install --agent 应失败，实际 " + b.code);
  const c = cli(["list", "--bot", "demo"]);
  check(c.code === 1 && /--orca/.test(c.out), "list --bot 应失败，实际 " + c.code);
  const d = cli(["doctor", "--orca", "--require-sap-config"]);
  check(d.code === 1 && /install --orca/.test(d.out), "doctor --orca --require-sap-config 应失败，实际 " + d.code);
  const e = cli(["install", "--skills-only", "--target", sandbox("skillsflag")]);
  check(e.code === 1 && /--skills-only/.test(e.out), "普通 install --skills-only 应失败，实际 " + e.code);
  const f = cli(["doctor", "--orca", "--skills-only"]);
  check(f.code === 1 && /--skills-only/.test(f.out), "doctor --orca --skills-only 应失败，实际 " + f.code);
  const g = cli(["install", "--orca", "--skills-only", "--agent", "dsh"]);
  check(g.code === 1 && /互斥/.test(g.out), "install --orca --skills-only --agent 应失败，实际 " + g.code);
  const h = cli(["install", "--force-soul", "--target", sandbox("forcesoulflag")]);
  check(h.code === 1 && /--force-soul/.test(h.out), "普通 install --force-soul 应失败，实际 " + h.code);
  const i = cli(["doctor", "--orca", "--force-soul"]);
  check(i.code === 1 && /--force-soul/.test(i.out), "doctor --orca --force-soul 应失败，实际 " + i.code);
  const j = cli(["install", "--orca", "--skills-only", "--force-soul"]);
  check(j.code === 1 && /互斥/.test(j.out), "install --orca --skills-only --force-soul 应失败，实际 " + j.code);
  return null;
});

test("工作区卸载后不留空壳", () => {
  const ws = sandbox("clean");
  cli(["install", "--target", ws, "--apply"]);
  const run = cli(["uninstall", "--target", ws, "--apply"]);
  check(run.code === 0, "卸载失败：" + run.out);
  check(!exists(ws, ".agents"), "卸载后 .agents 还在");
  check(fs.readdirSync(ws).length === 0, "卸载后还有东西");
  return null;
});

test("--json：stdout 只有 JSON，预览不落盘，apply 有结构化结果", () => {
  const ws = sandbox("json");
  const preview = cli(["install", "--target", ws, "--json"]);
  check(preview.code === 0, "JSON 预览失败：" + preview.out);
  check(preview.stderr === "", "JSON 模式 stderr 不为空：" + preview.stderr);
  const previewJson = parseJson(preview);
  check(previewJson.ok === true && previewJson.dryRun === true, "预览 JSON 字段不对");
  check(!exists(ws, ".agents"), "预览 JSON 写了文件");
  const applied = cli(["install", "--target", ws, "--apply", "--json"]);
  check(applied.code === 0, "JSON 安装失败：" + applied.out);
  const appliedJson = parseJson(applied);
  check(appliedJson.ok === true && appliedJson.written > 0, "安装 JSON 字段不对");
  const doctor = cli(["doctor", "--target", ws, "--json"]);
  const doctorJson = parseJson(doctor);
  check(doctor.code === 0 && doctorJson.ok === true && doctorJson.rows.length > 0, "doctor JSON 不对");
  const list = cli(["list", "--json"]);
  const listJson = parseJson(list);
  check(listJson.ok === true && listJson.workspace.state === "未安装", "list JSON 不对");
  return null;
});

// ── Orca 模式 ─────────────────────────────────────────────────────────────

test("Orca：无 bot 零写入失败，打印创建指引与卡片命令", () => {
  const { home, env, box } = orcaBox("orca-nobot", { bots: [] });
  const run = cli(["install", "--orca", "--apply", "--json"], { env, cwd: box });
  check(run.code === 1, "无 bot 应非零退出，实际 " + run.code);
  check(run.stderr === "", "JSON 模式 stderr 不为空：" + run.stderr);
  const json = parseJson(run);
  check(json.ok === false, "无 bot JSON ok 应为 false");
  const guidance = json.steps.find((step) => step.step === "bot")?.guidance ?? "";
  check(guidance.includes("orca bot create --offer"), "创建指引缺少卡片命令：" + guidance);
  check(guidance.includes("path:<你的 ABAP 项目父目录>"), "创建指引缺少 worktree 占位符");
  check(fs.readdirSync(home).length === 0, "无 bot 时写了文件：" + fs.readdirSync(home).join(", "));
  return null;
});

test("Orca：按 bot id 定位 -2 目录，写包体 + SOUL + MEMORY 并 tools add", () => {
  const box = sandbox("orca-install");
  const home = path.join(box, "home");
  fs.mkdirSync(home, { recursive: true });
  const mock = makeMockOrca(box, {
    bots: [{ id: "bot-id-1", name: "abap-atlas", agent: "dsh" }],
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
  });
  const env = {
    USERPROFILE: home,
    HOME: home,
    COPILOT_HOME: path.join(home, ".copilot"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    ABAP_ATLAS_HOME: "",
    ...mock.env,
  };
  writeBotMeta(home, "abap-atlas", { id: "decoy-id", name: "abap-atlas" });
  const botHome = writeBotMeta(home, "abap-atlas-2", { id: "bot-id-1", name: "abap-atlas" });
  fs.writeFileSync(path.join(botHome, "SOUL.md"), "", "utf8");
  fs.writeFileSync(path.join(botHome, "MEMORY.md"), "<!-- abap-atlas-skill:memory-seed -->\n", "utf8");
  const otherSkill = path.join(botHome, "skills", "other-skill", "SKILL.md");
  fs.mkdirSync(path.dirname(otherSkill), { recursive: true });
  fs.writeFileSync(otherSkill, "other skill\n", "utf8");
  const configFile = path.join(home, ".abap-atlas", "config.jsonc");
  fs.mkdirSync(path.dirname(configFile), { recursive: true });
  fs.writeFileSync(configFile, '{"secret":"SECRET_TEST_CONTENT_XYZ"}\n', "utf8");
  const mcpCommand = `npx -y abap-atlas --config ${configFile}`;

  const run = cli(
    ["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", mcpCommand],
    { env, cwd: box },
  );
  check(run.code === 0, "安装失败：" + run.out);
  const json = parseJson(run);
  check(json.ok === true, "JSON ok 不是 true");
  check(json.botId === "bot-id-1", "botId 不对：" + json.botId);
  check(json.botHome === botHome, "没按 id 定位到 -2 目录：" + json.botHome);
  check(!run.stdout.includes("SECRET_TEST_CONTENT_XYZ"), "输出了配置内容");
  const skill = path.join(botHome, "skills", "abap-atlas");
  for (const rel of ["SKILL.md", "cards/abap-report/card.md", "knowledge", "contracts", ".manifest.json"]) {
    check(exists(skill, rel), "缺 " + rel);
  }
  check(!exists(path.join(home, ".orca", "bots", "abap-atlas", "skills", "abap-atlas")), "写到了诱饵目录");
  check(exists(otherSkill), "动了其它 skill");
  check(text(botHome, "SOUL.md") === SOUL_TEMPLATE, "SOUL 没写模板");
  check(text(botHome, "MEMORY.md") === MEMORY_TEMPLATE, "MEMORY 没写种子");
  check(!exists(botHome, "AGENTS.md") && !exists(botHome, "CLAUDE.md"), "不该写 AGENTS.md / CLAUDE.md");
  const manifest = JSON.parse(text(skill, ".manifest.json"));
  check(manifest.mode === "orca", "manifest.mode 不是 orca");
  check(manifest.botId === "bot-id-1", "manifest.botId 不对");
  check(manifest.botHome === botHome, "manifest.botHome 不对");
  check(manifest.mcp?.addedByInstaller === true, "manifest.mcp.addedByInstaller 不对");
  check(manifest.mcp?.command === mcpCommand, "manifest.mcp.command 不对");
  const state = mock.read();
  const adds = state.calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add");
  check(adds.length === 1, "tools add 调用次数不对：" + adds.length);
  const add = adds[0];
  check(add.includes("--source") && add[add.indexOf("--source") + 1] === mcpCommand, "tools add --source 不对：" + JSON.stringify(add));
  check(add[add.indexOf("--name") + 1] === "abap-atlas", "tools add --name 不对");
  check(add[add.indexOf("--bot") + 1] === "abap-atlas", "tools add --bot 不对");
  check(!state.calls.some((call) => call[0] === "bot" && call[1] === "set"), "默认不该调 orca bot set");

  // 重复安装幂等 + 用户改过的 SOUL/MEMORY 保留。
  const before = JSON.parse(text(skill, ".manifest.json"));
  const again = cli(
    ["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", mcpCommand],
    { env, cwd: box },
  );
  check(again.code === 0, "重复安装失败：" + again.out);
  const againJson = parseJson(again);
  check(againJson.written === 0, "重复安装又写了包体：" + againJson.written);
  check(againJson.soul.action === "unchanged", "SOUL 应 unchanged：" + againJson.soul.action);
  check(againJson.memory.action === "unchanged", "MEMORY 应 unchanged：" + againJson.memory.action);
  check(
    mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add").length === 1,
    "重复安装又调了 tools add",
  );
  check(JSON.stringify(JSON.parse(text(skill, ".manifest.json")).files) === JSON.stringify(before.files), "manifest.files 变了");

  fs.writeFileSync(path.join(botHome, "SOUL.md"), "我的自定义 SOUL\n", "utf8");
  fs.writeFileSync(path.join(botHome, "MEMORY.md"), "# Memory\n\n- 用户事实一行\n", "utf8");
  const third = cli(
    ["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", mcpCommand],
    { env, cwd: box },
  );
  check(third.code === 0, "改过 SOUL 后重装失败：" + third.out);
  const thirdJson = parseJson(third);
  check(thirdJson.soul.action === "preserved", "SOUL 应 preserved：" + thirdJson.soul.action);
  check(thirdJson.memory.action === "preserved", "MEMORY 应 preserved：" + thirdJson.memory.action);
  check(text(botHome, "SOUL.md") === "我的自定义 SOUL\n", "覆盖了用户 SOUL");
  check(text(botHome, "MEMORY.md").includes("用户事实一行"), "覆盖了用户 MEMORY");
  return null;
});

test("Orca：MCP 已存在跳过添加，卸载不删非自加 MCP，SOUL/MEMORY 保留", () => {
  const bots = [{ id: "bot-id-2", name: "abap-atlas" }];
  const { home, env, box, mock, botHome } = orcaBox("orca-existing", {
    bots,
    tools: { "abap-atlas": { own: [{ name: "abap-atlas" }], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-2", name: "abap-atlas" },
  });
  const run = cli(["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(run.code === 0, "安装失败：" + run.out);
  const json = parseJson(run);
  const skill = path.join(botHome, "skills", "abap-atlas");
  const manifest = JSON.parse(text(skill, ".manifest.json"));
  check(manifest.mcp?.status === "existing", "MCP 状态应为 existing：" + manifest.mcp?.status);
  check(manifest.mcp?.addedByInstaller === false, "已存在时 addedByInstaller 应为 false");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add"), "已存在时不该 tools add");
  check(exists(botHome, "SOUL.md") && exists(botHome, "MEMORY.md"), "缺 SOUL/MEMORY");
  check(json.steps.find((step) => step.step === "mcp")?.skipped === true, "MCP 步骤应 skipped");

  const preview = cli(["uninstall", "--orca", "--bot", "abap-atlas", "--json"], { env, cwd: box });
  check(preview.code === 0, "卸载预演失败：" + preview.out);
  const previewJson = parseJson(preview);
  check(previewJson.dryRun === true, "卸载预演 dryRun 不对");
  check(exists(skill, "SKILL.md"), "预演删了文件");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "rm"), "预演调了 tools rm");

  const removed = cli(["uninstall", "--orca", "--bot", "abap-atlas", "--apply", "--json"], { env, cwd: box });
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(!exists(skill, "SKILL.md"), "卸载没删 skill 文件");
  check(!exists(skill, ".manifest.json"), "卸载没删 manifest");
  check(exists(botHome, "SOUL.md") && exists(botHome, "MEMORY.md"), "卸载删了 SOUL/MEMORY");
  check(botHomeExists(botHome), "卸载删了 bot home");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "rm"), "非自加 MCP 不该 rm");
  return null;
});

test("Orca：MCP add 失败时保留 skill/SOUL/MEMORY、非零退出并给手工指引", () => {
  const bots = [{ id: "bot-id-3", name: "abap-atlas" }];
  const box = sandbox("orca-addfail");
  const home = path.join(box, "home");
  fs.mkdirSync(home, { recursive: true });
  const mock = makeMockOrca(box, {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    failToolsAdd: true,
  });
  const env = {
    USERPROFILE: home,
    HOME: home,
    COPILOT_HOME: path.join(home, ".copilot"),
    CLAUDE_CONFIG_DIR: path.join(home, ".claude"),
    ABAP_ATLAS_HOME: "",
    ...mock.env,
  };
  const botHome = writeBotMeta(home, "abap-atlas", { id: "bot-id-3", name: "abap-atlas" });
  const run = cli(["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(run.code === 1, "MCP 添加失败应非零退出，实际 " + run.code);
  const json = parseJson(run);
  check(json.ok === false, "JSON ok 应为 false");
  const skill = path.join(botHome, "skills", "abap-atlas");
  check(exists(skill, "SKILL.md"), "MCP 失败后 skill 没保留");
  check(exists(botHome, "SOUL.md") && exists(botHome, "MEMORY.md"), "MCP 失败后 SOUL/MEMORY 没保留");
  const manifest = JSON.parse(text(skill, ".manifest.json"));
  check(manifest.mcp?.status === "failed", "manifest.mcp.status 应为 failed");
  check(manifest.mcp?.addedByInstaller === false, "失败时 addedByInstaller 应为 false");
  const mcpStep = json.steps.find((step) => step.step === "mcp");
  check(mcpStep && mcpStep.ok === false, "MCP 步骤没标失败");
  check(mcpStep.guidance.includes("orca bot tools add --source"), "缺手工 add 命令：" + mcpStep.guidance);
  check(mcpStep.guidance.includes("Bot settings"), "缺 Bot settings 备选：" + mcpStep.guidance);
  return null;
});

test("Orca：卸载只删自加项（按 manifest 哈希）并调用 tools rm", () => {
  const bots = [{ id: "bot-id-4", name: "abap-atlas" }];
  const { home, env, box, mock, botHome } = orcaBox("orca-uninstall", {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-4", name: "abap-atlas" },
  });
  const install = cli(["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(install.code === 0, "安装失败：" + install.out);
  const skill = path.join(botHome, "skills", "abap-atlas");
  const modified = path.join(skill, "knowledge", "route", "modes.md");
  fs.appendFileSync(modified, "\n<!-- 我改过 -->\n", "utf8");
  const otherSkill = path.join(botHome, "skills", "other-skill", "SKILL.md");
  fs.mkdirSync(path.dirname(otherSkill), { recursive: true });
  fs.writeFileSync(otherSkill, "other skill\n", "utf8");

  const removed = cli(["uninstall", "--orca", "--bot", "abap-atlas", "--apply", "--json"], { env, cwd: box });
  check(removed.code === 0, "卸载失败：" + removed.out);
  const json = parseJson(removed);
  check(json.ok === true, "卸载 JSON ok 不对");
  check(json.mcpRemoved === true, "mcpRemoved 应为 true");
  const rms = mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "rm");
  check(rms.length === 1, "tools rm 调用次数不对：" + rms.length);
  check(JSON.stringify(rms[0]) === JSON.stringify(["bot", "tools", "rm", "abap-atlas", "--bot", "abap-atlas", "--json"]), "tools rm 参数不对：" + JSON.stringify(rms[0]));
  check(!exists(skill, "SKILL.md"), "卸载没删未改 skill 文件");
  check(exists(modified), "卸载删了改过的文件");
  check(text(modified).includes("我改过"), "改过的文件内容变了");
  check(exists(botHome, "SOUL.md") && exists(botHome, "MEMORY.md"), "卸载删了 SOUL/MEMORY");
  check(exists(otherSkill), "卸载动了其它 skill");
  check(fs.existsSync(botHome), "卸载删了 bot home");
  check(!exists(skill, ".manifest.json"), "卸载没删 manifest");
  return null;
});

test("Orca：--agent 才调用 orca bot set，不动 code-work", () => {
  const bots = [{ id: "bot-id-5", name: "abap-atlas" }];
  const { env, box, mock } = orcaBox("orca-agent", {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-5", name: "abap-atlas" },
  });
  const run = cli(
    ["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--agent", "dsh", "--mcp-command", "npx -y abap-atlas"],
    { env, cwd: box },
  );
  check(run.code === 0, "带 --agent 安装失败：" + run.out);
  const calls = mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "set");
  check(calls.length === 1, "应调用一次 orca bot set，实际 " + calls.length);
  check(calls[0].includes("--agent") && calls[0][calls[0].indexOf("--agent") + 1] === "dsh", "bot set 参数不对：" + JSON.stringify(calls[0]));
  check(!calls[0].includes("--code-work") && !calls[0].includes("--questions"), "不该改 code-work / questions");
  return null;
});

test("Orca：--require-sap-config 缺失直接失败且零写入", () => {
  const bots = [{ id: "bot-id-6", name: "abap-atlas" }];
  const { env, box, mock, botHome } = orcaBox("orca-config", {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-6", name: "abap-atlas" },
  });
  const run = cli(["install", "--orca", "--bot", "abap-atlas", "--apply", "--require-sap-config", "--json"], { env, cwd: box });
  check(run.code === 1, "缺配置严格模式应失败，实际 " + run.code);
  const json = parseJson(run);
  check(json.ok === false, "JSON ok 应为 false");
  check(!exists(botHome, "skills", "abap-atlas"), "严格模式失败后仍写了 skill");
  check(!exists(botHome, "SOUL.md") && !exists(botHome, "MEMORY.md"), "严格模式失败后仍写了 SOUL/MEMORY");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add"), "严格模式失败后仍调 tools add");
  return null;
});

test("Orca：doctor 检查 manifest / 完整性 / 卡片 / MCP / 配置", () => {
  const bots = [{ id: "bot-id-7", name: "abap-atlas" }];
  const { home, env, box, mock, botHome } = orcaBox("orca-doctor", {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-7", name: "abap-atlas" },
  });
  const configDir = path.join(home, ".abap-atlas");
  fs.mkdirSync(configDir, { recursive: true });
  fs.writeFileSync(path.join(configDir, "config.jsonc"), "{}\n", "utf8");
  const install = cli(["install", "--orca", "--bot", "abap-atlas", "--apply", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(install.code === 0, "安装失败：" + install.out);
  const doctor = cli(["doctor", "--orca", "--bot", "abap-atlas", "--json"], { env, cwd: box });
  check(doctor.code === 0, "doctor 失败：" + doctor.out);
  const json = parseJson(doctor);
  check(json.ok === true, "doctor JSON ok 不对");
  check(json.rows.every((row) => row.level !== "fail"), "doctor 有失败行：" + JSON.stringify(json.rows));
  check(json.rows.some((row) => row.label === "abap-atlas MCP" && row.level === "ok"), "doctor 没检查 MCP own");
  check(json.rows.some((row) => row.label === "bot skill" && row.level === "ok"), "doctor 没检查 bot skill");
  check(json.rows.some((row) => row.label === "配置文件" && row.level === "ok"), "doctor 没检查配置文件");

  // MCP 被移除后 doctor 报失败（own 空且 host 未开）。
  const state = mock.read();
  state.tools["abap-atlas"].own = [];
  fs.writeFileSync(mock.stateFile, JSON.stringify(state, null, 2), "utf8");
  const bad = cli(["doctor", "--orca", "--bot", "abap-atlas", "--json"], { env, cwd: box });
  check(bad.code === 1, "MCP 缺失时 doctor 应非零退出");
  const badJson = parseJson(bad);
  const row = badJson.rows.find((entry) => entry.label === "abap-atlas MCP");
  check(row && row.level === "fail", "MCP 缺失行应为 fail：" + JSON.stringify(row));
  return null;
});

test("Orca：默认预演不写文件、不调 tools add", () => {
  const bots = [{ id: "bot-id-8", name: "abap-atlas" }];
  const { env, box, mock, botHome } = orcaBox("orca-preview", {
    bots,
    tools: { "abap-atlas": { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-8", name: "abap-atlas" },
  });
  const run = cli(["install", "--orca", "--bot", "abap-atlas", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(run.code === 0, "Orca 预演失败：" + run.out);
  const json = parseJson(run);
  check(json.dryRun === true && json.ok === true, "Orca 预演 JSON 字段不对");
  check(!exists(botHome, "skills", "abap-atlas"), "预演写了 skill");
  check(!exists(botHome, "SOUL.md") && !exists(botHome, "MEMORY.md"), "预演写了 SOUL/MEMORY");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add"), "预演调了 tools add");
  return null;
});

// ── Orca 单 bot 模式 ──────────────────────────────────────────────────────

test("Orca：默认目标 = 单个开发 bot abap-atlas（install / doctor / uninstall）", () => {
  const { box, home, env, mock, botHomes } = orcaSingleBox("team-all");
  const configFile = writeSapConfig(home, "SECRET_SINGLE_CONFIG_XYZ");
  const mcpCommand = `npx -y abap-atlas --config ${configFile}`;
  const botHome = botHomes["abap-atlas"];
  const otherSkill = path.join(botHome, "skills", "other-skill", "SKILL.md");
  fs.mkdirSync(path.dirname(otherSkill), { recursive: true });
  fs.writeFileSync(otherSkill, "other skill\n", "utf8");

  const list = cli(["list"], { env, cwd: box });
  check(list.code === 0, "list 失败：" + list.out);
  check(list.out.includes("单个开发 bot abap-atlas"), "list 没说明默认单开发 bot：" + list.out);
  const stalePattern = new RegExp("1\\s*主|4\\s*子|子\\s+bot|主\\s+bot|5\\s*个\\s*bot");
  check(!stalePattern.test(list.out), "list 输出残留多 bot 文案：" + list.out);

  const run = cli(["install", "--orca", "--apply", "--json", "--mcp-command", mcpCommand], { env, cwd: box });
  check(run.code === 0, "单 bot 安装失败：" + run.out);
  check(run.stderr === "", "JSON 模式 stderr 不为空：" + run.stderr);
  check(!run.stdout.includes("SECRET_SINGLE_CONFIG_XYZ"), "输出了配置内容");
  const json = parseJson(run);
  check(json.ok === true && json.dryRun === false, "单 bot 安装 JSON 字段不对");
  check(json.bots.length === 1, "bots 数组应为 1 个：" + json.bots.length);
  check(json.missingBots.length === 0 && json.pending.length === 0, "不应有缺失 bot");
  const entry = json.bots[0];
  check(entry.name === "abap-atlas" && entry.role === "main", "默认目标不是单开发 bot：" + entry.name + "/" + entry.role);
  check(entry.label === "ABAP 开发 bot", "默认 bot 标签不对：" + entry.label);
  check(entry.status === "installed" && entry.ok === true, "状态不对：" + entry.status);
  check(entry.actions.some((action) => action.startsWith("payload:written")), "actions 缺 payload：" + entry.actions.join(","));
  check(entry.actions.includes("mcp:added"), "actions 缺 mcp:added");
  check(json.bot === "abap-atlas" && json.botId === "bot-id-abap-atlas" && json.botHome === botHome, "顶层镜像字段不对");
  check(json.soul.action === "written" && json.memory.action === "written", "SOUL/MEMORY 应写入");
  check(json.mcp.status === "added", "顶层 MCP 状态不对：" + json.mcp.status);
  const skill = path.join(botHome, "skills", "abap-atlas");
  for (const rel of ["SKILL.md", "cards/abap-report/card.md", ".manifest.json"]) {
    check(exists(skill, rel), "缺 " + rel);
  }
  check(text(botHome, "SOUL.md") === SOUL_TEMPLATE, "SOUL 不是模板");
  check(text(botHome, "MEMORY.md") === MEMORY_TEMPLATE, "MEMORY 不是种子模板");
  check(!exists(botHome, "AGENTS.md") && !exists(botHome, "CLAUDE.md"), "写了不该写的入口文件");
  const manifest = JSON.parse(text(skill, ".manifest.json"));
  check(manifest.mode === "orca", "manifest.mode 不是 orca");
  check(manifest.botName === "abap-atlas" && manifest.botRole === "main", "manifest bot 字段不对");
  check(manifest.botId === "bot-id-abap-atlas" && manifest.botHome === botHome, "manifest botId/botHome 不对");
  check(manifest.mcp?.status === "added" && manifest.mcp?.addedByInstaller === true, "manifest.mcp 不对");
  check(manifest.mcp?.command === mcpCommand && manifest.mcp?.configPath === configFile, "manifest.mcp 命令/配置不对");
  const adds = mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add");
  check(adds.length === 1, "tools add 调用次数不对：" + adds.length);
  check(adds[0][adds[0].indexOf("--bot") + 1] === "abap-atlas", "tools add --bot 不对");
  check(adds[0][adds[0].indexOf("--name") + 1] === "abap-atlas", "tools add --name 不对");
  check(adds[0][adds[0].indexOf("--source") + 1] === mcpCommand, "tools add --source 不对");
  check(!exists(path.join(home, ".orca", "bots", "abap-atlas", "skills", "abap-atlas")), "写到了诱饵目录");
  check(exists(otherSkill), "动了其它 skill");
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "set"), "默认不该调 orca bot set");

  const doctor = cli(["doctor", "--orca", "--json"], { env, cwd: box });
  check(doctor.code === 0, "doctor 失败：" + doctor.out);
  const doctorJson = parseJson(doctor);
  check(doctorJson.ok === true && doctorJson.bots.length === 1, "doctor 单 bot 字段不对");
  check(doctorJson.pending.length === 0, "doctor 不应有 pending");
  check(doctorJson.bot === "abap-atlas" && doctorJson.botHome === botHome, "doctor 顶层字段不对");
  check(doctorJson.rows.every((row) => row.level !== "fail"), "doctor 有失败行：" + JSON.stringify(doctorJson.rows));
  for (const label of ["bot skill", "安装记录", "abap-atlas MCP", "配置文件", "SOUL.md", "MEMORY.md"]) {
    check(doctorJson.bots[0].rows.some((row) => row.label === label && row.level === "ok"), "doctor 没检查 " + label);
  }
  check(doctorJson.rows.some((row) => row.label === "abap-atlas MCP" && row.level === "ok"), "doctor 顶层 rows 缺 MCP");
  check(doctorJson.rows.some((row) => row.label === "bot skill" && row.level === "ok"), "doctor 顶层 rows 缺 bot skill");

  const removed = cli(["uninstall", "--orca", "--apply", "--json"], { env, cwd: box });
  check(removed.code === 0, "卸载失败：" + removed.out);
  const removedJson = parseJson(removed);
  check(removedJson.ok === true, "卸载 JSON ok 不对");
  check(removedJson.bots.length === 1, "卸载 bots 数量不对");
  check(removedJson.bot === "abap-atlas" && removedJson.bots[0].status === "removed", "卸载状态不对");
  const rms = mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "rm");
  check(rms.length === 1, "tools rm 调用次数不对：" + rms.length);
  check(JSON.stringify(rms[0]) === JSON.stringify(["bot", "tools", "rm", "abap-atlas", "--bot", "abap-atlas", "--json"]), "tools rm 参数不对：" + JSON.stringify(rms[0]));
  check(!exists(skill, "SKILL.md"), "卸载没删 skill 文件");
  check(!exists(skill, ".manifest.json"), "卸载没删 manifest");
  check(exists(botHome, "SOUL.md") && exists(botHome, "MEMORY.md"), "卸载删了 SOUL/MEMORY");
  check(fs.existsSync(botHome), "卸载删了 bot home");
  check(exists(otherSkill), "卸载动了其它 skill");
  return null;
});

test("Orca：默认 bot 缺失时零写入失败并给单个创建指引", () => {
  const { box, home, env, mock } = orcaSingleBox("team-nomain", { missing: true });
  const run = cli(["install", "--orca", "--apply", "--json", "--mcp-command", "npx -y abap-atlas"], { env, cwd: box });
  check(run.code === 1, "bot 缺失应非零退出，实际 " + run.code);
  check(run.stderr === "", "JSON 模式 stderr 不为空：" + run.stderr);
  const json = parseJson(run);
  check(json.ok === false, "bot 缺失 JSON ok 应为 false");
  check(json.bots.length === 1 && json.bots[0].name === "abap-atlas", "缺失结果不是单个 abap-atlas");
  check(json.bots[0].status === "missing" && json.bots[0].actions.includes("create-bot"), "缺失 bot 状态不对");
  check(json.missingBots.length === 1 && json.missingBots[0].name === "abap-atlas", "missingBots 不对");
  check(json.pending.length === 1, "pending 不对");
  const createCommand = json.missingBots[0].createCommand;
  const target = ORCA_BOTS[0];
  check(createCommand.includes('orca bot create --offer --name "abap-atlas"'), "创建命令没点名默认 bot：" + createCommand);
  check(createCommand.includes(`--purpose "${target.purpose}"`), "创建命令用途不对：" + createCommand);
  check(createCommand.includes("--agent dsh") && createCommand.includes("path:<你的 ABAP 项目父目录>"), "创建命令缺参数：" + createCommand);
  const step = json.steps.find((entry) => entry.step === "bot");
  check(step && step.ok === false && step.guidance.includes("orca bot create --offer"), "缺创建指引");
  check(step.guidance.includes("没有写任何文件") && step.guidance.includes("创建完成后重新运行本命令"), "创建指引不完整：" + step.guidance);
  check(fs.readdirSync(home).every((entry) => entry === ".orca"), "bot 缺失时写了文件：" + fs.readdirSync(home).join(", "));
  check(!mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools"), "bot 缺失时调了 tools");

  const doctor = cli(["doctor", "--orca", "--json"], { env, cwd: box });
  check(doctor.code === 1, "缺 bot 时 doctor 应非零退出");
  const doctorJson = parseJson(doctor);
  check(doctorJson.ok === false && doctorJson.pending.length === 1 && doctorJson.pending[0].name === "abap-atlas", "doctor pending 不对");
  check(doctorJson.pending[0].createCommand.includes('--name "abap-atlas"'), "doctor pending 缺创建命令");
  check(doctorJson.bots.length === 1 && doctorJson.bots[0].status === "missing", "doctor 缺失 bot 状态不对");

  const removed = cli(["uninstall", "--orca", "--apply", "--json"], { env, cwd: box });
  check(removed.code === 1, "缺 bot 时卸载应非零退出");
  const removedJson = parseJson(removed);
  check(removedJson.ok === false && removedJson.error.message.includes("abap-atlas"), "卸载缺 bot 指引不对");
  return null;
});

test("Orca：--bot <自定义名> 只针对该单个 bot", () => {
  const name = "abap-atlas-dev";
  const { box, home, env, mock, botHomes } = orcaSingleBox("team-single-custom", { botName: name });
  const botHome = botHomes[name];
  const run = cli(
    ["install", "--orca", "--bot", name, "--apply", "--json", "--mcp-command", "npx -y abap-atlas"],
    { env, cwd: box },
  );
  check(run.code === 0, "自定义单 bot 安装失败：" + run.out);
  const json = parseJson(run);
  check(json.ok === true && json.bots.length === 1, "自定义单 bot bots 数量不对");
  const entry = json.bots[0];
  check(entry.name === name && entry.role === "custom" && entry.label === "指定 bot", "自定义单 bot 角色不对：" + entry.name + "/" + entry.role);
  check(entry.status === "installed" && entry.ok === true, "自定义单 bot 状态不对");
  check(json.bot === name && json.botId === `bot-id-${name}`, "自定义单 bot 顶层镜像字段不对");
  check(text(botHome, "SOUL.md") === SOUL_TEMPLATE, "自定义单 bot SOUL 不是模板");
  check(text(botHome, "MEMORY.md") === MEMORY_TEMPLATE, "自定义单 bot MEMORY 不是种子模板");
  const manifest = JSON.parse(text(botHome, "skills", "abap-atlas", ".manifest.json"));
  check(manifest.botRole === "custom" && manifest.botName === name, "自定义单 bot manifest 不对");
  check(!exists(home, ".orca", "bots", "abap-atlas"), "自定义单 bot 写了默认 bot 目录");
  const adds = mock.read().calls.filter((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "add");
  check(adds.length === 1 && adds[0][adds[0].indexOf("--bot") + 1] === name, "自定义单 bot tools add 不对");

  const doctor = cli(["doctor", "--orca", "--bot", name, "--json"], { env, cwd: box });
  check(doctor.code === 0, "自定义单 bot doctor 失败：" + doctor.out);
  const doctorJson = parseJson(doctor);
  check(doctorJson.ok === true && doctorJson.bots.length === 1 && doctorJson.bots[0].name === name, "自定义单 bot doctor bots 不对");
  const removed = cli(["uninstall", "--orca", "--bot", name, "--apply", "--json"], { env, cwd: box });
  check(removed.code === 0, "自定义单 bot 卸载失败：" + removed.out);
  check(!exists(botHome, "skills", "abap-atlas", "SKILL.md"), "自定义单 bot 卸载没删 skill");
  check(exists(botHome, "SOUL.md"), "自定义单 bot 卸载删了 SOUL");

  const missingBox = orcaSingleBox("team-single-missing", { missing: true });
  const miss = cli(["install", "--orca", "--bot", "abap-atlas-dev", "--apply", "--json"], { env: missingBox.env, cwd: missingBox.box });
  check(miss.code === 1, "自定义单 bot 缺失应非零退出，实际 " + miss.code);
  const missJson = parseJson(miss);
  const missStep = missJson.steps.find((step) => step.step === "bot");
  check(missStep && missStep.guidance.includes('orca bot create --offer --name "abap-atlas-dev"'), "自定义单 bot 缺失缺创建命令");
  check(!missingBox.mock.read().calls.some((call) => call[0] === "bot" && call[1] === "tools"), "自定义单 bot 缺失调了 tools");
  return null;
});

test("Orca：--skills-only 只写 skill 包体与 manifest，不碰外部 SOUL/MEMORY/MCP", () => {
  const name = "external-bot";
  const { env, box, mock, botHome } = orcaBox("orca-skills-only", {
    bots: [{ id: "bot-id-external", name }],
    tools: { [name]: { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-external", name },
  });
  const customSoul = "控制面维护的 SOUL\n";
  const customMemory = "# Memory\n\n- 控制面维护的事实\n";
  fs.writeFileSync(path.join(botHome, "SOUL.md"), customSoul, "utf8");
  fs.writeFileSync(path.join(botHome, "MEMORY.md"), customMemory, "utf8");
  const otherSkill = path.join(botHome, "skills", "other-skill", "SKILL.md");
  fs.mkdirSync(path.dirname(otherSkill), { recursive: true });
  fs.writeFileSync(otherSkill, "other skill\n", "utf8");

  const run = cli(["install", "--orca", "--skills-only", "--bot", name, "--apply", "--json"], { env, cwd: box });
  check(run.code === 0, "skills-only 安装失败：" + run.out);
  const json = parseJson(run);
  check(json.ok === true && json.dryRun === false, "skills-only JSON 字段不对");
  check(json.bots.length === 1, "skills-only bots 数量不对");
  const entry = json.bots[0];
  check(entry.name === name && entry.status === "installed" && entry.ok === true, "skills-only bot 状态不对");
  check(entry.role === "custom", "非清单 bot 角色应为 custom：" + entry.role);
  for (const action of ["payload:written:", "soul:skipped", "memory:skipped", "mcp:skipped", "manifest:written"]) {
    check(entry.actions.some((item) => (action.endsWith(":") ? item.startsWith(action) : item === action)), "actions 缺 " + action + "：" + entry.actions.join(","));
  }
  const skill = path.join(botHome, "skills", "abap-atlas");
  for (const rel of ["SKILL.md", "cards/abap-report/card.md", "knowledge", "contracts", ".manifest.json"]) {
    check(exists(skill, rel), "skills-only 缺 " + rel);
  }
  check(text(botHome, "SOUL.md") === customSoul, "skills-only 覆写了外部 SOUL");
  check(text(botHome, "MEMORY.md") === customMemory, "skills-only 覆写了外部 MEMORY");
  check(exists(otherSkill), "skills-only 动了其它 skill");
  const manifest = JSON.parse(text(skill, ".manifest.json"));
  check(manifest.mode === "orca" && manifest.skillsOnly === true, "manifest 未记 skillsOnly");
  check(manifest.botId === "bot-id-external" && manifest.botName === name && manifest.botRole === "custom", "manifest bot 字段不对");
  check(manifest.soulHash === null && manifest.memoryHash === null, "skills-only 不该写 SOUL/MEMORY 哈希");
  check(manifest.mcp?.status === "skipped" && manifest.mcp?.addedByInstaller === false, "skills-only manifest.mcp 不对");
  let calls = mock.read().calls;
  check(!calls.some((call) => call[0] === "bot" && call[1] === "tools"), "skills-only 调了 tools");
  check(!calls.some((call) => call[0] === "bot" && call[1] === "set"), "skills-only 调了 bot set");

  const doctor = cli(["doctor", "--orca", "--bot", name, "--json"], { env, cwd: box });
  check(doctor.code === 0, "skills-only doctor 失败：" + doctor.out);
  const doctorJson = parseJson(doctor);
  const doctorBot = doctorJson.bots[0];
  check(doctorBot.status === "ok" && doctorBot.ok === true, "skills-only doctor 状态不对：" + doctorBot.status);
  check(doctorBot.rows.some((row) => row.label === "abap-atlas MCP" && row.level === "ok" && /skills-only/.test(row.detail)), "doctor 未标明 skills-only MCP 跳过");
  check(doctorBot.rows.some((row) => row.label === "SOUL.md" && row.level === "ok" && /skills-only/.test(row.detail)), "doctor 未标明 skills-only SOUL 跳过");
  calls = mock.read().calls;
  check(!calls.some((call) => call[0] === "bot" && call[1] === "tools"), "skills-only doctor 读了 tools");

  const removed = cli(["uninstall", "--orca", "--bot", name, "--apply", "--json"], { env, cwd: box });
  check(removed.code === 0, "skills-only 卸载失败：" + removed.out);
  check(!exists(skill, "SKILL.md") && !exists(skill, ".manifest.json"), "skills-only 卸载没删 skill/manifest");
  check(text(botHome, "SOUL.md") === customSoul && text(botHome, "MEMORY.md") === customMemory, "skills-only 卸载动了外部 SOUL/MEMORY");
  calls = mock.read().calls;
  check(!calls.some((call) => call[0] === "bot" && call[1] === "tools" && call[2] === "rm"), "skills-only 卸载调了 tools rm");
  return null;
});

test("Orca：--force-soul 覆盖保留的 SOUL 并先备份，MEMORY 仍保护", () => {
  const botName = "abap-atlas";
  const { env, box, botHome } = orcaBox("orca-force-soul", {
    bots: [{ id: "bot-id-fs", name: botName }],
    tools: { [botName]: { own: [], inherited: [], hostMcpServers: false } },
    botMeta: { id: "bot-id-fs", name: botName },
  });
  const initialSoul = "Orca offer 生成的初始 SOUL\n";
  const customMemory = "# Memory\n\n- 用户保留的事实\n";
  fs.writeFileSync(path.join(botHome, "SOUL.md"), initialSoul, "utf8");
  fs.writeFileSync(path.join(botHome, "MEMORY.md"), customMemory, "utf8");
  const baseArgs = ["install", "--orca", "--json", "--mcp-command", "npx -y abap-atlas"];

  const keep = cli([...baseArgs, "--apply"], { env, cwd: box });
  check(keep.code === 0, "无开关安装失败：" + keep.out);
  const keepJson = parseJson(keep);
  check(keepJson.bots[0].soul.action === "preserved", "无开关应保留 SOUL：" + keepJson.bots[0].soul.action);
  check(keepJson.bots[0].memory.action === "preserved", "无开关应保留 MEMORY：" + keepJson.bots[0].memory.action);
  check(text(botHome, "SOUL.md") === initialSoul, "无开关改了 SOUL");
  check(!fs.readdirSync(botHome).some((name) => name.startsWith("SOUL.md.") && name.endsWith(".bak")), "无开关产生了 SOUL 备份");

  const preview = cli([...baseArgs, "--force-soul"], { env, cwd: box });
  check(preview.code === 0, "--force-soul 预演失败：" + preview.out);
  const previewJson = parseJson(preview);
  check(previewJson.dryRun === true && previewJson.ok === true, "--force-soul 预演 JSON 不对");
  const previewBot = previewJson.bots[0];
  check(previewBot.soul.action === "write" && previewBot.soul.forced === true, "--force-soul 预演 soul 应标将覆盖");
  check(previewBot.warnings.some((item) => item.includes("--force-soul")), "--force-soul 预演缺 warning：" + previewBot.warnings.join(" | "));
  check(previewJson.warnings.some((item) => item.includes("--force-soul")), "--force-soul 预演顶层缺 warning");
  const previewSoulStep = previewBot.steps.find((step) => step.step === "soul");
  check(previewSoulStep && previewSoulStep.warning === true, "--force-soul 预演 soul 步骤缺 warning");
  check(text(botHome, "SOUL.md") === initialSoul, "--force-soul 预演改了 SOUL");
  check(!fs.readdirSync(botHome).some((name) => name.startsWith("SOUL.md.") && name.endsWith(".bak")), "--force-soul 预演产生了备份");

  const forced = cli([...baseArgs, "--force-soul", "--apply"], { env, cwd: box });
  check(forced.code === 0, "--force-soul 安装失败：" + forced.out);
  const forcedJson = parseJson(forced);
  const forcedBot = forcedJson.bots[0];
  check(forcedBot.soul.action === "written" && forcedBot.soul.forced === true, "--force-soul 结果 soul 不对：" + JSON.stringify(forcedBot.soul));
  check(forcedBot.actions.includes("soul:forced"), "--force-soul actions 缺 soul:forced");
  check(text(botHome, "SOUL.md") === SOUL_TEMPLATE, "--force-soul 没写 bot 模板");
  check(text(botHome, "MEMORY.md") === customMemory, "--force-soul 改了 MEMORY");
  check(forcedBot.memory.action === "preserved", "MEMORY 应 preserved：" + forcedBot.memory.action);
  const backupPath = forcedBot.soul.backup;
  check(typeof backupPath === "string" && fs.existsSync(backupPath), "--force-soul 没备份旧 SOUL：" + backupPath);
  check(path.basename(backupPath).startsWith("SOUL.md.") && backupPath.endsWith(".bak"), "SOUL 备份命名不对：" + backupPath);
  check(readText(backupPath) === initialSoul, "SOUL 备份内容不对");
  check(forcedBot.backups.includes(backupPath), "结果 backups 未记录 SOUL 备份");
  const manifest = JSON.parse(text(botHome, "skills", "abap-atlas", ".manifest.json"));
  check(manifest.soulHash === sha(SOUL_TEMPLATE), "manifest.soulHash 没记模板哈希");
  check(manifest.memoryHash === null, "manifest.memoryHash 不该变：" + manifest.memoryHash);
  return null;
});

// ── 运行 ──────────────────────────────────────────────────────────────────

function botHomeExists(dir) {
  return fs.existsSync(dir) && fs.statSync(dir).isDirectory();
}

function cleanupBoxes() {
  for (const dir of boxes.splice(0)) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // 沙箱删不掉不影响结论：它在临时目录里，系统会收。
    }
  }
}

function runCase(item) {
  let problem = null;
  try {
    problem = item.fn();
  } catch (error) {
    problem = String(error && error.message ? error.message : error);
  }
  return problem ? String(problem) : null;
}

const RESULT_MARKER = "@@AAS_CLI_CASE@@";

/** 并发上限：默认取可用 CPU 的 60%（1 核串行，其余 2–10），可用 AAS_CLI_TEST_CONCURRENCY 覆盖。 */
function caseConcurrency() {
  const raw = process.env.AAS_CLI_TEST_CONCURRENCY;
  if (raw && /^\d+$/.test(raw) && Number(raw) >= 1) return Number(raw);
  const cpu =
    (typeof os.availableParallelism === "function" ? os.availableParallelism() : os.cpus().length) || 1;
  if (cpu <= 1) return 1;
  return Math.min(10, Math.max(2, Math.ceil(cpu * 0.6)));
}

function runCaseChild(index) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "--case", String(index)], {
      cwd: PACK,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    let settled = false;
    const finish = (code, signal, spawnError = null) => {
      if (settled) return;
      settled = true;
      let payload = null;
      const line = stdout
        .split(/\r?\n/)
        .reverse()
        .find((entry) => entry.startsWith(RESULT_MARKER));
      if (line) {
        try {
          payload = JSON.parse(line.slice(RESULT_MARKER.length));
        } catch {
          payload = null;
        }
      }
      let problem;
      if (payload && payload.ok === true && code === 0) problem = null;
      else if (payload && payload.problem) problem = String(payload.problem);
      else {
        const detail =
          (spawnError ? String(spawnError.message) : (stderr || stdout).trim().slice(-800)) || "无输出";
        problem =
          "子进程异常退出（exit " + code + (signal ? "，signal " + signal : "") + "）：" + detail;
      }
      resolve({ name: cases[index].name, problem });
    };
    child.on("error", (error) => finish(-1, null, error));
    child.on("close", (code, signal) => finish(code, signal));
  });
}

async function runAll() {
  const total = cases.length;
  const limit = Math.min(caseConcurrency(), Math.max(1, total));
  const results = new Array(total);
  let next = 0;
  let failed = 0;
  let printed = 0;
  const flush = () => {
    while (printed < total && results[printed]) {
      const { name, problem } = results[printed];
      if (problem) {
        failed += 1;
        console.log(`FAIL ${name} — ${problem}`);
      } else {
        console.log(`PASS ${name}`);
      }
      printed += 1;
    }
  };
  const workers = Array.from({ length: limit }, async () => {
    while (next < total) {
      const index = next;
      next += 1;
      results[index] = await runCaseChild(index);
      flush();
    }
  });
  await Promise.all(workers);
  console.log(`\n${total - failed}/${total} 通过`);
  if (failed) process.exitCode = 1;
}

if (process.argv[2] === "--case") {
  const index = Number(process.argv[3]);
  const item = Number.isInteger(index) && index >= 0 && index < cases.length ? cases[index] : null;
  let problem;
  try {
    problem = item ? runCase(item) : "未知用例索引：" + process.argv[3];
  } finally {
    cleanupBoxes();
  }
  process.stdout.write(RESULT_MARKER + JSON.stringify({ ok: !problem, problem }) + "\n");
  if (problem) process.exitCode = 1;
} else {
  await runAll();
}
