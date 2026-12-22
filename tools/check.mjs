// 包自身的一致性检查。发布前必跑；退出码 0 才算过。
// 用法：node tools/check.mjs [--quiet] [--require-upstream]
//   --require-upstream  契约检查：找不到或起不来上游 abap-atlas 直接算失败（contract.yml / 手工按版本核对用）
//
// 查二十三件事（规范见 contracts/）：
//   1) 命名族：patterns / templates 键一致、正则可编译
//   2) 引用：相对链接与 knowledge/… 路径都指向存在的文件
//   3) 工具面：文档里出现的 adt_* 以前缀约束，上游在场时拿它自己的 tools/list 核对工具名、动作名与参数名
//   4) 旧名残留：abap-adt-mcp-gateway / 旧工具名 / route/mcp.md
//   5) 示例标识符：代码块里不许 lt_x / ty_x 这类单字母占位
//   6) 卡片结构：七节有序、§1 含不适用、§6 三列
//   7) 孤儿册与册头：每册至少被卡片 / 块地图 / 另一册指向；前 12 行含「一句话」与「→」
//   8) 隐私：按 tools/sensitive-rules.json 扫
//   9) 写法：模棱两可词、工具层事实、历史叙事、失败表列名、文档里的数量
//  10) 评测题集：形状、断言引用、附件落盘
//  11) 单册上限：知识册 ≤ 16 KB、任务卡 ≤ 9 KB
//  12) 可达性：每张卡在入口表或一张块地图里，块地图不列不存在的卡
//  13) 卡名交叉引用：「不适用 → 去哪张卡」里的卡名必须真有这张卡
//  14) 入口路由：每个入口都带块地图 / 直连卡 / 通道册锚点与路径约定
//  15) 块地图只做卡路由：册子清单只在卡片 §7，块地图只留三册跨卡通用
//  16) 卡片 §7 预算：必读 ≤ 5 册，且分「必读 / 按需」
//  17) 触发题集：每张卡 5 条该中 / 3 条不该中，shouldNot 指向真存在的卡
//  18) 描述边界：每张卡的 description 要点名兄弟卡，易混时指明用哪张
//  19) 入口块同一性：三个标记块入口内容一致，差异只该在文件名上
//  20) 入口指针同一性：各客户端入口同一份指针文案（路由正文只在 SKILL.md）
//  21) 版本：VERSION 与 package.json 一致
//  22) 契约关系图与 README 一致
//  23) 块地图路由块：由卡片 description 生成，运行时路由依据与卡片一致
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { PACK, estTokens, loadDefaults, parseFrontmatter, readText, walk } from "./lib.mjs";
import { RULES } from "./lint.mjs";
import {
  BLOCK_ORDER,
  ROUTE_BEGIN,
  ROUTE_END,
  loadCards,
  renderRouteBlock,
  routeProblems,
} from "./routes.mjs";
import {
  ATLAS_README_FILES,
  findAtlasRoot,
  readContractBlock,
  renderContractBlock,
  satisfiesRange,
} from "./contract.mjs";

const quiet = process.argv.includes("--quiet");
const requireUpstream = process.argv.includes("--require-upstream");
const problems = [];
const notes = [];
const fail = (message) => problems.push(message);

/**
 * 3b) 允许的例外：这两个词不是参数，也不能改 —— 它们就是 `contracts/20-writing.md` §9 禁用词表里的
 * 条目（写在那里才拦得住别人用）。表本身固定，不随上游变。
 */
const TOKEN_EXCEPTIONS = new Set(["snake_case", "source_type"]);

// 1) 命名族
const defaults = loadDefaults();
const naming = defaults.naming ?? {};
const patternKeys = Object.keys(naming.patterns ?? {}).sort();
const templateKeys = Object.keys(naming.templates ?? {}).sort();
for (const key of patternKeys.filter((k) => !templateKeys.includes(k))) {
  fail(`naming.patterns.${key} 没有对应的 templates 条目`);
}
for (const key of templateKeys.filter((k) => !patternKeys.includes(k))) {
  fail(`naming.templates.${key} 没有对应的 patterns 条目`);
}
const regexGroups = [
  ["naming.patterns", naming.patterns],
  ["naming.tableVariants", naming.tableVariants],
  ["naming.screens", naming.screens],
  ["naming.other", naming.other],
  ["naming.nonAdt", naming.nonAdt],
  ["naming.codePatterns", naming.codePatterns],
  ["naming.fallback", { fallback: naming.fallback }],
];
for (const [label, group] of regexGroups) {
  for (const [key, value] of Object.entries(group ?? {})) {
    if (!value || typeof value !== "object" || !("re" in value)) continue;
    if (value.re === null) continue;
    try {
      new RegExp(value.re);
    } catch (error) {
      fail(`${label}.${key} 正则无效：${error.message}`);
    }
  }
}
notes.push(`命名族：${patternKeys.length} 类，正则全部可编译`);

// 2) 引用
const cardsDir = path.join(PACK, "cards");
const indexFile = path.join(cardsDir, "index.json");
let skillIndex = null;
try {
  if (fs.existsSync(indexFile)) skillIndex = JSON.parse(readText(indexFile));
} catch (error) {
  fail(`cards/index.json 不是合法 JSON：${error.message}`);
}
const indexedNames = new Set((skillIndex?.cards ?? []).map((row) => row[0]));
const cardDirEntries = fs.existsSync(cardsDir)
  ? fs.readdirSync(cardsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory())
  : [];
// The index is the pack's own card list. Cards live in `cards/` inside the skill directory, so a
// directory whose name carries one of this pack's prefixes must be in the index - that means a card
// was added without rebuilding it.
const cardDirs = skillIndex
  ? cardDirEntries.filter((entry) => indexedNames.has(entry.name))
  : cardDirEntries.filter((entry) => fs.existsSync(path.join(cardsDir, entry.name, "SKILL.md")));
if (skillIndex) {
  for (const entry of cardDirEntries) {
    if (!/^(abap|rap|cds|fs)-/.test(entry.name)) continue;
    if (!indexedNames.has(entry.name)) {
      fail(`cards/${entry.name} 不在 index.json —— 跑 node tools/build-index.mjs`);
    }
  }
}
const cardFiles = cardDirs
  .map((dir) => path.join(cardsDir, dir.name, "SKILL.md"))
  .filter((file) => fs.existsSync(file));
const CARD_FILES = new Set(cardFiles);
const SCAN_ROOTS = ["knowledge", "contracts", "entry", "agents", "docs"];
const SCAN_EXT = [".md", ".mdc", ".block"];
// 工具 / 动作 / 参数核对的作用域：读者会照着抄的包内文档，外加仓库根的说明文件。
const TOOL_SCOPE = ["cards", "knowledge", "contracts", "entry", "agents", "docs"];
const inToolScope = (file) =>
  TOOL_SCOPE.some((dir) => file.startsWith(path.join(PACK, dir))) || path.dirname(file) === PACK;
const docs = [
  ...walk(PACK, { skip: ["node_modules", ".git"] }).filter(
    (file) => SCAN_ROOTS.some((root) => file.startsWith(path.join(PACK, root))) && SCAN_EXT.some((ext) => file.endsWith(ext)),
  ),
  ...["README.md", "CONTRIBUTING.md", "SECURITY.md", "SKILL.md"]
    .map((name) => path.join(PACK, name))
    .filter((file) => fs.existsSync(file)),
  ...cardFiles.filter((file) => SCAN_EXT.some((ext) => file.endsWith(ext))),
];

/** `{a,b}` 展开成多条。 */
function expandRef(ref) {
  const brace = /\{([^{}]+)\}/.exec(ref);
  if (!brace) return [ref];
  return brace[1].split(",").flatMap((part) => expandRef(ref.replace(brace[0], part)));
}

// 支持任意路径段里的 `*`（`cards/abap-<卡名>/SKILL.md` 这种），`*` 不跨路径段。
function existsWithGlob(target) {
  if (!target.includes("*")) return fs.existsSync(target);
  if (typeof fs.globSync === "function") return fs.globSync(target).length > 0;
  const segments = target.split(/[\\/]/);
  const walk = (current, index) => {
    if (index === segments.length) return fs.existsSync(current);
    const segment = segments[index];
    if (!segment.includes("*")) return walk(path.join(current, segment), index + 1);
    if (!fs.existsSync(current)) return false;
    const re = new RegExp(
      `^${segment.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`,
    );
    return fs
      .readdirSync(current, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() || index === segments.length - 1)
      .some((entry) => re.test(entry.name) && walk(path.join(current, entry.name), index + 1));
  };
  return walk(path.parse(target).root || ".", 0);
}

