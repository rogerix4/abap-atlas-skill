// L2 产物判据：对**产出的源码**跑规则，不评价风格，只判「有没有踩已写下的规则」。
// 用法：node tools/lint.mjs <文件…> [--json] [--warn-as-error]
// 退出码：有 error → 1；只有 warning → 0（除非 --warn-as-error）
//
// 判据来源：contracts/00-nonnegotiables.md（红线）+ knowledge/build/*（写法）。
// 这里**不判命名**：命名由 config/defaults.json 的 patterns 判，流程在写入前确认。
import fs from "node:fs";
import { pathToFileURL } from "node:url";

export const RULES = {
  "exec-sql": { level: "error", why: "绕过 Open SQL 等于绕过所有检查" },
  "standard-table-dml": { level: "error", why: "标准表零直写（红线 §1）" },
  "select-without-filter": { level: "error", why: "无驱动集的取数 = 全表扫" },
  "program-header": { level: "error", why: "程序抬头四项必须写实值" },
  "append-to-sorted": { level: "error", why: "有序/哈希表上 APPEND 会 dump" },
  "empty-key-collect": { level: "error", why: "空主键没有可定位/分组的键" },
  "alv-texts": { level: "warn", why: "ALV 列标题要三档文本" },
  "hardcoded-client": { level: "warn", why: "客户端字段由框架隐式处理" },
  "select-star": { level: "warn", why: "取全列会把无关字段带进来" },
};

const LOCAL_NAME = /^(lt|ls|lv|lf|lr|lo|gt|gs|gv|gf|gr|go|it|et|ct|rt|rs)_/i;

/** 去掉整行注释与行尾注释，同时跟踪字符串，避免把 'A."B' 当注释。 */
function cleanLine(line, state) {
  if (!state.inString && /^\s*\*/.test(line)) return "";
  let out = "";
  for (const ch of line) {
    if (ch === "'") {
      state.inString = !state.inString;
      out += ch;
      continue;
    }
    if (ch === '"' && !state.inString) break;
    out += ch;
  }
  return out;
}

/** 按行收拢成 ABAP 语句（以行尾句号结束，且不在字符串里）。 */
function toStatements(text) {
  const lines = text.split(/\r?\n/);
  const statements = [];
  const state = { inString: false };
  let buffer = "";
  let start = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const cleaned = cleanLine(lines[index], state);
    if (!buffer && cleaned.trim()) start = index + 1;
    buffer += (buffer ? " " : "") + cleaned.trim();
    if (!state.inString && /\.\s*$/.test(cleaned)) {
      if (buffer.trim()) statements.push({ line: start, text: buffer.trim() });
      buffer = "";
    }
  }
  if (buffer.trim()) statements.push({ line: start, text: buffer.trim() });
  return statements;
}

function declaredSets(statements) {
  const itabs = new Set();
  const sortedOrHashed = new Set();
  const emptyKey = new Set();
  for (const { text } of statements) {
    const decl = /\b(?:DATA|TYPES|FIELD-SYMBOLS)[^.]*?\b([A-Za-z_]\w*)\s+TYPE\s+(STANDARD|SORTED|HASHED)?\s*TABLE OF/i.exec(text);
    if (decl) {
      itabs.add(decl[1].toUpperCase());
      if (/^(SORTED|HASHED)$/i.test(decl[2] ?? "")) sortedOrHashed.add(decl[1].toUpperCase());
    }
    const inline = /\b(?:DATA|TYPES)\b[^.]*?\b([A-Za-z_]\w*)\s+TYPE\s+TABLE OF/i.exec(text);
    if (inline) itabs.add(inline[1].toUpperCase());
    for (const match of text.matchAll(/\b([A-Za-z_]\w*)\s+TYPE\s+[A-Za-z0-9_<>~-]+[^.]*?WITH\s+EMPTY\s+KEY/gi)) {
      emptyKey.add(match[1].toUpperCase());
      itabs.add(match[1].toUpperCase());
    }
  }
  return { itabs, sortedOrHashed, emptyKey };
}

