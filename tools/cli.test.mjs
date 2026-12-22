// 安装 / 卸载 / 自检脚本的行为测试：每个用例一个临时沙箱，不碰真实 home。
// 用法：node tools/cli.test.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { PACK, readText } from "./lib.mjs";

const CLI = path.join(PACK, "bin", "cli.mjs");
const CARD_COUNT = fs
  .readdirSync(path.join(PACK, "cards"), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(PACK, "cards", entry.name, "SKILL.md")))
  .length;

const boxes = [];
const sandbox = (label) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aas-cli-" + label + "-"));
  boxes.push(dir);
  return dir;
};

/** 跑一次 CLI。`env` 覆盖进程环境（用户级用例靠它把 home 指进沙箱）。 */
function cli(args, { env = {}, cwd = PACK } = {}) {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
  return { code: result.status, out: (result.stdout ?? "") + (result.stderr ?? "") };
}

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const exists = (...parts) => fs.existsSync(path.join(...parts));
const text = (...parts) => readText(path.join(...parts));
const skillOf = (root) => path.join(root, ".agents", "skills", "abap-atlas");
const agentOf = (root) => path.join(root, ".github", "agents", "abap-atlas.agent.md");
const sha = (value) => createHash("sha256").update(value, "utf8").digest("hex");

/** 用户级沙箱：把 home 与 VS Code 的 user prompts 根都指进沙箱（Windows 走 USERPROFILE / APPDATA，其他走 HOME / XDG_CONFIG_HOME）。 */
function userBox(label) {
  const box = sandbox(label);
  const home = path.join(box, "home");
  const copilot = path.join(box, "copilot");
  const promptsRoot = process.platform === "win32" ? path.join(box, "appdata") : path.join(box, "config");
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(copilot, { recursive: true });
  fs.mkdirSync(path.join(promptsRoot, "Code", "User", "prompts"), { recursive: true });
  const env = { USERPROFILE: home, HOME: home, COPILOT_HOME: copilot };
  if (process.platform === "win32") env.APPDATA = promptsRoot;
  else env.XDG_CONFIG_HOME = promptsRoot;
  return { box, home, copilot, appdata: promptsRoot, env };
}

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

// ── 工作区 ────────────────────────────────────────────────────────────────

test("预演不落盘", () => {
  const ws = sandbox("dry");
  const run = cli(["install", "--target", ws]);
  check(run.code === 0, "预演退出码不是 0：" + run.out);
  check(/这是预演/.test(run.out), "预演没提示");
  check(!exists(ws, ".agents"), "预演写了文件");
  check(!exists(ws, ".github"), "预演写了 .github");
  return null;
});

