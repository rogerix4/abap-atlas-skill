// 生效命名层：默认层 + 项目层（只写差异）。
// 用法：
//   node tools/config.mjs --print                打印当前配置了哪些项目（不含任何系统事实）
//   node tools/config.mjs --check                校验私有层结构；不存在也算正常
//   node tools/config.mjs --project <代号>        打印该项目的生效规则
//   node tools/config.mjs --project <代号> --json
import { effectiveNaming, loadDefaults, loadPrivate, packHome } from "./lib.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const opt = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};

function printSummary() {
  const priv = loadPrivate();
  const defaults = loadDefaults();
  console.log(`兜底层：${defaults.naming.patterns ? Object.keys(defaults.naming.patterns).length : 0} 个对象类型`);
  if (!priv.data) {
    console.log(`私有层：未配置（${packHome()}）`);
    console.log("形状见 docs/PRIVATE-CONFIG.md；没有私有层时全部走兜底层。");
    return 0;
  }
  const projects = Object.keys(priv.data.projects ?? {});
  console.log(`私有层：${packHome()}`);
  console.log(`项目：${projects.length ? projects.join(", ") : "（无）"}`);
  if (priv.data.defaultProject) console.log(`默认项目：${priv.data.defaultProject}`);
  return 0;
}

function check() {
  const priv = loadPrivate();
  if (priv.error) {
    console.error(`FAIL 私有层不是合法 JSON：${priv.file}`);
    console.error(`     ${priv.error}`);
    return 1;
  }
  if (!priv.data) {
    console.log(`私有层不存在（${priv.file}）—— 这是合法状态，全部走兜底层。`);
    return 0;
  }
  const defaults = loadDefaults();
  const problems = [];
  const known = new Set(Object.keys(defaults.naming.patterns));
  const forbidden = ["systems", "system", "client", "host", "url", "password", "user"];
  const TOP_KEYS = ["schemaVersion", "note", "defaultProject", "projects"];
  const PROJECT_KEYS = ["patterns", "lengthLimits", "moduleCodes", "programTypeCodes"];

  for (const key of forbidden) {
    if (key in priv.data) problems.push(`私有层不该有 "${key}" —— 系统与凭据归 abap-atlas`);
  }
  for (const key of Object.keys(priv.data)) {
    if (!TOP_KEYS.includes(key) && !forbidden.includes(key)) {
      problems.push(`私有层不读 "${key}" —— 顶层只认 ${TOP_KEYS.join(" / ")}`);
    }
  }
  for (const [code, project] of Object.entries(priv.data.projects ?? {})) {
    for (const key of forbidden) {
      if (key in project) problems.push(`${code} 不该有 "${key}"`);
    }
    for (const key of Object.keys(project)) {
      if (!PROJECT_KEYS.includes(key) && !forbidden.includes(key)) {
        problems.push(`${code} 不读 "${key}" —— 项目下只认 ${PROJECT_KEYS.join(" / ")}`);
      }
    }
    for (const [name, re] of Object.entries(project.patterns ?? {})) {
      if (!known.has(name)) {
        problems.push(`${code}.patterns."${name}" 不是已列出的对象类型（项目层不得新增类型）`);
        continue;
      }
      try {
        new RegExp(re);
      } catch (error) {
        problems.push(`${code}.patterns."${name}" 正则无效：${error.message}`);
      }
    }
  }
  if (problems.length) {
    for (const problem of problems) console.error(`FAIL ${problem}`);
    return 1;
  }
  console.log(`OK 私有层结构合规（${Object.keys(priv.data.projects ?? {}).length} 个项目）`);
  return 0;
}

if (flag("--check")) process.exit(check());

const projectCode = opt("--project");
const effective = effectiveNaming(projectCode);

if (flag("--json")) {
  console.log(JSON.stringify(effective, null, 2));
} else if (projectCode) {
  console.log(`层：${effective.layer}${effective.project ? `（项目 ${effective.project}）` : ""}`);
  if (effective.unknownPatternKeys.length) {
    console.log(`忽略的未知键：${effective.unknownPatternKeys.join(", ")}`);
  }
  for (const [type, value] of Object.entries(effective.patterns)) {
    const max = effective.limits[type] ? ` ≤${effective.limits[type]}` : "";
    console.log(`${type.padEnd(8)} ${effective.templates[type] ?? ""}${max}`);
    console.log(`${"".padEnd(8)} ${value.re}`);
  }
} else {
  printSummary();
}