function findDmlTarget(text) {
  const patterns = [
    // `INSERT INTO TABLE lt_x` 的目标是内表，不是叫 TABLE 的表
    /\bINSERT\s+(?:INTO\s+)?(?:TABLE\s+)?(@?[A-Za-z_][\w~]*)/i,
    // `CALL FUNCTION … IN UPDATE TASK` 不是数据库写
    /(?<!\bIN\s)\bUPDATE\s+(@?[A-Za-z_][\w~]*)/i,
    /\bMODIFY\s+(?:TABLE\s+)?(@?[A-Za-z_][\w~]*)/i,
    /\bDELETE\s+FROM\s+(@?[A-Za-z_][\w~]*)/i,
    /\bDELETE\s+(@?[A-Za-z_][\w~]*)\s+FROM\b/i,
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match[1];
  }
  return null;
}

export function lintText(text, file = "<stdin>") {
  const problems = [];
  const add = (line, id, message) => problems.push({ file, line, id, level: RULES[id].level, message });

  const rawLines = text.split(/\r?\n/);
  const statements = toStatements(text);
  const { itabs, sortedOrHashed, emptyKey } = declaredSets(statements);

  // 1) 绕过 Open SQL 与动态程序生成
  for (const { line, text: statement } of statements) {
    if (/\bEXEC\s+SQL\b|\bCL_SQL_STATEMENT\b|\bDB_EXECUTE\b|\bINSERT\s+REPORT\b/i.test(statement)) {
      add(line, "exec-sql", "出现绕过 Open SQL 的通道（EXEC SQL / CL_SQL_STATEMENT / DB_EXECUTE / INSERT REPORT）");
    }
  }

  // 2) 标准表直写
  for (const { line, text: statement } of statements) {
    const target = findDmlTarget(statement);
    if (!target) continue;
    if (target.startsWith("@")) continue; // 宿主变量
    const name = target.toUpperCase();
    // `MODIFY SCREEN`；以及 `INSERT INTO TABLE` / `IN UPDATE TASK` 里剩下的关键字，都不是表名
    if (name === "TABLE" || name === "SCREEN" || name === "TASK") continue;
    if (itabs.has(name) || LOCAL_NAME.test(name)) continue;
    if (/^[ZY]/.test(name)) continue;
    if (name.startsWith("<")) continue; // 字段符号，判不了
    add(line, "standard-table-dml", `对非 Z/Y 表 ${target} 做 DML`);
  }

  // 3) 无驱动集的取数
  for (const { line, text: statement } of statements) {
    if (!/\bSELECT\b/i.test(statement)) continue;
    const from = /\bFROM\s+(@?[A-Za-z_][\w~]*)/i.exec(statement);
    if (!from) continue;
    if (from[1].startsWith("@")) continue; // 内表当数据源
    if (/\bWHERE\b|\bFOR\s+ALL\s+ENTRIES\b|\bUP\s+TO\s+\d+\s+ROWS\b|\bSINGLE\b\s+.*\bWHERE\b/i.test(statement)) continue;
    if (/\bSINGLE\b/i.test(statement) && /\bWHERE\b/i.test(statement)) continue;
    add(line, "select-without-filter", `从 ${from[1]} 取数没有 WHERE / FOR ALL ENTRIES / UP TO n ROWS`);
  }

  // 4) 程序抬头四项
  const isProgram = rawLines.some((line) => /^\s*(REPORT|PROGRAM)\s+[A-Za-z0-9_]/i.test(line));
  if (isProgram) {
    const head = rawLines.slice(0, 20).join("\n");
    const missing = ["程序名称", "程序描述", "作者", "完成日期"].filter((label) => !head.includes(label));
    const reportLine = rawLines.findIndex((line) => /^\s*(REPORT|PROGRAM)\s+/i.test(line));
    if (missing.length) add(reportLine + 1, "program-header", `抬头缺：${missing.join(" / ")}`);
  }

  // 5) 有序 / 哈希表上 APPEND
  for (const { line, text: statement } of statements) {
    const appends = [
      ...statement.matchAll(/\bAPPEND\s+[A-Za-z_]\w*\s+TO\s+([A-Za-z_]\w*)/gi),
      ...statement.matchAll(/\bAPPEND\s+LINES\s+OF\s+[^.]*?\bTO\s+([A-Za-z_]\w*)/gi),
    ];
    for (const match of appends) {
      if (sortedOrHashed.has(match[1].toUpperCase())) {
        add(line, "append-to-sorted", `对有序/哈希表 ${match[1]} 用了 APPEND（改 INSERT INTO TABLE）`);
      }
    }
  }

  // 6) WITH EMPTY KEY 上做需要键的操作
  for (const { line, text: statement } of statements) {
    for (const match of statement.matchAll(/\bCOLLECT\b[\s\S]*?\bINTO\s+([A-Za-z_]\w*)/gi)) {
      if (emptyKey.has(match[1].toUpperCase())) add(line, "empty-key-collect", `${match[1]} 是 WITH EMPTY KEY，不能 COLLECT`);
    }
    for (const match of statement.matchAll(/\bREAD\s+TABLE\s+([A-Za-z_]\w*)[\s\S]*?\bWITH\s+TABLE\s+KEY\b/gi)) {
      if (emptyKey.has(match[1].toUpperCase())) add(line, "empty-key-collect", `${match[1]} 是 WITH EMPTY KEY，不能 WITH TABLE KEY`);
    }
  }

  // 7) ALV 三档文本
  const count = (token) => (text.match(new RegExp(`\\b${token}\\b`, "gi")) ?? []).length;
  const long = count("SELTEXT_L");
  if (long && (count("SELTEXT_M") < long || count("SELTEXT_S") < long)) {
    add(1, "alv-texts", `字段目录有 ${long} 处 SELTEXT_L，但 M/S 不全`);
  }

  // 8) 硬编码客户端
  for (const { line, text: statement } of statements) {
    if (/\bMANDT\s*=\s*'/i.test(statement)) add(line, "hardcoded-client", "硬编码客户端；客户端由框架/连接隐式处理");
  }

  // 9) SELECT *
  for (const { line, text: statement } of statements) {
    if (/\bSELECT\s+(?:SINGLE\s+)?\*/i.test(statement)) add(line, "select-star", "SELECT * 把无关字段带进来");
  }

  return problems.sort((a, b) => a.line - b.line || a.id.localeCompare(b.id));
}

// ---- CLI ----
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const argv = isMain ? process.argv.slice(2) : [];
const files = argv.filter((arg) => !arg.startsWith("--"));
const json = argv.includes("--json");
const warnAsError = argv.includes("--warn-as-error");

if (isMain && files.length === 0) {
  console.error("用法：node tools/lint.mjs <文件…> [--json] [--warn-as-error]");
  process.exit(2);
}

const all = [];
for (const file of files) {
  if (!fs.existsSync(file)) {
    console.error(`找不到文件：${file}`);
    process.exit(2);
  }
  all.push(...lintText(fs.readFileSync(file, "utf8"), file));
}

if (!isMain) {
  // 被 import 时什么都不做
} else if (json) {
  console.log(JSON.stringify({ problems: all }, null, 2));
} else if (all.length === 0) {
  console.log(`OK ${files.length} 个文件，0 个问题`);
} else {
  for (const problem of all) {
    console.log(`${problem.file}:${problem.line}: ${problem.level} ${problem.id}: ${problem.message}`);
  }
  const errors = all.filter((problem) => problem.level === "error").length;
  const warns = all.length - errors;
  console.log(`\n${errors} error · ${warns} warn`);
}

if (isMain) {
  const failed = all.some((problem) => problem.level === "error" || (warnAsError && problem.level === "warn"));
  process.exit(failed ? 1 : 0);
}
