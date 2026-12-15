// 生成 cards/index.json：路由表（名字 · 块 · 体量 · 触发描述）。
// 用法：node tools/build-index.mjs [--check]
import fs from "node:fs";
import path from "node:path";
import { PACK, estTokens, parseFrontmatter, readText } from "./lib.mjs";

const cardsDir = path.join(PACK, "cards");
const outFile = path.join(cardsDir, "index.json");
const BLOCKS = new Set(["abap", "cds", "rap", "shared"]);

// The index is this pack's card list, not every skill in the directory. A user-level install
// lives in `cards/` inside the skill directory; only names this pack owns (its prefixes, or a
// name already in the index) enter the routing table.
let existingNames = new Set();
try {
  if (fs.existsSync(outFile)) {
    existingNames = new Set(JSON.parse(readText(outFile)).cards.map((row) => row[0]));
  }
} catch {
  existingNames = new Set();
}
const OWN_CARD = /^(abap|rap|cds|fs)-/;

const dirs = fs.existsSync(cardsDir)
  ? fs
      .readdirSync(cardsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && (OWN_CARD.test(entry.name) || existingNames.has(entry.name)))
      .map((entry) => entry.name)
      .sort()
  : [];

const rows = [];
const problems = [];

for (const dir of dirs) {
  const file = path.join(cardsDir, dir, "SKILL.md");
  if (!fs.existsSync(file)) {
    problems.push(`cards/${dir} 缺 SKILL.md`);
    continue;
  }
  const text = readText(file);
  const fm = parseFrontmatter(text);
  if (!fm.data?.name) {
    problems.push(`cards/${dir}/SKILL.md 缺 frontmatter name`);
    continue;
  }
  if (fm.data.name !== dir) {
    problems.push(`cards/${dir} 的 name 与目录名不一致: ${fm.data.name}`);
  }
  if (!fm.data.description) {
    problems.push(`cards/${dir}/SKILL.md 缺 frontmatter description（路由唯一依据）`);
  }
  if (!BLOCKS.has(fm.data.block ?? "")) {
    problems.push(`cards/${dir}/SKILL.md 的 block 必须是 abap / cds / rap / shared`);
  }
  rows.push([fm.data.name, fm.data.block, estTokens(text), fm.data.description ?? ""]);
}

const total = rows.reduce((sum, row) => sum + row[2], 0);
const byBlock = {};
for (const row of rows) byBlock[row[1]] = (byBlock[row[1]] ?? 0) + 1;

const doc = {
  note: "生成物：node tools/build-index.mjs。卡片元数据；运行时路由看 knowledge/blocks 的生成表（node tools/build-routes.mjs）。",
  cols: ["name", "block", "tokens", "description"],
  total,
  byBlock,
  cards: rows,
};
const serialized = JSON.stringify(doc, null, 2) + "\n";

if (process.argv.includes("--check")) {
  const current = fs.existsSync(outFile) ? readText(outFile) : "";
  for (const problem of problems) console.log(`FAIL ${problem}`);
  if (current !== serialized) console.log("FAIL cards/index.json 与卡片不同步 —— 跑 node tools/build-index.mjs");
  if (problems.length || current !== serialized) process.exit(1);
  console.log(`OK cards/index.json 已同步（${rows.length} 张卡 · ${total} est-tok）`);
  process.exit(0);
}

fs.writeFileSync(outFile, serialized, "utf8");
for (const problem of problems) console.log(`WARN ${problem}`);
console.log(
  `OK 写入 cards/index.json（${rows.length} 张卡 · ${total} est-tok · ${JSON.stringify(byBlock)}）`,
);