let refCount = 0;
const pendingCardRefs = new Set();
for (const file of docs) {
  const text = readText(file);
  const refs = [];
  // 真链接：一律校验。
  for (const match of text.matchAll(/\]\(([^)#\s]+\.md)(?:#[^)]*)?\)/g)) refs.push(match[1]);
  // 反引号路径：只把「相对路径」与「已知根目录」当引用；其余是正文（提案路径、示例文件名）。
  for (const match of text.matchAll(/`([^`\n]*\/[^`\n]*\.md)`/g)) {
    const ref = match[1];
    if (/^\.\.?\//.test(ref) || /^(knowledge|contracts|entry|agents|cards|docs|tools)\//.test(ref)) refs.push(ref);
  }
  for (const original of refs) {
    if (original.startsWith("abap-atlas/")) continue; // 上游仓库，不在本包
    // entry/ 里的路径是「装好之后」的形状（包根 = .github/），检查时去掉前缀。
    const ref = original.replace(/^\.github\//, "");
    for (const variant of expandRef(ref)) {
      refCount += 1;
      const isRooted = /^(knowledge|contracts|entry|agents|cards|docs|tools)\//.test(variant);
      const target = isRooted ? path.join(PACK, variant) : path.resolve(path.dirname(file), variant);
      if (existsWithGlob(target)) continue;
      if (!cardDirs.length && variant.startsWith("cards/")) {
        pendingCardRefs.add(variant);
        continue;
      }
      fail(`${path.relative(PACK, file)} → 引用不存在：${original}`);
    }
  }

  // 目录级引用：`knowledge/build/` 这类也要存在。
  for (const match of text.matchAll(/`(knowledge\/[a-z0-9-]+\/)`/g)) {
    refCount += 1;
    if (!fs.existsSync(path.join(PACK, match[1]))) {
      fail(`${path.relative(PACK, file)} → 目录不存在：${match[1]}`);
    }
  }
}
if (pendingCardRefs.size) {
  notes.push(`引用：${pendingCardRefs.size} 条指向尚未创建的卡片，暂时跳过`);
}
notes.push(`引用：检查 ${refCount} 条`);

// 3) 工具面
//
// 这里**不维护工具清单**。清单会在上游发版那天变成谎话：abap-atlas 加一个工具，清单漏一行；改一个
// 动作，清单还指着旧名字，而检查照样绿。所以只查两类不会过时的事实：
//   a) 名字以 `toolPrefix` 开头（`adt_`）—— 拦臆造的名字，不需要知道上游有什么；
//   b) 上游在场时，拿它自己的 catalog 核对工具名与 `action=` 名 —— 上游加工具不用改本包，
//      上游删/改名会在这里红，并指名是哪个文件哪一行。
// 上游不在场（把包拷到没有 abap-atlas 源码的机器）就只做 a)，不乱报。
const contract = JSON.parse(readText(path.join(PACK, "config", "mcp-contract.json")));
const prefix = contract.toolPrefix ?? "adt_";
const mentioned = new Map();
for (const file of docs) {
  if (!inToolScope(file)) continue;
  const text = readText(file);
  for (const match of text.matchAll(/\b(adt_[a-z0-9_]+)\b/g)) {
    if (!mentioned.has(match[1])) mentioned.set(match[1], new Set());
    mentioned.get(match[1]).add(path.relative(PACK, file));
  }
}
for (const [tool, files] of mentioned) {
  if (!tool.startsWith(prefix)) fail(`工具 id 不以 ${prefix} 开头：${tool}（${[...files].join(", ")}）`);
}
const upstream = await upstreamCatalog(contract.upstream, [...mentioned.keys()]);
if (!upstream && requireUpstream) {
  fail("--require-upstream：找不到或起不来 abap-atlas（ABAP_ATLAS_HOME / ../abap-atlas），契约无法核对");
}
if (upstream) {
  for (const [tool, files] of mentioned) {
    const closedInBuild = upstream.closed?.has(tool);
    if (!upstream.tools.has(tool) && !closedInBuild) {
      fail(`abap-atlas 里没有工具 ${tool}（${[...files].join(", ")}；上游 ${upstream.source}）`);
    }
  }
  if (upstream.closed?.size) {
    notes.push(
      `工具面：这一 build 关闭的 full-only 工具 ${upstream.closed.size} 个（名字已确认；动作与参数这一 build 答不了，跳过）`,
    );
  }
  let checkedActions = 0;
  for (const file of docs) {
    if (!inToolScope(file)) continue;
    const relative = path.relative(PACK, file);
    for (const line of readText(file).split(/\r?\n/)) {
      // 同一行里 `adt_x ... action=y` 算一次引用。动作名另有写法（裸写 `unit_run`）时不算 ——
      // 那不是本检查能可靠判断的形状，宁可漏也不误报。
      // 中间不许再出现另一个 `adt_` 工具名：否则 `adt_a ... adt_b action=x` 会把 x 错记到 a 头上。
      for (const match of line.matchAll(/(adt_[a-z0-9_]+)(?:(?!adt_)[^\n]){0,80}?action=([a-z0-9_]+)/g)) {
        const actions = upstream.actions.get(match[1]);
        if (!actions) continue;
        checkedActions += 1;
        if (!actions.has(match[2])) {
          fail(`${match[1]} 没有 action=${match[2]}（${relative}）—— 上游动作：${[...actions].join(" / ")}`);
        }
      }
    }
  }
  notes.push(`工具面：上游在场（${upstream.source}），核对 ${mentioned.size} 个工具 id、${checkedActions} 处 action 引用`);
  // 3b) 参数名与裸写的动作名
  //
  // 只在上游给出了**参数清单**（MCP 的 `tools/list` 才有；源码目录只有工具与动作名）时跑：一行里提到
  // 了真实工具，它反引号里的 snake_case 词就必须是那个服务器的参数名或动作名之一。这类错比动作名更
  // 隐蔽 —— `write_source` 看着像参数，调下去就是 `must NOT have additional properties`。
  if (upstream.args) {
    const unknown = new Map();
    for (const file of docs) {
      if (!inToolScope(file)) continue;
      const relative = path.relative(PACK, file);
      readText(file)
        .split(/\r?\n/)
        .forEach((line, index) => {
          const named = [...line.matchAll(/\b(adt_[a-z0-9_]+)\b/g)].some((match) => upstream.tools.has(match[1]));
          if (!named) return;
          for (const match of line.matchAll(/`([a-z][a-z0-9]*(?:_[a-z0-9]+)+)`/g)) {
            const token = match[1];
            if (upstream.tools.has(token) || upstream.actionNames.has(token)) continue;
            if (upstream.closed?.has(token)) continue;
            if (upstream.args.has(token) || TOKEN_EXCEPTIONS.has(token)) continue;
            if (!unknown.has(token)) unknown.set(token, []);
            unknown.get(token).push(`${relative} 第 ${index + 1} 行`);
          }
        });
    }
    for (const [token, places] of unknown) {
      fail(`不是工具参数也不是动作：\`${token}\`（${places.slice(0, 3).join("、")}）—— 现查工具说明，别照抄旧写法`);
    }
    // 一个反引号里同时写工具和动作（`adt_cds rap_bo_structure`）是最容易漂的形状：验证工具后面的那个词。
    const glued = new Map();
    for (const file of docs) {
      if (!inToolScope(file)) continue;
      const relative = path.relative(PACK, file);
      readText(file)
        .split(/\r?\n/)
        .forEach((line, index) => {
          for (const span of line.matchAll(/`([^`]+)`/g)) {
            const words = span[1].trim().split(/\s+/);
            if (words.length < 2) continue;
            const actions = upstream.actions.get(words[0]);
            if (!actions) continue;
            // `adt_ddic action=table_fields_get` 取等号右边；`adt_cds rap_bo_structure` 取第二个词。
            const second = words[1];
            const written = (second.includes("=") ? second.split("=").pop() : second).replace(/[^a-z0-9_]/g, "");
            if (!/^[a-z][a-z0-9_]*$/.test(written)) continue;
            if (actions.has(written) || upstream.args.has(written) || written.startsWith("--")) continue;
            const key = `${words[0]} ${written}`;
            if (!glued.has(key)) glued.set(key, []);
            glued.get(key).push(`${relative} 第 ${index + 1} 行`);
          }
        });
    }
    for (const [key, places] of glued) {
      const [tool, written] = key.split(" ");
      fail(`\`${tool}\` 没有 \`${written}\`（${places.slice(0, 3).join("、")}）—— 上游动作：${[...upstream.actions.get(tool)].join(" / ")}`);
    }
    // `class_category=behaviorPool` 这种「键=值」写在一个反引号里的形状，键也必须是真实参数名。
    const keys = new Map();
    for (const file of docs) {
      if (!inToolScope(file)) continue;
      const relative = path.relative(PACK, file);
      readText(file)
        .split(/\r?\n/)
        .forEach((line, index) => {
          const named = [...line.matchAll(/\b(adt_[a-z0-9_]+)\b/g)].some((match) => upstream.tools.has(match[1]));
          if (!named) return;
          // 只看**括注里的**调用形状：`（…`type=CLAS`，`classCategory`: …）`。表里引用的观测值
          // （`errors=0`、`ran: 0`）不是参数，括号外的一律不看。
          for (const group of line.matchAll(/[（(]([^）)]*)[）)]/g)) {
            for (const span of group[1].matchAll(/`([^`]+)`/g)) {
              const pair = /^([a-z][a-z0-9_]*)\s*[:=]/.exec(span[1].trim());
              if (!pair) continue;
              const key = pair[1];
              if (upstream.args.has(key) || upstream.answerNames.has(key)) continue;
              if (upstream.actionNames.has(key) || TOKEN_EXCEPTIONS.has(key)) continue;
              if (!keys.has(key)) keys.set(key, []);
              keys.get(key).push(`${relative} 第 ${index + 1} 行`);
            }
          }
        });
    }
    for (const [key, places] of keys) {
      fail(`没有这个参数：\`${key}=…\`（${places.slice(0, 3).join("、")}）—— 现查工具说明里的键名`);
    }
    notes.push(`工具面：参数名 ${upstream.args.size} 个已对照，未命中 ${unknown.size} 处；工具+动作同写 ${glued.size} 处；键=值 ${keys.size} 处`);
  } else {
    notes.push("工具面：上游只给了工具与动作名（源码目录），参数名一项跳过");
  }
  // `files` 只是指向，不参与判断 —— 但它过期时得看得见，否则就是又一份没人读的路径。
  const missing = upstream.files.filter((relative) => !upstream.root || !fs.existsSync(path.join(upstream.root, relative)));
  if (upstream.root && missing.length) notes.push(`工具面：契约提到的上游文件不在了（${missing.join("、")}）—— 路径相对 abap-atlas 仓库根，按它现在的目录改名`);
  // 上游自报的版本要落在 compatible 的语义化版本范围里：1.x 的小版本不用改契约，
  // 只有上游改名 / 删动作这类大版本变化才动这一行 —— 改完跑 node tools/sync-contract.mjs。
  if (upstream.root) {
    const packageFile = path.join(upstream.root, "package.json");
    if (fs.existsSync(packageFile)) {
      const upstreamVersion = JSON.parse(readText(packageFile)).version ?? "";
      const range = contract.compatible ?? "";
      if (upstreamVersion && range && !satisfiesRange(upstreamVersion, range)) {
        fail(
          `上游 abap-atlas 版本 ${upstreamVersion} 不满足 config/mcp-contract.json 的 compatible（${range}）—— 先确认本包仍兼容它，再改 compatible 并跑 node tools/sync-contract.mjs`,
        );
      } else if (upstreamVersion && range) {
        notes.push(`工具面：上游版本 ${upstreamVersion} 在 compatible（${range}）内`);
      }
    }
  }
} else {
  notes.push(`工具面：未发现 abap-atlas（可选），只校验前缀 ${prefix}（${mentioned.size} 个 id）`);
}

/**
 * 上游 abap-atlas 的工具与动作目录 —— **可选项**。
 *
 * 本包在没有 abap-atlas 的环境里照样成立：卡片、红线与知识册分「有 MCP」与「没有 MCP」两条路径，
 * 后者见 `knowledge/route/no-mcp.md`。所以这里只做一件事：**发现得到**就问一次 `tools/list`，用
 * 真实目录核对工具名、动作名与参数名；发现不到就返回 undefined，调用方退回前缀校验 —— 没有上游是
 * 正常情况，不是失败。
 *
 * 发现顺序：`ABAP_ATLAS_HOME` → `upstream.siblings`（默认同级 `abap-atlas`）。找到目录才起进程；
 * 工具清单只以跑起来的服务为准，不去磁盘上猜源文件长什么样。
 */
async function upstreamCatalog(configured, wanted = []) {
  const settings = typeof configured === "object" && configured ? configured : {};
  const files = Object.values(settings.files ?? {});
  const mcp = settings.mcp;
  if (!mcp?.command) return undefined;
  const root = [process.env[settings.env ?? "ABAP_ATLAS_HOME"], ...(settings.siblings ?? [])]
    .filter(Boolean)
    .map((candidate) => path.resolve(PACK, String(candidate)))
    .find((candidate) => fs.existsSync(candidate));
  const cwd = mcp.cwd ? path.resolve(PACK, mcp.cwd) : root;
  if (!cwd) return undefined;
  try {
    const listed = await toolsFromMcp({ ...mcp, cwd }, wanted);
    return { ...listed, root, files };
  } catch (error) {
    notes.push(
      `工具面：找到了 abap-atlas（${path.relative(PACK, cwd) || "."}）但没起来（${error.message}）—— 只校验前缀`,
    );
    return undefined;
  }
}

/**
 * 上游的工具名、action 枚举与参数名。
 *
 * `tools/list` 只报**核心集**（会话每次请求都要为列出的工具付 schema），其余工具照旧能调：
 * `adt_help` 不带参数列出这个 build 供的全部工具，`adt_help tool=<名字>` 给出完整 schema，
 * `adt_invoke` 按名字调。所以本包引用的工具名分两处核对：列表里的直接算有；不在列表里的，
 * 问一次 `adt_help` —— 名字不存在时它报错，那才是真的没有。
 */
async function toolsFromMcp(mcp, wanted = []) {
  if (!mcp || !mcp.command) return undefined;
  const session = await stdioSession(mcp);
  const schemas = [];
  const closed = new Set();
  let tools;
  try {
    const listed = (await session.request("tools/list", {}))?.tools ?? [];
    if (listed.length === 0) throw new Error("tools/list 回了 0 个工具");
    tools = new Set(listed.map((tool) => tool.name));
    for (const tool of listed) {
      schemas.push({ name: tool.name, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema });
    }
    // `adt_help` 不带名字时列这个 build 供的全部工具。1.1.0 起默认回的是 concise 摘要（长数组变成
    // `{count, sample}`），完整数组要 `responseFormat: "detailed"`；1.0.x 直接就是完整文本。
    let catalogue = await helpJson(session, {});
    if (!Array.isArray(catalogue?.tools)) {
      catalogue = await helpJson(session, { responseFormat: "detailed" });
    }
    for (const entry of Array.isArray(catalogue?.tools) ? catalogue.tools : []) {
      tools.add(entry.name);
    }
    for (const name of wanted) {
      if (tools.has(name)) {
        if (schemas.some((schema) => schema.name === name)) continue;
        let doc = await helpJson(session, { tool: name });
        // 1.1.0 对带 action 的工具默认回 concise 目录（没有 `inputSchema`）；完整 schema 要再问一次
        // `responseFormat: "detailed"`。1.0.x 第一次就给 inputSchema，错误信封带 `code`。
        if (!doc?.inputSchema && !doc?.code) {
          doc = await helpJson(session, { tool: name, responseFormat: "detailed" });
        }
        if (doc?.inputSchema) {
          schemas.push({ name, inputSchema: doc.inputSchema, outputSchema: doc.outputSchema });
        }
        continue;
      }
      // 不在这一 build 的目录里：受限构建会回答「disabled in this build」—— 那是已知的
      // full-only 工具，名字不算错；它的动作与参数这个 build 答不了，跳过。
      let message = "";
      try {
        const doc = await helpJson(session, { tool: name });
        message = doc?.message ?? doc?.error?.message ?? "";
      } catch (error) {
        message = error?.message ?? String(error);
      }
      if (/disabled in this build/i.test(message)) closed.add(name);
    }
  } finally {
    session.close();
  }
  const actions = new Map();
  const actionNames = new Set();
  const args = new Set();
  const answerNames = new Set();
  for (const tool of schemas) {
    const values = new Set();
    collectActionEnum(tool.inputSchema, values);
    if (values.size > 0) actions.set(tool.name, values);
    for (const value of values) actionNames.add(value);
    collectArgumentNames(tool.inputSchema, args);
    if (tool.outputSchema) collectArgumentNames(tool.outputSchema, answerNames);
  }
  return {
    tools,
    closed,
    actions,
    actionNames,
    args,
    answerNames,
    source: `MCP ${mcp.command} ${(mcp.args ?? []).join(" ")}`.trim(),
  };
}

/**
 * `adt_help` 的文档。1.1.0 起一个 successful 答复带两条通道：`content[].text` 是精简摘要（长数组
 * 会变成 `{count, sample}`），完整 JSON 在 `structuredContent`；1.0.x 只给文本。先读
 * `structuredContent`，读不到再解文本；都读不了就当没给（不编造工具清单）。
 */
async function helpJson(session, args) {
  const answer = await session.callTool("adt_help", args);
  const structured = answer?.structuredContent;
  if (structured && typeof structured === "object" && !Array.isArray(structured)) {
    return structured;
  }
  const text = (answer?.content ?? [])
    .filter((part) => part?.type === "text")
    .map((part) => part.text)
    .join("");
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 一个工具的 inputSchema 里所有参数名（含嵌套对象与 anyOf / oneOf 分支里的）。 */
function collectArgumentNames(schema, into) {
  if (!schema || typeof schema !== "object") return;
  for (const [key, value] of Object.entries(schema.properties ?? {})) {
    into.add(key);
    collectArgumentNames(value, into);
  }
  for (const branch of [...(schema.anyOf ?? []), ...(schema.oneOf ?? []), ...(schema.allOf ?? [])]) {
    collectArgumentNames(branch, into);
  }
  if (schema.items) collectArgumentNames(schema.items, into);
}

/** 从一个工具的 inputSchema 里收集所有 `action` 的枚举值（含 anyOf / oneOf 里嵌套的）。 */
function collectActionEnum(schema, into) {
  if (!schema || typeof schema !== "object") return;
  const action = schema.properties?.action;
  if (action) {
    for (const value of action.enum ?? []) into.add(value);
    for (const branch of [...(action.anyOf ?? []), ...(action.oneOf ?? [])]) {
      for (const value of branch.enum ?? []) into.add(value);
    }
  }
  for (const branch of [...(schema.anyOf ?? []), ...(schema.oneOf ?? []), ...(schema.allOf ?? [])]) {
    collectActionEnum(branch, into);
  }
}

/**
 * 用 stdio 起一次服务，留着连接问几个本地目录问题，问完就关。
 *
 * 帧格式是新行分隔的 JSON-RPC（MCP 的 stdio 传输），不带 Content-Length 头。整个过程不碰任何 SAP
 * 系统 —— `tools/list` 与 `adt_help` 都是本地目录，不会加锁、不会连系统。
 */
function stdioSession(mcp) {
  return new Promise((resolve, reject) => {
    // `cwd` 指向不存在的目录时，Windows 把失败报成 `spawn …\cmd.exe ENOENT`，看不出真因。
    // 先把这一条说清楚：上游目录不在就是「上游不在场」，由调用方降级。
    const resolvedCwd = mcp.cwd ? path.resolve(PACK, mcp.cwd) : undefined;
    if (resolvedCwd && !fs.existsSync(resolvedCwd)) {
      reject(new Error(`上游目录不存在：${resolvedCwd}`));
      return;
    }
    // Windows 上 `npx` 这类是 `.cmd` 外壳，必须经 shell；把参数拼成一条命令行再交给 shell，
    // 比 `shell: true` + `args` 数组少一次「参数未转义」的告警（Node 的 DEP0190）。
    const quote = (value) => (/\s/.test(value) ? `"${value}"` : value);
    const commandLine = [mcp.command, ...(mcp.args ?? [])].map(quote).join(" ");
    const child = spawn(commandLine, {
      stdio: ["pipe", "pipe", "pipe"],
      cwd: resolvedCwd,
      env: { ...process.env, ...(mcp.env ?? {}) },
      shell: true,
    });
    let buffer = "";
    // 服务起不来时的原因只在 stderr 里（最常见的是找不到配置文件），丢掉它就只能看到"退出了"。
    let complaints = "";
    child.stderr.on("data", (chunk) => {
      complaints = (complaints + chunk.toString()).slice(-400);
    });
    const reason = () => {
      const line = complaints.split(/\r?\n/).map((entry) => entry.trim()).filter(Boolean)[0];
      return line ? `：${line}` : "";
    };
    let nextId = 0;
    const pending = new Map();
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`10 秒内没有回答 tools/list${reason()}`));
    }, 10_000);
    const finish = (error, value) => {
      if (!error) {
        clearTimeout(timer);
      } else {
        clearTimeout(timer);
        child.kill();
      }
      error ? reject(error) : resolve(value);
    };
    const send = (method, params) => {
      const id = ++nextId;
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })}\n`);
      return new Promise((done, failed) => pending.set(id, { done, failed }));
    };
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString();
      let index;
      while ((index = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        const waiter = message.id !== undefined ? pending.get(message.id) : undefined;
        if (!waiter) continue;
        pending.delete(message.id);
        message.error ? waiter.failed(new Error(message.error.message)) : waiter.done(message.result);
      }
    });
    child.on("error", (error) => finish(error));
    child.on("exit", (code) => {
      if (pending.size > 0) finish(new Error(`服务退出（code ${code}）${reason()}`));
    });
    (async () => {
      await send("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "abap-atlas-skill-check", version: "1" },
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
      finish(undefined, {
        request: (method, params) => send(method, params),
        callTool: (name, args) => send("tools/call", { name, arguments: args ?? {} }),
        close: () => {
          clearTimeout(timer);
          child.kill();
        },
      });
    })().catch((error) => finish(error));
  });
}

// 4) 旧名残留
const LEGACY = [
  "abap-adt-mcp-gateway",
  "GatewayCallTool",
  "GatewayListTools",
  "CreateCdsView",
  "ReadCdsView",
  "UpdateProgram",
  "GetProgram",
  "CheckProgramLow",
  "ActivateProgramLow",
  "route/mcp.md",
  // The generation before that spoke through its own in-system dispatcher; the pack described
  // those function modules and the script that imported them long after both were gone.
  "ZFM_MCP",
  "import-abap-bridges",
  "GetScreen",
  "CreateGuiStatus",
  "GetTextElement",
  "WriteTextElementsBulk",
  "GetSmartFormContent",
  "GetSmartFormLayout",
  "CreateSmartForm",
  "DeleteSmartForm",
  "RenderSmartForm",
  "GetJobUsage",
  "GetTcodeUsage",
];
for (const file of docs) {
  const text = readText(file);
  for (const token of LEGACY) {
    if (text.includes(token)) fail(`${path.relative(PACK, file)} 仍引用旧名：${token}`);
  }
}

// 5) 示例标识符（只看代码块）
const PLACEHOLDER = /\b(lt|ls|lv|ty|tyt|gt|gs|gv|gf|gr|lr|lo|go|it|et|ct|iv|ev|is|es|fs)_[a-z]\b/g;
let sampleCount = 0;
for (const file of docs) {
  if (!file.includes(path.join(PACK, "knowledge")) && !file.includes(path.join(PACK, "cards"))) continue;
  const lines = readText(file).split(/\r?\n/);
  let inFence = false;
  lines.forEach((line, index) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (!inFence) return;
    for (const match of line.matchAll(PLACEHOLDER)) {
      sampleCount += 1;
      fail(`${path.relative(PACK, file)}:${index + 1} 示例占位名不合规范：${match[1]}`);
    }
  });
}
notes.push(`示例：检查代码块，命中 ${sampleCount} 处占位名`);

// 6) 卡片七节
const SECTIONS = ["## 1. 触发", "## 2. 开工前三个事实", "## 3. 步骤", "## 4. 产物", "## 5. 完成判据", "## 6. 失败"];
for (const dir of cardDirs) {
  const file = path.join(cardsDir, dir.name, "SKILL.md");
  if (!fs.existsSync(file)) {
    fail(`cards/${dir.name} 缺 SKILL.md`);
    continue;
  }
  const text = readText(file);
  const fm = parseFrontmatter(text);
  if (!fm.data?.name) fail(`cards/${dir.name}/SKILL.md 缺 frontmatter name`);
  else if (fm.data.name !== dir.name) fail(`cards/${dir.name} 的 name 与目录名不一致`);
  if (!fm.data?.description) fail(`cards/${dir.name}/SKILL.md 缺 description`);
  for (const section of SECTIONS) {
    if (!text.includes(section)) fail(`cards/${dir.name}/SKILL.md 缺小节：${section}`);
  }
}
if (cardDirs.length) {
  if (!skillIndex) fail("cards/index.json 不存在 —— 跑 node tools/build-index.mjs");
  else {
    const rows = new Map(skillIndex.cards.map((row) => [row[0], row]));
    // 路由唯一依据是 index.json 的 description：名字对得上没用，描述漂了就会静默路由到错的卡。
    for (const dir of cardDirs) {
      const row = rows.get(dir.name);
      if (!row) {
        fail(`cards/index.json 缺 ${dir.name} —— 跑 node tools/build-index.mjs`);
        continue;
      }
      const cardText = readText(path.join(cardsDir, dir.name, "SKILL.md"));
      const fm = parseFrontmatter(cardText);
      if (row[1] !== (fm.data.block ?? "")) {
        fail(`cards/index.json 的 block 与卡不一致：${dir.name} 写 ${row[1]}，实际 ${fm.data.block ?? ""}`);
      }
      if (row[3] !== (fm.data.description ?? "")) {
        fail(`cards/index.json 的 description 与卡不一致：${dir.name} —— 跑 node tools/build-index.mjs`);
      }
    }
    const known = new Set(cardDirs.map((dir) => dir.name));
    for (const name of rows.keys()) {
      if (!known.has(name)) fail(`cards/index.json 里有不存在的卡：${name}`);
    }
  }
}
notes.push(`卡片：${cardDirs.length} 张`);

// 6.1) 卡片不许回指块地图 —— 块地图是入口，回指等于让读者再读一遍路由
for (const dir of cardDirs) {
  const text = readText(path.join(cardsDir, dir.name, "SKILL.md"));
  if (/knowledge\/blocks\//.test(text)) {
    fail(`卡片 ${dir.name} 指向块地图 —— 「只读这几册」不该回指入口`);
  }
  // 6.2) 七节按序齐全；§1 必须给「不适用 → 去哪张卡」
  const sections = [...text.matchAll(/^## (\d)\./gm)].map((m) => m[1]);
  const body = text.replace(/```[\s\S]*?```/g, ""); // 代码块里的模板标题不算节
  const ordered = [...body.matchAll(/^## (\d)\./gm)].map((m) => m[1]).join("");
  if (!ordered.startsWith("1234567") || ordered.length < 7) {
    fail(`卡片 ${dir.name} 的七节不齐（实际 ${sections.join("")}）—— 规范见 contracts/20-writing.md §6`);
  }
  const s1 = (body.split(/^## 1\./m)[1] || "").split(/^## 2\./m)[0] || "";
  if (!/不适用/.test(s1)) {
    fail(`卡片 ${dir.name} §1 缺「不适用 → 去哪张卡」—— 规范见 contracts/20-writing.md §6`);
  }
}

// 7) 孤儿册：每个知识册至少被卡片 / 块地图 / 另一册指向
const knowledgeRoot = path.join(PACK, "knowledge");
const blocksRoot = path.join(knowledgeRoot, "blocks");
const sheetFiles = walk(knowledgeRoot).filter(
  (file) => file.endsWith(".md") && !file.startsWith(blocksRoot + path.sep),
);
const refTexts = [...cardFiles, ...walk(knowledgeRoot), ...walk(path.join(PACK, "entry"))].map(
  (file) => ({ file, text: readText(file) }),
);
const orphans = sheetFiles.filter((sheet) => {
  const base = path.basename(sheet);
  return !refTexts.some((ref) => ref.file !== sheet && ref.text.includes(base));
});
for (const sheet of orphans) {
  fail(`孤儿册：${path.relative(PACK, sheet)} 没有被任何卡片 / 块地图 / 册子指向 —— 写了也读不到`);
}
// 7b) 册头：一句可记的结论 + 下一步去哪里。没有摘要就只能整册读，没有指向就断在册里。
for (const sheet of sheetFiles) {
  const head = readText(sheet).split(/\r?\n/).slice(0, 12).join("\n");
  const where = path.relative(PACK, sheet);
  if (!head.includes("一句话")) fail(`册头缺「一句话」：${where} —— 前 12 行给一句可记的结论`);
  if (!head.includes("→")) fail(`册头缺下一步指向：${where} —— 用「衔接 → \`knowledge/...\`」指向下一册`);
}
notes.push(`孤儿册：${orphans.length} 册；册头：${sheetFiles.length} 册都有摘要与指向`);

// 8) 隐私
const rules = JSON.parse(readText(path.join(PACK, "tools", "sensitive-rules.json")));
const skipExt = new Set(rules.skipExtensions ?? []);
// The scope comes from `sensitive-rules.json` (`include` / `includeExtensions`), not from the prose
// roots above: the case files, the templates and the configuration are committed too, and a real
// object name pasted into an eval prompt leaks exactly like one pasted into a card. Keeping the
// list in the rules file is what stops the two from drifting - a second copy here would be the one
// that goes stale.
const privacyRoots = rules.include ?? SCAN_ROOTS;
const privacyExt = rules.includeExtensions ?? SCAN_EXT;
const privacyFiles = [
  ...new Set(
    [
      ...walk(PACK, { skip: ["node_modules", ".git"] }).filter(
        (file) =>
          privacyRoots.some((root) => file.startsWith(path.join(PACK, root))) &&
          privacyExt.some((ext) => file.endsWith(ext)),
      ),
      ...["README.md", "README.zh-CN.md", "CONTRIBUTING.md", "SECURITY.md", "SKILL.md"]
        .map((name) => path.join(PACK, name))
        .filter((file) => fs.existsSync(file)),
    ].map((file) => path.resolve(file)),
  ),
];
const skippedPaths = new Set((rules.skipPaths ?? []).map((rel) => path.resolve(PACK, rel)));
let privacyHits = 0;
for (const file of privacyFiles) {
  if (skippedPaths.has(path.resolve(file))) continue;
  if (skipExt.has(path.extname(file))) continue;
  const text = readText(file);
  for (const rule of rules.patterns) {
    const re = new RegExp(rule.re, "g");
    for (const match of text.matchAll(re)) {
      privacyHits += 1;
      const line = text.slice(0, match.index).split(/\r?\n/).length;
      fail(`隐私(${rule.id} ${rule.why})：${path.relative(PACK, file)}:${line} → ${match[0]}`);
    }
  }
}
notes.push(`隐私：命中 ${privacyHits} 处（扫 ${privacyFiles.length} 个文件）`);

// 8b) 运行产物不入库
// `evals/runs` 与 `evals/trigger-runs` 是本地实跑记录：系统 id、客户机、对象名、真实行数与耗时。
// 那是客户独有的数据，一旦提交或被 `package.json` 的 `files` 带进发布物就是泄露。这里把
// 「不入库」钉成门，而不是靠每次提交前记得。
const manifestFile = path.join(PACK, "package.json");
// 这是**仓库门**：装好的副本没有 package.json，也没有 .gitignore 该有的那两条。发布物副本
// 不跑它，否则一个完好的包会因为少两个文件被报成坏包。
const inRepository = fs.existsSync(manifestFile);
const ignoreFile = path.join(PACK, ".gitignore");
const ignoreText = fs.existsSync(ignoreFile) ? readText(ignoreFile) : "";
const ignored = (entry) =>
  ignoreText.split(/\r?\n/).some((line) => line.trim() === entry);
for (const entry of inRepository ? ["evals/runs/", "evals/trigger-runs/"] : []) {
  if (!ignored(entry)) {
    fail(`.gitignore 没有忽略 ${entry}：本地评测运行记录（系统 id、对象名、真实读数）不入库`);
  }
}
const published = inRepository ? (JSON.parse(readText(manifestFile)).files ?? []) : [];
if (published.some((entry) => String(entry).replace(/^\.\//, "").startsWith("evals"))) {
  fail("package.json 的 files 把 evals 带进了发布物 —— 评测材料是开发期资产，不随包发布");
}
notes.push(
  inRepository
    ? "运行产物：evals/runs 与 evals/trigger-runs 不入库，发布物不含 evals"
    : "运行产物：安装副本（无 package.json），仓库门跳过",
);

// 9) 写法：模棱两可词 / 工具层事实 / 历史叙事（规范见 contracts/20-writing.md）
const PROSE_ROOTS = ["knowledge", "contracts", "entry", "agents"];
const PROSE_EXTRA_FILES = [
  path.join(PACK, "README.md"),
  ...walk(path.join(PACK, "docs")),
].filter((file) => fs.existsSync(file));
const SPEC_FILE = path.join(PACK, "contracts", "20-writing.md");
const BANNED_PROSE = [
  {
    re: /可能|不一定|看系统|多数场景|大概|也许|似乎|尽量|差不多|应该|理论上|通常|大约|多半|往往|一般来说|或许|恐怕|基本上/g,
    why: "模棱两可 —— 改成规范用法或禁止用法",
  },
  {
    re: /E_INVALID_ARGUMENT|===CCAU|etag|snake_case|source_type|illegal_field_value|N of N\+1|state\.totalRows|modifiable_only|status_text|request_status/g,
    why: "工具层事实 —— 归 MCP 的工具说明",
  },
  {
    // 错误码会随上游改名（`E_CONFIRM_REQUIRED` → `E_CONFIRMATION` 就是这么消失的），本包又核不到它们
    // —— 上游的目录接口只答工具、动作与参数。所以一律不写码：写回包说了什么、该怎么做。
    // 只认「至少两段大写」的形状，`E_MSEG` 这类 ABAP 表名不会被误伤。
    re: /\bE_[A-Z]{3,}(?:_[A-Z]{2,})+\b/g,
    why: "错误码 —— 归 MCP 的工具说明（20-writing §2）",
  },
  {
    // 这些是上一轮实际漂过的返回字段名：上游改了名，包还照着描述形状。字段本包一律不写。
    // `activationExecuted` / `chkl:properties` 是 `answer` 里原样的 SAP 属性，`nextOffset` /
    // `truncated` / `maxResults` / `responseFormat` 是工具自己的参数与回答字段 —— 它们都由工具
    // 自己报，写进卡片的后果是上游改名后本包还在背旧名字（2026-08 审校）。
    re: /\b(existingRequestOnly|alreadyRecordedIn|readBack|statusType|transportDecision|recordedIn|allowGroupByRewrite|confirmedForeign\w*|activationExecuted|inactiveIdenticalToActive|nextOffset|responseFormat|maxResults|truncated|chkl:properties)\b/g,
    why: "返回字段 —— 归 MCP 的回包（20-writing §2）",
  },
  { re: /退役|相对上一版|历史上都写过|旧包/g, why: "历史叙事 —— 只描述现在" },
  { re: /yyyymmdd|项目简写|规范所有者|规范原文/g, why: "项目约定 —— 每个项目一套，本包不写（见 20-writing §1.1）" },
  { re: /必给|必填|选填|可选/g, also: /adt_/, why: "工具参数清单 —— 归 MCP 的工具说明" },
];
let proseHits = 0;
const PROSE_FILES = [
  ...cardFiles,
  ...PROSE_ROOTS.flatMap((root) => walk(path.join(PACK, root))),
  ...PROSE_EXTRA_FILES,
];
for (const file of PROSE_FILES) {
  if (!/\.(md|mdc|block)$/.test(file) || file === SPEC_FILE) continue;
  readText(file)
      .split(/\r?\n/)
      .forEach((line, index) => {
        if (/不是「|没有「|不写「|不许|禁止|反例/.test(line)) return; // 规则本身在举例说明这些词不能用
        for (const rule of BANNED_PROSE) {
          if (rule.also && !rule.also.test(line)) continue;
          for (const match of line.matchAll(rule.re)) {
            proseHits += 1;
            fail(`写法(${rule.why})：${path.relative(PACK, file)}:${index + 1} → ${match[0]}`);
          }
        }
      });
}
notes.push(`写法：命中 ${proseHits} 处`);

// 9.2) 失败表三列固定：| 现象 | 真因 | 处置 |（与卡片 §6 一致）
for (const file of [...cardFiles, ...walk(path.join(PACK, "knowledge"))]) {
  if (!file.endsWith(".md")) continue;
  readText(file)
    .split(/\r?\n/)
    .forEach((line, index) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith("|") || !/\|\s*真因\s*\|/.test(trimmed)) return;
      if (trimmed === "| 现象 | 真因 | 处置 |") return;
      fail(
        `失败表列名不统一：${path.relative(PACK, file)}:${index + 1} → ${trimmed.slice(0, 40)}（应为 | 现象 | 真因 | 处置 |）`,
      );
    });
}

// 9.1) 文档里的定量描述必须与实际一致（规范见 contracts/20-writing.md §5）
const sheetTotal = walk(path.join(PACK, "knowledge")).filter(
  (file) => file.endsWith(".md") && !file.startsWith(path.join(PACK, "knowledge", "blocks") + path.sep),
).length;
const DOC_FILES = [
  path.join(PACK, "README.md"),
  ...walk(path.join(PACK, "docs")).filter((file) => file.endsWith(".md")),
].filter((file) => fs.existsSync(file));
// 题集是运行时材料，现在还没建：没有 `evals/triggers.json` 就当 0 条，不报错。
const triggersFile = path.join(PACK, "evals", "triggers.json");
let triggerSet = null;
if (fs.existsSync(triggersFile)) {
  try {
    triggerSet = JSON.parse(readText(triggersFile));
  } catch (error) {
    fail(`evals/triggers.json 不是合法 JSON：${error.message}`);
  }
}
const triggerCount = triggerSet
  ? (triggerSet.skills ?? []).reduce(
      (sum, skill) => sum + (skill.should?.length ?? 0) + (skill.shouldNot?.length ?? 0),
      0,
    )
  : 0;
for (const file of DOC_FILES) {
  readText(file)
    .split(/\r?\n/)
    .forEach((line, index) => {
      const where = `${path.relative(PACK, file)}:${index + 1}`;
      if (/triggers\.json/.test(line)) {
        for (const m of line.matchAll(/(?:的|= )(\d+) 条/g)) {
          if (Number(m[1]) !== triggerCount) {
            fail(`数量不一致：${where} 写 ${m[1]} 条触发题，实际 ${triggerCount}`);
          }
        }
      }
      for (const m of line.matchAll(/(\d+) 册知识/g)) {
        if (Number(m[1]) !== sheetTotal) fail(`数量不一致：${where} 写 ${m[1]} 册知识，实际 ${sheetTotal}`);
      }
      for (const m of line.matchAll(/\| 知识册 \| (\d+) 册/g)) {
        if (Number(m[1]) !== sheetTotal) fail(`数量不一致：${where} 写 ${m[1]} 册，实际 ${sheetTotal}`);
      }
      for (const m of line.matchAll(/(\d+) 张(?:任务)?卡/g)) {
        if (Number(m[1]) !== cardDirs.length) fail(`数量不一致：${where} 写 ${m[1]} 张卡，实际 ${cardDirs.length}`);
      }
      // 「N 张（」与「N 卡走」是同一件事的另两种写法，前面那条正则盖不住。
      for (const m of line.matchAll(/\| 任务卡 \| (\d+) 张/g)) {
        if (Number(m[1]) !== cardDirs.length) fail(`数量不一致：${where} 写 ${m[1]} 张任务卡，实际 ${cardDirs.length}`);
      }
      for (const m of line.matchAll(/(\d+) 卡走/g)) {
        if (Number(m[1]) !== cardDirs.length) fail(`数量不一致：${where} 写 ${m[1]} 卡走路由，实际 ${cardDirs.length}`);
      }
    });
}

// 10) 评测题集：形状 + 断言指向的规则必须真的存在（题集与尺子不许对不上）
const casesDir = path.join(PACK, "evals", "cases");
// 评测材料是开发期资产，不随用户级安装落盘；只有带 evals/ 的工作副本才要求用例。
if (fs.existsSync(path.join(PACK, "evals")) && !fs.existsSync(casesDir)) {
  fail("evals/cases/ 不存在 —— 行为层至少要有 3 条用例");
}
if (fs.existsSync(casesDir)) {
  const caseFiles = fs
    .readdirSync(casesDir)
    .filter((name) => name.endsWith(".json"))
    .sort();
  const seenIds = new Set();
  for (const name of caseFiles) {
    const where = `evals/cases/${name}`;
    let testCase;
    try {
      testCase = JSON.parse(readText(path.join(casesDir, name)));
    } catch (error) {
      fail(`${where} 不是合法 JSON：${error.message}`);
      continue;
    }
    for (const field of ["id", "skill", "prompt", "expected_output", "assertions"]) {
      if (!testCase[field]) fail(`${where} 缺 ${field}`);
    }
    if (seenIds.has(testCase.id)) fail(`${where} 的 id 重复：${testCase.id}`);
    seenIds.add(testCase.id);
    if (testCase.skill && !cardDirs.some((dir) => dir.name === testCase.skill)) {
      fail(`${where} 指向不存在的卡片：${testCase.skill}`);
    }
    for (const assertion of testCase.assertions ?? []) {
      const via = String(assertion.via ?? "");
      const [kind, target] = via.split(/:(.*)/s);
      if (kind === "lint") {
        if (!(target in RULES)) fail(`${where} 断言用了 lint.mjs 里没有的规则：${target}`);
      } else if (kind === "naming") {
        if (!(target in (naming.patterns ?? {}))) fail(`${where} 断言用了未定义的命名类型：${target}`);
      } else if (kind !== "manual") {
        fail(`${where} 断言的 via 必须是 lint:<规则> / naming:<类型> / manual:<说明>：${via}`);
      }
      if (!assertion.text) fail(`${where} 有断言缺 text`);
    }
    // 附件不进包目录：题集只存内容，运行时落到 $TEMP。写路径的题会随仓库一起漂，写死 $TEMP 的题换机器就失效。
    const attachments = testCase.files ?? [];
    if (testCase.attachment && attachments.length === 0) {
      fail(`${where} 有内联 attachment，却没在 files 里声明落盘后的文件名`);
    }
    for (const entry of attachments) {
      const name = String(entry);
      if (!name.startsWith("tmp:")) {
        fail(`${where} 的附件必须写成 tmp:<文件名>（评测输入放 $TEMP，不进包目录）：${name}`);
      } else if (name.length <= 4 || /[\\/]/.test(name.slice(4))) {
        fail(`${where} 的附件名只能是一个裸文件名：${name}`);
      } else if (!testCase.attachment) {
        fail(`${where} 的 files 声明了 ${name}，但题集里没有 attachment 内容`);
      }
    }
  }
  notes.push(`评测题集：${caseFiles.length} 条（形状、断言引用与附件已核）`);
  if (caseFiles.length < 3) {
    fail(`evals/cases 至少要有 3 条行为用例（现在 ${caseFiles.length} 条）—— 全是形状门，等于没测产物`);
  }
  const coveredSkills = new Set();
  for (const name of caseFiles) {
    const testCase = JSON.parse(readText(path.join(casesDir, name)));
    if (testCase.skill) coveredSkills.add(testCase.skill);
  }
  const uncovered = cardDirs.map((dir) => dir.name).filter((name) => !coveredSkills.has(name));
  if (uncovered.length) {
    notes.push(
      `评测题集：${uncovered.length} 张卡暂无行为用例（${uncovered.slice(0, 4).join(" / ")}${uncovered.length > 4 ? " …" : ""}）`,
    );
  }
}

// 10b) 行尾与编码：统一 LF、无 BOM。
//
// 混合行尾不改渲染，但会让批量替换失配（实测：一次按原文替换因为文件是 CRLF 而整段没匹配上），
// 也会让 diff 整文件变红。所以这两条也是门的一部分。
for (const file of docs) {
  const text = readText(file);
  const where = path.relative(PACK, file);
  if (text.includes("\r\n")) fail(`${where} 是 CRLF —— 统一成 LF`);
  if (text.charCodeAt(0) === 0xfeff) fail(`${where} 带 BOM`);
}

// 11) 体量上限：一册 / 一卡是「整篇读进来」的，到顶先拆再写（规范见 contracts/20-writing.md §5）
const SIZE_CEILINGS = [
  { label: "知识册", files: walk(path.join(PACK, "knowledge")).filter((entry) => entry.endsWith(".md")), ceilingKb: 16 },
  { label: "任务卡", files: cardFiles, ceilingKb: 9 },
  { label: "块地图", files: walk(path.join(PACK, "knowledge", "blocks")).filter((file) => file.endsWith(".md")), ceilingKb: 8 },
  {
    label: "入口",
    files: [
      ...(fs.existsSync(path.join(PACK, "SKILL.md")) ? [path.join(PACK, "SKILL.md")] : []),
      ...walk(path.join(PACK, "entry")).filter((file) => /\.(md|mdc|block)$/.test(file)),
    ],
    ceilingKb: 3.5,
  },
];
for (const { label, files, ceilingKb } of SIZE_CEILINGS) {
  let worst = 0;
  for (const file of files) {
    const kb = fs.statSync(file).size / 1024;
    worst = Math.max(worst, kb);
    if (kb > ceilingKb) {
      fail(`${label}超过单册上限：${path.relative(PACK, file)} ${kb.toFixed(1)} KB > ${ceilingKb} KB（先拆再写）`);
    }
  }
  notes.push(`${label}体量：最大 ${worst.toFixed(1)} KB（上限 ${ceilingKb} KB）`);
}

// 12) 可达性：每张卡要么在入口表直连，要么被且只被一张块地图收录（两级路由不许漏）
const blocksDir = path.join(PACK, "knowledge", "blocks");
const blockMaps = fs.existsSync(blocksDir)
  ? fs
      .readdirSync(blocksDir)
      .filter((name) => name.endsWith(".md"))
      .map((name) => ({ name, text: readText(path.join(blocksDir, name)) }))
  : [];
// 工作区安装不带 entry/（入口已写进客户端文件），可达性改看装好的入口。
const templateEntryFiles = [
  ...(fs.existsSync(path.join(PACK, "SKILL.md")) ? [path.join(PACK, "SKILL.md")] : []),
  ...walk(path.join(PACK, "entry")).filter((file) => /\.(md|mdc|block)$/.test(file)),
];
const installedEntryFiles = [
  path.join(PACK, "copilot-instructions.md"),
  path.join(PACK, "..", "CLAUDE.md"),
  path.join(PACK, "..", "AGENTS.md"),
  path.join(PACK, "..", "GEMINI.md"),
  path.join(PACK, "..", ".cursor", "rules", "abap-atlas.mdc"),
].filter((file) => fs.existsSync(file));
const entryFiles = templateEntryFiles.length > 0 ? templateEntryFiles : installedEntryFiles;
const entryText = entryFiles.map((file) => readText(file)).join("\n");
for (const dir of cardDirs) {
  const direct = entryText.includes(`cards/${dir.name}/SKILL.md`);
  const owners = blockMaps.filter((block) => block.text.includes("`" + dir.name + "`")).map((block) => block.name);
  if (!direct && owners.length === 0) {
    fail(`卡片既不在入口表里、也不在任何块地图里：${dir.name}`);
  }
  if (owners.length > 1) {
    fail(`卡片被多张块地图收录：${dir.name} → ${owners.join(" / ")}`);
  }
}
for (const block of blockMaps) {
  for (const match of block.text.matchAll(/^\| `([a-z0-9-]+)` \|/gm)) {
    if (!cardDirs.some((dir) => dir.name === match[1])) {
      fail(`块地图列了不存在的卡：knowledge/blocks/${block.name} → ${match[1]}`);
    }
  }
}
notes.push(`可达性：${cardDirs.length} 张卡都有归属`);

// 13) 交叉引用里的卡名：反引号里的 abap-/rap-/cds-/fs- 名字必须真有这张卡（改卡名最容易漏改别人）
// 册名（abap-core / abap-style …）同名不算错；abap-atlas 是 MCP 服务名，不是卡。
const NOT_CARD = new Set(["abap-atlas"]);
const sheetNames = new Set(
  walk(path.join(PACK, "knowledge"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => path.basename(file, ".md")),
);
for (const file of [...cardFiles, ...walk(path.join(PACK, "knowledge"))]) {
  if (!file.endsWith(".md")) continue;
  for (const match of readText(file).matchAll(/`((?:abap|rap|cds|fs)-[a-z0-9-]+)`/g)) {
    const token = match[1];
    if (NOT_CARD.has(token) || sheetNames.has(token)) continue;
    if (cardDirs.some((dir) => dir.name === token)) continue;
    fail(`引用了不存在的卡：${path.relative(PACK, file)} → ${token}`);
  }
}

// 14) 入口路由：每个入口都要能把代理送到块地图 / 直连卡 / 通道册，并写清路径相对谁
const ENTRY_ANCHORS = [
  "knowledge/blocks/abap.md",
  "knowledge/blocks/cds.md",
  "knowledge/blocks/rap.md",
  "cards/fs-intake/SKILL.md",
  "cards/abap-tech-design/SKILL.md",
  "knowledge/route/no-mcp.md",
];
for (const file of entryFiles) {
  const text = readText(file);
  const where = path.relative(PACK, file);
  for (const anchor of ENTRY_ANCHORS) {
    if (!text.includes(anchor)) fail(`入口缺路由锚点：${where} → ${anchor}`);
  }
  if (!text.includes("包根")) fail(`入口缺路径约定：${where} —— 要写明 knowledge/… 相对包根解析`);
}
notes.push(`入口：${entryFiles.length} 个都带路由锚点与路径约定`);

// 15) 块地图只做卡路由：册子清单归卡片 §7，块地图只留跨卡通用的册子
const CROSS_CUTTING = new Set([
  "knowledge/route/atlas.md",
  "knowledge/verify/atlas-evidence.md",
  "knowledge/route/no-mcp.md",
  "knowledge/route/modes.md",
  "knowledge/intake/platform-gate.md",
  "knowledge/verify/quality-gates.md",
  "knowledge/gotchas/index.md",
]);
for (const block of blockMaps) {
  for (const match of block.text.matchAll(/`(knowledge\/[^`]+\.md)`/g)) {
    if (CROSS_CUTTING.has(match[1])) continue;
    fail(`块地图列了册子：knowledge/blocks/${block.name} → ${match[1]}（册子清单归卡片 §7）`);
  }
}
notes.push("块地图：只留跨卡通用册子");

// 16) 卡片 §7 读取预算：必读 ≤ 5 册，且分「必读 / 按需」
for (const dir of cardDirs) {
  const text = readText(path.join(cardsDir, dir.name, "SKILL.md"));
  // 产物骨架里的 `## 7.` 是代码块内容，不是小节标题。
  const body = text.replace(/```[\s\S]*?```/g, "");
  const section = (body.split(/^## 7\./m)[1] || "").split(/^## 8\./m)[0];
  const head = section.split(/\*\*按需/)[0];
  const mandatory = new Set(
    [...head.matchAll(/knowledge\/[a-z0-9-]+\/[a-z0-9-]+\.md/g)].map((match) => match[0]),
  );
  if (mandatory.size > 5) {
    fail(`卡片 ${dir.name} §7 必读 ${mandatory.size} 册 > 5 册 —— 带条件的挪到「按需」`);
  }
  if (!/\*\*必读\*\*|\*\*按需\*\*/.test(section)) {
    fail(`卡片 ${dir.name} §7 没有「**必读** / **按需**」分区 —— 代理不知道哪几册先读`);
  }
}
notes.push("卡片 §7：必读 ≤ 5 册，分区已标");

// 17) 触发题集：每张卡 5 条该中 / 3 条不该中，shouldNot 指向的卡必须存在
if (triggerSet) {
  const rows = new Map((triggerSet.skills ?? []).map((row) => [row.name, row]));
  const names = new Set(cardDirs.map((dir) => dir.name));
  for (const dir of cardDirs) {
    const row = rows.get(dir.name);
    if (!row) {
      fail(`evals/triggers.json 缺 ${dir.name} —— 每张卡要 5 条 should / 3 条 shouldNot`);
      continue;
    }
    if ((row.should ?? []).length < 5) {
      fail(`evals/triggers.json 的 ${dir.name} 只有 ${(row.should ?? []).length} 条 should（要 5 条）`);
    }
    if ((row.shouldNot ?? []).length < 3) {
      fail(`evals/triggers.json 的 ${dir.name} 只有 ${(row.shouldNot ?? []).length} 条 shouldNot（要 3 条）`);
    }
    for (const entry of row.shouldNot ?? []) {
      if (!names.has(entry.card)) {
        fail(`evals/triggers.json 的 ${dir.name} 把「${entry.prompt}」指向不存在的卡：${entry.card}`);
      }
    }
  }
  for (const name of rows.keys()) {
    if (!names.has(name)) fail(`evals/triggers.json 里有不存在的卡：${name}`);
  }
  // 题面不许复用：同一句话既是两张卡的 should，或既是 should 又是自己的 shouldNot，路由本身就没法判。
  const normalize = (value) => String(value).replace(/\s+/g, "").trim();
  const seen = new Map();
  for (const [name, row] of rows) {
    const shouldKeys = new Set();
    for (const prompt of row.should ?? []) {
      const key = normalize(prompt);
      shouldKeys.add(key);
      if (seen.has(key)) fail(`同一句话同时出现在 ${seen.get(key)} 与 ${name} 的 should 里：${prompt}`);
      else seen.set(key, name);
    }
    for (const entry of row.shouldNot ?? []) {
      if (entry.card === name) fail(`${name} 的 shouldNot 指向自己：${entry.prompt}`);
      if (shouldKeys.has(normalize(entry.prompt))) fail(`${name} 同一句话既算该中又算不该中：${entry.prompt}`);
    }
  }
  notes.push(`触发题集：${rows.size} 张卡，每卡 5 / 3；题面无复用`);
}

// 18) 描述边界：description 要点名兄弟卡，易混时指明用哪张
const SIBLING = /(?:abap|rap|cds|fs)-[a-z0-9-]+/g;
for (const dir of cardDirs) {
  const text = readText(path.join(cardsDir, dir.name, "SKILL.md"));
  const desc = parseFrontmatter(text).data?.description ?? "";
  const others = [...desc.matchAll(SIBLING)].map((match) => match[0]).filter((name) => name !== dir.name);
  if (others.length === 0) {
    fail(`卡片 ${dir.name} 的 description 没点名兄弟卡 —— 易混时要指明用哪张（例：只查数用 abap-verify-data）`);
  }
}
notes.push(`描述边界：${cardDirs.length} 张卡都点名了兄弟卡`);

// 19) 入口块同一性：三个标记块入口写的是同一条规则，内容漂了就是两套说法
const blockEntryFiles = ["claude.md.block", "agents.md.block", "gemini.md.block", "aider.md.block"].map((name) =>
  path.join(PACK, "entry", name),
);
if (!blockEntryFiles.some((file) => fs.existsSync(file))) {
  // 装好的副本不带 entry/：那几份只在发布物里，入口已经是包根的 SKILL.md。
  notes.push("入口块：源码模板不在（装好的副本），跳过同一性检查");
} else {
  const blockEntryTexts = blockEntryFiles.map((file) => (fs.existsSync(file) ? readText(file) : ""));
  if (blockEntryTexts.some((text) => text === "")) {
    fail("入口块缺失：entry/ 下的 claude / agents / gemini / aider 四份标记块都要在");
  } else if (new Set(blockEntryTexts).size !== 1) {
    fail("标记块入口内容不一致 —— 它们写同一条规则，差异只该在客户端文件名上");
  }
  notes.push("入口块：四个标记块内容一致");
}

// 20) 入口只做指针：各客户端入口是同一份指针文案（差异只在 frontmatter / 标记）；
// 路由正文只在包根 `SKILL.md`，入口指过去，不复述规则。
{
  const skillFile = path.join(PACK, "SKILL.md");
  const pointerFiles = [
    "copilot-instructions.md",
    "claude.md.block",
    "agents.md.block",
    "gemini.md.block",
    "aider.md.block",
    "cursor.mdc",
    "windsurf.md",
  ].map((name) => path.join(PACK, "entry", name));
  if (!fs.existsSync(skillFile)) {
    fail("SKILL.md 不在包根 —— 安装出去的 skill 目录需要一个入口");
  } else if (pointerFiles.some((file) => fs.existsSync(file))) {
    const normalize = (text) =>
      text
        .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "")
        .replace(/<!--\s*abap-atlas-skill:begin\s*-->/g, "")
        .replace(/<!--\s*abap-atlas-skill:end\s*-->/g, "")
        .trim();
    const present = pointerFiles.filter((file) => fs.existsSync(file));
    const base = normalize(readText(present[0]));
    let mismatch = false;
    for (const file of present.slice(1)) {
      if (normalize(readText(file)) !== base) {
        mismatch = true;
        fail(`入口指针不一致：${path.relative(PACK, file)} 与 ${path.relative(PACK, present[0])} —— 各客户端入口只该差在 frontmatter / 标记`);
      }
    }
    if (!mismatch) notes.push("入口：各客户端入口是同一份指针");
  }
}

// 23) 块地图路由块：路由依据必须来自卡片 description，块地图只做它的生成投影
const routeCards = loadCards();
for (const problem of routeProblems(routeCards)) fail(`块地图路由：${problem}`);
for (const name of Object.keys(BLOCK_ORDER)) {
  const file = path.join(blocksDir, `${name}.md`);
  if (!fs.existsSync(file)) continue;
  const text = readText(file);
  const start = text.indexOf(ROUTE_BEGIN);
  const end = text.indexOf(ROUTE_END);
  if (start === -1 || end === -1 || end < start) {
    fail(`knowledge/blocks/${name}.md 缺路由块标记（${ROUTE_BEGIN} / ${ROUTE_END}）`);
    continue;
  }
  const actual = text.slice(start, end + ROUTE_END.length);
  const expected = renderRouteBlock(name, routeCards);
  if (actual !== expected) {
    fail(`knowledge/blocks/${name}.md 的路由块与卡片 description 不同步 —— 跑 node tools/build-routes.mjs`);
  }
}
notes.push(`块地图路由：${Object.keys(BLOCK_ORDER).length} 个块与卡片 description 同步`);

// 21) 版本：VERSION 与 package.json 必须是同一个版本号（安装记录与发布物对齐）
if (inRepository) {
  const versionFile = path.join(PACK, "VERSION");
  const version = fs.existsSync(versionFile) ? readText(versionFile).trim() : "";
  const declared = JSON.parse(readText(path.join(PACK, "package.json"))).version ?? "";
  if (!version) fail("VERSION 文件缺失");
  else if (version !== declared) fail(`VERSION（${version}）与 package.json（${declared}）不一致`);
  else notes.push(`版本：VERSION 与 package.json 一致（${version}）`);
}

// 22) 契约关系图：README 的标记块由 config/mcp-contract.json 生成；两个仓库写同一块，不手改。
{
  const contractFile = JSON.parse(readText(path.join(PACK, "config", "mcp-contract.json")));
  const expected = renderContractBlock(contractFile);
  const readmeFile = path.join(PACK, "README.md");
  if (fs.existsSync(readmeFile)) {
    const actual = readContractBlock(readText(readmeFile));
    if (!actual) fail("README.md 缺契约块标记 —— 跑 node tools/sync-contract.mjs");
    else if (actual !== expected) fail("README.md 的契约块与 config/mcp-contract.json 不一致 —— 跑 node tools/sync-contract.mjs");
    else notes.push("契约：README.md 的关系图与契约块一致");
  }
  const atlasRoot = findAtlasRoot(contractFile);
  if (atlasRoot) {
    let checked = 0;
    for (const name of ATLAS_README_FILES) {
      const file = path.join(atlasRoot, name);
      if (!fs.existsSync(file)) continue;
      const actual = readContractBlock(readText(file));
      if (!actual) fail(`abap-atlas/${name} 缺契约块标记 —— 在 skill 仓跑 node tools/sync-contract.mjs`);
      else if (actual !== expected) {
        fail(`abap-atlas/${name} 的契约块与 config/mcp-contract.json 不一致 —— 在 skill 仓跑 node tools/sync-contract.mjs`);
      } else checked += 1;
    }
    if (checked) notes.push(`契约：abap-atlas README × ${checked} 块与生成块一致`);
  }
}

if (!quiet) for (const note of notes) console.log(`· ${note}`);
if (problems.length) {
  for (const problem of problems) console.error(`FAIL ${problem}`);
  console.error(`\n${problems.length} 个问题`);
  process.exit(1);
}
console.log("OK 包检查通过");
