#!/usr/bin/env node
// 从卡片 description 生成 knowledge/blocks/*.md 的卡清单块。
// 用法：node tools/build-routes.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { PACK, readText, writeText } from "./lib.mjs";
import {
  BLOCK_ORDER,
  ROUTE_BEGIN,
  ROUTE_END,
  blockFiles,
  loadCards,
  replaceRouteBlock,
  routeProblems,
} from "./routes.mjs";

const check = process.argv.includes("--check");
const cards = loadCards();
const problems = routeProblems(cards);
const files = blockFiles();

let changed = 0;
for (const name of Object.keys(BLOCK_ORDER)) {
  const file = path.join(PACK, "knowledge", "blocks", `${name}.md`);
  if (!fs.existsSync(file)) {
    problems.push(`缺少块地图：knowledge/blocks/${name}.md`);
    continue;
  }
  const text = readText(file);
  const next = replaceRouteBlock(text, name, cards);
  if (next === null) {
    problems.push(`knowledge/blocks/${name}.md 缺少 ${ROUTE_BEGIN}/${ROUTE_END} 标记`);
    continue;
  }
  if (next === text) continue;
  if (check) {
    problems.push(`knowledge/blocks/${name}.md 的路由块与卡片 description 不同步 —— 跑 node tools/build-routes.mjs`);
  } else {
    writeText(file, next);
    changed += 1;
    console.log(`已更新 knowledge/blocks/${name}.md`);
  }
}

const known = new Set(Object.keys(BLOCK_ORDER).map((name) => `knowledge/blocks/${name}.md`));
for (const file of files) {
  const rel = path.relative(PACK, file).replace(/\\/g, "/");
  if (!known.has(rel)) problems.push(`未知块地图：${rel}（未在 BLOCK_ORDER 里登记）`);
}

if (problems.length) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  process.exit(1);
}
if (check) {
  console.log(`OK 块地图路由块已同步（${cards.size} 张卡）`);
} else {
  console.log(`OK 写入块地图路由块（${changed} 个文件，${cards.size} 张卡）`);
}
