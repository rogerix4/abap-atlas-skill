#!/usr/bin/env node
// 一处改、两处同步：关系图只来自 config/mcp-contract.json，本脚本把同一个块写进
//   abap-atlas-skill/README.md
//   abap-atlas/README.md、README.zh-CN.md
// 的标记块里。用法：
//   node tools/sync-contract.mjs               写回（本地有 abap-atlas 时两边一起写）
//   node tools/sync-contract.mjs --check       只校验，不一致退出 1
//   node tools/sync-contract.mjs --atlas <路径> 指定 abap-atlas 仓库位置
import fs from "node:fs";
import path from "node:path";
import { PACK, readText, writeText } from "./lib.mjs";
import {
  ATLAS_README_FILES,
  findAtlasRoot,
  loadContract,
  renderContractBlock,
  replaceContractBlock,
} from "./contract.mjs";

const args = process.argv.slice(2);
const check = args.includes("--check");
const atlasArg = args.includes("--atlas") ? args[args.indexOf("--atlas") + 1] : null;
const contract = loadContract();
const block = renderContractBlock(contract);
const atlasRoot = atlasArg ? path.resolve(atlasArg) : findAtlasRoot(contract);

const targets = [path.join(PACK, "README.md")];
if (atlasRoot) {
  for (const name of ATLAS_README_FILES) {
    const file = path.join(atlasRoot, name);
    if (fs.existsSync(file)) targets.push(file);
  }
}

let changed = 0;
let missing = 0;
for (const file of targets) {
  const text = readText(file);
  const next = replaceContractBlock(text, block);
  if (next === null) {
    console.error(`缺标记：${file}`);
    missing += 1;
    continue;
  }
  if (next === text) continue;
  if (check) {
    console.error(`契约块与生成结果不一致：${file}`);
  } else {
    writeText(file, next);
    console.log(`已更新 ${file}`);
  }
  changed += 1;
}

if (!atlasRoot) {
  console.warn("未找到 abap-atlas 仓库（--atlas / ABAP_ATLAS_HOME / ../abap-atlas），只处理了 skill 的 README");
}
if (missing || (check && changed)) process.exit(1);
console.log("OK 契约块一致");
