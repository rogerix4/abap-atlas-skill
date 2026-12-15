#!/usr/bin/env node
// 把一条用例的附件落到临时目录，并把路径打出来 —— 评测材料不进包目录。
//
//   node evals/fixture.mjs <题 id>
//
// 用例形状（`evals/cases/<id>.json`）：
//   { "id": "...", "skill": "...", "prompt": "...", "expected_output": "...",
//     "assertions": [ { "via": "lint:<规则名>" } ],
//     "attachment": { "files": [ { "name": "fs.md", "content": "..." } ] } }
//
// 用例在 `evals/cases/`；附件落到临时目录，产物不进包目录。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const id = process.argv[2];
if (!id) {
  console.error("用法：node evals/fixture.mjs <题 id>");
  process.exit(2);
}

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const caseFile = path.join(here, "cases", `${id}.json`);
if (!fs.existsSync(caseFile)) {
  console.error(`没有这条用例：evals/cases/${id}.json`);
  process.exit(1);
}

const testCase = JSON.parse(fs.readFileSync(caseFile, "utf8"));
const files = testCase.attachment?.files ?? [];
if (files.length === 0) {
  console.log(`（${id} 没有附件）`);
  process.exit(0);
}

const target = path.join(os.tmpdir(), "abap-atlas-skill-eval", id);
fs.mkdirSync(target, { recursive: true });
for (const file of files) {
  const name = path.basename(String(file.name ?? "attachment.txt"));
  fs.writeFileSync(path.join(target, name), String(file.content ?? ""));
  console.log(path.join(target, name));
}
