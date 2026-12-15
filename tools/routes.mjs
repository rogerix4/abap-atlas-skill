// 块地图的「卡清单」由卡片 frontmatter.description 生成 —— 运行时路由依据必须
// 就是卡片自己写的触发描述，不能在别处维护第二份短标签。
import fs from "node:fs";
import path from "node:path";
import { PACK, parseFrontmatter, readText } from "./lib.mjs";

export const ROUTE_BEGIN = "<!-- routes:begin -->";
export const ROUTE_END = "<!-- routes:end -->";

export const BLOCK_ORDER = {
  abap: [
    "abap-tech-design",
    "abap-object-build",
    "abap-object-edit",
    "abap-report",
    "abap-dynpro",
    "abap-interface",
    "abap-file-io",
    "abap-form-output",
    "abap-enhancement",
    "abap-unit-test",
    "abap-review",
    "abap-debug-silent",
    "abap-performance",
    "abap-verify-data",
    "abap-deliver",
    "abap-migrate-object",
  ],
  cds: ["cds-model"],
  rap: ["rap-cds-layer", "rap-behavior", "rap-service"],
};

export function loadCards(pack = PACK) {
  const cardsDir = path.join(pack, "cards");
  if (!fs.existsSync(cardsDir)) return new Map();
  const cards = new Map();
  for (const entry of fs.readdirSync(cardsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const file = path.join(cardsDir, entry.name, "SKILL.md");
    if (!fs.existsSync(file)) continue;
    const fm = parseFrontmatter(readText(file));
    if (!fm.data?.name) continue;
    cards.set(fm.data.name, {
      name: fm.data.name,
      block: fm.data.block ?? "",
      description: String(fm.data.description ?? "").trim(),
    });
  }
  return cards;
}

export function routeCell(text) {
  return String(text)
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/`knowledge\/[^`]+`/g, "案例库/参考册");
}

/** 某个块的完整生成块（含起止标记）。 */
export function renderRouteBlock(block, cards = loadCards()) {
  const order = BLOCK_ORDER[block] ?? [];
  const rows = order.map((name) => {
    const card = cards.get(name);
    if (!card) return `| \`${name}\` | （卡片不存在） |`;
    return `| \`${name}\` | ${routeCell(card.description)} |`;
  });
  return [ROUTE_BEGIN, "| 卡 | 触发（卡片 description，路由依据） |", "|---|---|", ...rows, ROUTE_END].join("\n");
}

/** 校验各块没有漏卡/多卡；返回问题列表。 */
export function routeProblems(cards = loadCards()) {
  const problems = [];
  const listed = new Set();
  for (const [block, order] of Object.entries(BLOCK_ORDER)) {
    const seen = new Set();
    for (const name of order) {
      if (seen.has(name)) problems.push(`块 ${block} 的卡顺序里重复：${name}`);
      seen.add(name);
      listed.add(name);
      if (!cards.has(name)) problems.push(`块 ${block} 列了不存在的卡：${name}`);
      else if (cards.get(name).block !== block) {
        problems.push(`卡 ${name} 的 block 是 ${cards.get(name).block}，却列在块 ${block}`);
      }
    }
    for (const card of cards.values()) {
      if (card.block === block && !seen.has(card.name)) {
        problems.push(`卡 ${card.name}（block=${block}）没有进入块地图顺序表`);
      }
    }
  }
  for (const card of cards.values()) {
    if (card.block !== "shared" && !listed.has(card.name)) {
      problems.push(`卡 ${card.name} 的 block=${card.block} 不在已知块里`);
    }
  }
  return problems;
}

export function blockFiles(pack = PACK) {
  const dir = path.join(pack, "knowledge", "blocks");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => path.join(dir, name));
}

export function replaceRouteBlock(text, block, cards = loadCards()) {
  const start = text.indexOf(ROUTE_BEGIN);
  const end = text.indexOf(ROUTE_END);
  if (start === -1 || end === -1 || end < start) return null;
  const rendered = renderRouteBlock(block, cards);
  return text.slice(0, start) + rendered + text.slice(end + ROUTE_END.length);
}
