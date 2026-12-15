// 「没有私有层也能用」的证明，不是承诺。
// 用法：node tools/check-private.mjs   退出码 0 = 三条都成立
//
// 做法：把 ABAP_ATLAS_SKILL_HOME 指到不存在的路径，同时把 HOME / USERPROFILE 也挪走 ——
// 只挪 HOME 不够：作者机器上 ~/.abap-atlas-skill 真实存在，不重定向就测的是「有私有层」那条路。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PACK } from "./lib.mjs";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "abap-atlas-skill-nohome-"));
const env = {
  ...process.env,
  ABAP_ATLAS_SKILL_HOME: path.join(home, "missing"),
  USERPROFILE: home,
  HOME: home,
};

function run(script, args) {
  try {
    const out = execFileSync(process.execPath, [path.join(PACK, script), ...args], {
      cwd: PACK,
      env,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { code: 0, out };
  } catch (error) {
    return {
      code: typeof error.status === "number" ? error.status : -1,
      out: String(error.stdout ?? "") + String(error.stderr ?? ""),
    };
  }
}

const problems = [];

const printed = run("tools/config.mjs", ["--print"]);
if (printed.code !== 0) problems.push(`config --print 退出码 ${printed.code}`);
if (!printed.out.includes("未配置")) problems.push("config --print 没说清「未配置」");

const checked = run("tools/config.mjs", ["--check"]);
if (!checked.out.includes("私有层不存在")) problems.push("config --check 没报「私有层不存在」");
if (/\n\s+at .*\.mjs:\d+/.test(checked.out)) problems.push("config --check 抛了栈迹");

const pack = run("tools/check.mjs", ["--quiet"]);
if (pack.code !== 0) problems.push(`check.mjs 在无私有层下退出码 ${pack.code}`);

fs.rmSync(home, { recursive: true, force: true });

if (problems.length) {
  for (const problem of problems) console.error(`check-private: ${problem}`);
  process.exit(1);
}
console.log("check-private: 3 条全过（打印状态 / 合规检查 / 包结构门）");
