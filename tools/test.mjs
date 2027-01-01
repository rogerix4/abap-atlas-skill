// npm test 编排：各子命令只读仓库、互不写共享文件，可并发跑；输出按原顺序整块打印。
// 用法：node tools/test.mjs   任一步非零退出则整体非零退出。
import { spawn } from "node:child_process";
import path from "node:path";
import { PACK } from "./lib.mjs";

const PHASE_A = [
  ["lint.test.mjs"],
  ["cli.test.mjs"],
  ["build-index.mjs", "--check"],
  ["build-routes.mjs", "--check"],
];
const PHASE_B = [
  ["check.mjs"],
  ["check-private.mjs"],
];

function run(args) {
  return new Promise((resolve) => {
    const child = spawn(
      process.execPath,
      args.map((arg, index) => (index === 0 ? path.join(PACK, "tools", arg) : arg)),
      { cwd: PACK, stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
    );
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
    child.on("error", (error) => {
      resolve({ code: -1, stdout, stderr: stderr + String(error.message ?? error) + "\n" });
    });
    child.on("close", (code, signal) => {
      resolve({ code: code ?? (signal ? 1 : 0), stdout, stderr });
    });
  });
}

function report(steps, results) {
  let failed = 0;
  for (let index = 0; index < steps.length; index += 1) {
    const result = results[index];
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.code !== 0) {
      failed += 1;
      if (!result.stdout && !result.stderr) {
        process.stderr.write(`失败：node tools/${steps[index].join(" ")}（exit ${result.code}）\n`);
      }
    }
  }
  return failed;
}

// 第一段（lint / cli / 索引检查）并发；只有它们全过才跑第二段（包检查 / 无私有层检查）。
// 第二段单独跑，避免与 cli 大量子进程争抢时拖慢上游 MCP 启动甚至触发其 10s 超时。
const failedFirst = report(PHASE_A, await Promise.all(PHASE_A.map(run)));
if (failedFirst) {
  process.exitCode = 1;
} else {
  const failedSecond = report(PHASE_B, await Promise.all(PHASE_B.map(run)));
  if (failedSecond) process.exitCode = 1;
}
