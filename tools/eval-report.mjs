#!/usr/bin/env node
// 汇总一次行为评测的 grading.json / timing.json → benchmark.json。
// 用法：node tools/eval-report.mjs <evals/runs/<日期> 目录>
//
// 目录形状（与 agentskills.io 的评测工作区一致）：
//   <run>/<case>/with_skill/{grading.json,timing.json}
//   <run>/<case>/without_skill/{grading.json,timing.json}
//   或 <run>/<case>/{grading.json,timing.json}（记在 default 组）
// 输出：<run>/benchmark.json
import fs from "node:fs";
import path from "node:path";

const runDir = process.argv[2];
if (!runDir) {
  console.error("用法：node tools/eval-report.mjs <evals/runs/<日期> 目录>");
  process.exit(2);
}
const root = path.resolve(runDir);
if (!fs.existsSync(root)) {
  console.error(`目录不存在：${root}`);
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.name === "grading.json") out.push(full);
  }
  return out;
}

const GROUP = /(with_skill|without_skill|old_skill|new_skill)/;
const groups = new Map();
const cases = [];

for (const file of walk(root)) {
  let grading;
  try {
    grading = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    console.error(`跳过无法解析的 ${file}：${error.message}`);
    continue;
  }
  const rel = path.relative(root, file).replace(/\\/g, "/");
  const parts = rel.split("/");
  const groupName = parts.find((part) => GROUP.test(part)) ?? "default";
  const results = Array.isArray(grading) ? grading : grading.assertion_results ?? [];
  const passed = results.filter((row) => row.passed === true).length;
  const total = results.length;
  const timingFile = path.join(path.dirname(file), "timing.json");
  let timing = {};
  if (fs.existsSync(timingFile)) {
    try {
      timing = JSON.parse(fs.readFileSync(timingFile, "utf8"));
    } catch {
      timing = {};
    }
  }
  const row = {
    case: parts.length > 1 ? parts[0] : "(root)",
    group: groupName,
    passed,
    total,
    pass_rate: total ? passed / total : 0,
    total_tokens: Number(timing.total_tokens ?? 0),
    duration_ms: Number(timing.duration_ms ?? 0),
    tool_calls: Number(timing.tool_calls ?? 0),
  };
  cases.push(row);
  const group = groups.get(groupName) ?? { cases: 0, passed: 0, total: 0, tokens: 0, duration: 0, tool_calls: 0 };
  group.cases += 1;
  group.passed += passed;
  group.total += total;
  group.tokens += row.total_tokens;
  group.duration += row.duration_ms;
  group.tool_calls += row.tool_calls;
  groups.set(groupName, group);
}

const summaries = {};
for (const [name, group] of groups) {
  summaries[name] = {
    cases: group.cases,
    assertions_passed: group.passed,
    assertions_total: group.total,
    pass_rate: group.total ? Number((group.passed / group.total).toFixed(4)) : 0,
    total_tokens: group.tokens,
    total_duration_ms: group.duration,
    total_tool_calls: group.tool_calls,
  };
}

const benchmark = { generated_at: new Date().toISOString(), run_dir: root, summaries, cases };
fs.writeFileSync(path.join(root, "benchmark.json"), JSON.stringify(benchmark, null, 2) + "\n", "utf8");
console.log(`OK 写入 ${path.join(root, "benchmark.json")}`);
for (const [name, row] of Object.entries(summaries)) {
  console.log(`${name}: pass ${row.assertions_passed}/${row.assertions_total} (${(row.pass_rate * 100).toFixed(1)}%) · tokens ${row.total_tokens} · ms ${row.total_duration_ms}`);
}