test("工作区默认只装一个 .agents skill 目录，不写 agent", () => {
  const ws = sandbox("shape");
  const run = cli(["install", "--target", ws, "--apply"]);
  check(run.code === 0, "安装失败：" + run.out);
  const skill = skillOf(ws);
  for (const rel of ["SKILL.md", "VERSION", ".manifest.json", "cards", "knowledge", "contracts", "templates", "config", "tools"]) {
    check(exists(skill, rel), "缺 " + rel);
  }
  const cards = fs
    .readdirSync(path.join(skill, "cards"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory()).length;
  check(cards === CARD_COUNT, `卡片数 ${cards} ≠ 包内 ${CARD_COUNT}`);
  const top = fs.readdirSync(ws).sort();
  check(JSON.stringify(top) === JSON.stringify([".agents"]), "工作区多写了东西：" + top.join(", "));
  check(!exists(ws, ".github"), "默认不该写 .github（agent 只在 --for 含 copilot 时装）");
  for (const foreign of ["copilot-instructions.md", "CLAUDE.md", "AGENTS.md", "GEMINI.md"]) {
    check(!exists(ws, foreign), "默认写了全局入口 " + foreign);
  }
  check(!exists(ws, ".cursor"), "默认写了 .cursor");
  return null;
});

test("--for copilot：包体在 .github/skills 并装 agent", () => {
  const ws = sandbox("forcopilot");
  const run = cli(["install", "--target", ws, "--apply", "--for", "copilot"]);
  check(run.code === 0, "安装失败：" + run.out);
  const skill = path.join(ws, ".github", "skills", "abap-atlas");
  check(exists(skill, "SKILL.md"), "Copilot 的 skill 根里没有包体");
  check(exists(skill, "cards"), "Copilot 的 skill 根里没有 cards");
  check(exists(agentOf(ws)), "缺 agent");
  const top = fs.readdirSync(path.join(ws, ".github")).sort();
  check(JSON.stringify(top) === JSON.stringify(["agents", "skills"]), ".github 下多写了东西：" + top.join(", "));
  check(!exists(ws, ".agents"), "--for copilot 时不该碰 .agents");
  return null;
});

test("装好的副本自己能过检查", () => {
  const ws = sandbox("selfcheck");
  cli(["install", "--target", ws, "--apply"]);
  const skill = skillOf(ws);
  const run = spawnSync(process.execPath, [path.join(skill, "tools", "check.mjs")], {
    cwd: skill,
    encoding: "utf8",
  });
  const out = (run.stdout ?? "") + (run.stderr ?? "");
  check(run.status === 0, "副本自检失败：" + out.slice(-400));
  return null;
});

test("重装幂等：第二次写 0 个文件", () => {
  const ws = sandbox("idempotent");
  cli(["install", "--target", ws, "--apply"]);
  const run = cli(["install", "--target", ws, "--apply"]);
  check(run.code === 0, "重装失败：" + run.out);
  check(/已写入 0 处/.test(run.out), "重装又写了文件：" + run.out);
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
  fs.mkdirSync(path.dirname(agentOf(ws)), { recursive: true });
  fs.writeFileSync(agentOf(ws), "MY OWN AGENT\n", "utf8");
  const run = cli(["install", "--target", ws, "--apply", "--for", "copilot"]);
  check(text(agentOf(ws)) === "MY OWN AGENT\n", "默认覆盖了外来文件");
  check(/外来同名文件/.test(run.out), "没提示外来同名文件");
  const forced = cli(["install", "--target", ws, "--apply", "--for", "copilot", "--force"]);
  check(forced.code === 0, "--force 失败：" + forced.out);
  check(text(agentOf(ws)) !== "MY OWN AGENT\n", "--force 没覆盖");
  const backups = fs.readdirSync(path.dirname(agentOf(ws))).filter((name) => name.endsWith(".bak"));
  check(backups.length === 1, "--force 没留备份");
  return null;
});

test("本地改过的包体：重装保留，doctor 报漂移，卸载不删", () => {
  const ws = sandbox("local");
  cli(["install", "--target", ws, "--apply"]);
  const skill = skillOf(ws);
  const card = path.join(skill, "cards", CARD_COUNT ? fs.readdirSync(path.join(skill, "cards"))[0] : "", "SKILL.md");
  fs.appendFileSync(card, "\n<!-- 本地改动 -->\n", "utf8");
  const run = cli(["install", "--target", ws, "--apply"]);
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

test("--client claude 只加标记块，卸载摘块不伤原文", () => {
  const ws = sandbox("client");
  fs.writeFileSync(path.join(ws, "CLAUDE.md"), "# 我自己的文件\n\n用户内容\n", "utf8");
  const run = cli(["install", "--target", ws, "--apply", "--client", "claude"]);
  check(run.code === 0, "安装失败：" + run.out);
  const withBlock = text(ws, "CLAUDE.md");
  check(withBlock.startsWith("# 我自己的文件"), "改动了文件开头");
  check(withBlock.includes("<!-- abap-atlas-skill:begin -->"), "没写标记块");
  const removed = cli(["uninstall", "--target", ws, "--apply"]);
  const after = text(ws, "CLAUDE.md");
  check(!after.includes("abap-atlas-skill:begin"), "卸载没摘掉标记块");
  check(after.includes("用户内容"), "摘块时删了用户内容");
  check(removed.code === 0, "卸载失败：" + removed.out);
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

// ── 多家 skill 根（--for） ──────────────────────────────────────────

test("--for claude：包体直接装在 .claude/skills 下，不装 agent", () => {
  const ws = sandbox("forclaude");
  const run = cli(["install", "--target", ws, "--apply", "--for", "claude"]);
  check(run.code === 0, "安装失败：" + run.out);
  const root = path.join(ws, ".claude", "skills", "abap-atlas");
  check(exists(root, "SKILL.md"), "Claude 的 skill 根里没有包体");
  check(exists(root, "cards"), "Claude 的 skill 根里没有 cards");
  check(exists(root, ".manifest.json"), "安装记录不在包体那一份里");
  check(!exists(ws, ".github"), "--for claude 时不该碰 .github");
  return null;
});

test("--for copilot,claude,agents：其余两家只放指向包体的 SKILL.md", () => {
  const ws = sandbox("forall");
  const run = cli(["install", "--target", ws, "--apply", "--for", "copilot,claude,agents"]);
  check(run.code === 0, "安装失败：" + run.out);
  const primary = path.join(ws, ".github", "skills", "abap-atlas");
  check(exists(primary, "cards"), "主包体不在 .github/skills");
  for (const rel of [[".claude", "skills"], [".agents", "skills"]]) {
    const dir = path.join(ws, ...rel, "abap-atlas");
    check(exists(dir, "SKILL.md"), rel.join("/") + " 下没有 SKILL.md");
    check(!exists(dir, "cards"), rel.join("/") + " 下多装了一份包体");
    const shim = text(dir, "SKILL.md");
    const shown = primary.split(path.sep).join("/");
    check(shim.includes(shown), "指针没指向真实包体：" + shim);
    check(/description: "/.test(shim), "指针缺 description，自动路由会失效");
  }
  const doctor = cli(["doctor", "--target", ws]);
  check(doctor.out.includes("（包体）"), "doctor 没报包体");
  check(doctor.out.includes("（指针）"), "doctor 没报指针");
  const removed = cli(["uninstall", "--target", ws, "--apply"]);
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(fs.readdirSync(ws).length === 0, "卸载后还有东西：" + fs.readdirSync(ws).join(", "));
  return null;
});

test("--client windsurf,aider 写两份全局入口，卸载摘干净", () => {
  const ws = sandbox("clients2");
  const run = cli(["install", "--target", ws, "--apply", "--client", "windsurf,aider"]);
  check(run.code === 0, "安装失败：" + run.out);
  check(exists(ws, ".windsurf", "rules", "abap-atlas.md"), "没写 windsurf 规则");
  check(exists(ws, "CONVENTIONS.md"), "没写 aider 的 CONVENTIONS.md");
  check(/always_on/.test(text(ws, ".windsurf", "rules", "abap-atlas.md")), "windsurf 规则缺 always_on");
  const removed = cli(["uninstall", "--target", ws, "--apply"]);
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(!exists(ws, ".windsurf"), "卸载后 .windsurf 还在");
  check(!exists(ws, "CONVENTIONS.md"), "卸载后 CONVENTIONS.md 还在");
  return null;
});

// ── 用户级 ────────────────────────────────────────────────────────────────

test("用户级默认只装一个 ~/.agents skill 目录，不写 agent", () => {
  const { home, copilot, appdata, env } = userBox("user");
  const run = cli(["install", "--user", "--apply"], { env });
  check(run.code === 0, "用户级安装失败：" + run.out);
  const skill = path.join(home, ".agents", "skills", "abap-atlas");
  check(exists(skill, "SKILL.md"), "缺 SKILL.md");
  check(exists(skill, "cards"), "缺 cards");
  check(!exists(copilot, "skills"), "默认不该往 ~/.copilot 写");
  check(!exists(appdata, "Code", "User", "prompts", "abap-atlas.agent.md"), "默认不写 agent（要在 --for 里含 copilot）");
  const top = fs.readdirSync(home);
  check(JSON.stringify(top) === JSON.stringify([".agents"]), "家目录下摊开了：" + top.join(", "));
  for (const legacy of ["knowledge", "contracts", "instructions", "agents", "config"]) {
    check(!exists(home, ".agents", legacy), "用户级又摊了 " + legacy);
  }
  const doctor = cli(["doctor", "--user"], { env });
  check(doctor.code === 0, "doctor --user 退出码不是 0：" + doctor.out);
  const removed = cli(["uninstall", "--user", "--apply"], { env });
  check(removed.code === 0, "用户级卸载失败：" + removed.out);
  check(!exists(skill), "卸载后 skill 目录还在");
  check(fs.readdirSync(home).length === 0, "卸载后 home 里还有东西：" + fs.readdirSync(home).join(", "));
  return null;
});

test("--user --for copilot：包体落到 ~/.copilot/skills 并装 agent", () => {
  const { home, copilot, appdata, env } = userBox("usercopilot");
  const run = cli(["install", "--user", "--apply", "--for", "copilot"], { env });
  check(run.code === 0, "安装失败：" + run.out);
  const skill = path.join(copilot, "skills", "abap-atlas");
  check(exists(skill, "SKILL.md"), "~/.copilot/skills 下没有包体");
  check(exists(skill, "cards"), "~/.copilot/skills 下没有 cards");
  check(exists(appdata, "Code", "User", "prompts", "abap-atlas.agent.md"), "缺 user prompts 的 agent");
  check(!exists(home, ".agents"), "--for copilot 时不该碰 ~/.agents");
  const doctor = cli(["doctor", "--user"], { env });
  check(doctor.code === 0, "doctor --user 退出码不是 0：" + doctor.out);
  const removed = cli(["uninstall", "--user", "--apply"], { env });
  check(removed.code === 0, "用户级卸载失败：" + removed.out);
  check(!exists(skill), "卸载后 skill 目录还在");
  check(!exists(appdata, "Code", "User", "prompts", "abap-atlas.agent.md"), "卸载后 agent 还在");
  return null;
});

test("--user 不接受 --client", () => {
  const { env } = userBox("userclient");
  const run = cli(["install", "--user", "--client", "claude"], { env });
  check(run.code === 1, "应拒绝并退出 1，实际 " + run.code);
  check(/不接受 --client/.test(run.out), "没说明原因");
  return null;
});

test("旧版摊开的用户级安装：哈希一致的清掉，改过的留着", () => {
  const { copilot, home, env } = userBox("legacy");
  const oldSheet = path.join(copilot, "knowledge", "old.md");
  const oldCard = path.join(copilot, "skills", "abap-report", "SKILL.md");
  const oldInstructions = path.join(copilot, "instructions", "abap-atlas.instructions.md");
  const touched = path.join(copilot, "knowledge", "mine.md");
  for (const file of [oldSheet, oldCard, oldInstructions, touched]) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, "旧版内容\n", "utf8");
  }
  const manifest = {
    schemaVersion: 1,
    pack: "abap-atlas-skill",
    version: "1.0.0",
    files: {
      [oldSheet]: sha("旧版内容\n"),
      [oldCard]: sha("旧版内容\n"),
      [oldInstructions]: sha("旧版内容\n"),
      [touched]: sha("旧版里我改过的那份（哈希对不上）\n"),
    },
  };
  fs.mkdirSync(path.join(copilot, ".abap-atlas-skill"), { recursive: true });
  fs.writeFileSync(
    path.join(copilot, ".abap-atlas-skill", "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n",
    "utf8",
  );
  const run = cli(["install", "--user", "--apply"], { env });
  check(run.code === 0, "迁移失败：" + run.out);
  check(!exists(oldSheet), "旧知识册没清掉");
  check(!exists(oldCard), "旧卡片没清掉");
  check(!exists(oldInstructions), "旧入口没清掉");
  check(!exists(copilot, ".abap-atlas-skill"), "旧安装记录没清掉");
  check(exists(touched), "改过的旧文件被删了");
  check(exists(home, ".agents", "skills", "abap-atlas", "SKILL.md"), "新 skill 目录没装上");
  return null;
});

test("--user --for claude：包体落到 ~/.claude/skills", () => {
  const box = sandbox("userclaude");
  const claude = path.join(box, "claude");
  const copilot = path.join(box, "copilot", ".copilot");
  const promptsRoot = process.platform === "win32" ? path.join(box, "appdata") : path.join(box, "config");
  fs.mkdirSync(copilot, { recursive: true });
  fs.mkdirSync(path.join(promptsRoot, "Code", "User", "prompts"), { recursive: true });
  const env = { COPILOT_HOME: copilot, CLAUDE_CONFIG_DIR: claude };
  if (process.platform === "win32") env.APPDATA = promptsRoot;
  else env.XDG_CONFIG_HOME = promptsRoot;
  const run = cli(["install", "--user", "--apply", "--for", "claude"], { env });
  check(run.code === 0, "安装失败：" + run.out);
  const root = path.join(claude, "skills", "abap-atlas");
  check(exists(root, "SKILL.md"), "~/.claude/skills 下没有包体");
  check(exists(root, "cards"), "~/.claude/skills 下没有 cards");
  check(!exists(copilot, "skills"), "--for claude 时不该往 ~/.copilot 写");
  const removed = cli(["uninstall", "--user", "--apply"], { env });
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(!exists(claude, "skills"), "卸载后 ~/.claude/skills 还在");
  return null;
});

test("--user --for copilot,agents：第二家只有指针，卸载后两家都干净", () => {
  const box = sandbox("useragents");
  const copilot = path.join(box, ".copilot");
  const agents = path.join(box, ".agents");
  const promptsRoot = process.platform === "win32" ? path.join(box, "appdata") : path.join(box, "config");
  fs.mkdirSync(copilot, { recursive: true });
  fs.mkdirSync(agents, { recursive: true });
  fs.mkdirSync(path.join(promptsRoot, "Code", "User", "prompts"), { recursive: true });
  const env = { COPILOT_HOME: copilot, USERPROFILE: box, HOME: box };
  if (process.platform === "win32") env.APPDATA = promptsRoot;
  else env.XDG_CONFIG_HOME = promptsRoot;
  const run = cli(["install", "--user", "--apply", "--for", "copilot,agents"], { env });
  check(run.code === 0, "安装失败：" + run.out);
  const shim = path.join(agents, "skills", "abap-atlas", "SKILL.md");
  check(fs.existsSync(shim), "~/.agents 下没有指针");
  check(!exists(agents, "skills", "abap-atlas", "cards"), "指针那一份不该带包体");
  check(text(shim).includes(path.join(copilot, "skills", "abap-atlas").split(path.sep).join("/")), "指针没指向 ~/.copilot 的包体");
  check(exists(promptsRoot, "Code", "User", "prompts", "abap-atlas.agent.md"), "缺 user prompts 的 agent");
  const removed = cli(["uninstall", "--user", "--apply"], { env });
  check(removed.code === 0, "卸载失败：" + removed.out);
  check(!exists(agents, "skills"), "卸载后 ~/.agents/skills 还在");
  check(!exists(copilot, "skills"), "卸载后 ~/.copilot/skills 还在");
  check(!exists(promptsRoot, "Code", "User", "prompts", "abap-atlas.agent.md"), "卸载后 agent 还在");
  return null;
});

// ── 运行 ──────────────────────────────────────────────────────────────────

let failed = 0;
for (const item of cases) {
  let problem = null;
  try {
    problem = item.fn();
  } catch (error) {
    problem = String(error && error.message ? error.message : error);
  }
  if (problem) {
    failed += 1;
    console.log(`FAIL ${item.name} — ${problem}`);
  } else {
    console.log(`PASS ${item.name}`);
  }
}
for (const dir of boxes) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // 沙箱删不掉不影响结论：它在临时目录里，系统会收。
  }
}
console.log(`\n${cases.length - failed}/${cases.length} 通过`);
if (failed) process.exitCode = 1;
