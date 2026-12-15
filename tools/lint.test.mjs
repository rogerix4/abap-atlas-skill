// lint 的反向自测：每条判据喂一个必响样本 + 一个必不响样本。
// 用法：node tools/lint.test.mjs
import { lintText } from "./lint.mjs";
import { satisfiesRange } from "./contract.mjs";

const HEADER = `*&---------------------------------------------------------------------*
*&程序名称/Program Name         : ZSAMPLE001
*&程序描述/Program Des.         : 测试
*&作者/Author                   : SAMPLE
*&完成日期/Completion Date      : 2026.11.23
*&---------------------------------------------------------------------*
REPORT zsdr001.
`;

const cases = [];
const test = (name, fn) => cases.push({ name, fn });

function expectHit(name, source, ruleId) {
  test(name, () => {
    const hits = lintText(source, "sample.abap").filter((problem) => problem.id === ruleId);
    return hits.length ? null : `期望命中 ${ruleId}，实际 ${JSON.stringify(lintText(source, "sample.abap"))}`;
  });
}

function expectClean(name, source) {
  test(name, () => {
    const hits = lintText(source, "sample.abap").filter((problem) => problem.level === "error");
    return hits.length ? `期望无 error，实际 ${JSON.stringify(hits)}` : null;
  });
}

expectHit(
  "标准表直写被拒",
  `${HEADER}DATA lt_x TYPE TABLE OF ty_x WITH EMPTY KEY.
DELETE FROM t001 WHERE bukrs = @lv_bukrs.
`,
  "standard-table-dml",
);

expectHit(
  "无过滤取数被拒",
  `${HEADER}SELECT bukrs FROM t001 INTO TABLE @DATA(lt_out).
`,
  "select-without-filter",
);

expectClean(
  "带驱动集的取数放行",
  `${HEADER}SELECT bukrs FROM t001 WHERE bukrs = @lv_bukrs INTO TABLE @DATA(lt_out).
`,
);

expectHit(
  "有序表 APPEND 被拒",
  `${HEADER}DATA lt_sorted TYPE SORTED TABLE OF ty_x WITH UNIQUE KEY id.
APPEND ls_x TO lt_sorted.
`,
  "append-to-sorted",
);

expectHit(
  "空主键 COLLECT 被拒",
  `${HEADER}DATA lt_sum TYPE TABLE OF ty_x WITH EMPTY KEY.
COLLECT ls_x INTO lt_sum.
`,
  "empty-key-collect",
);

expectHit(
  "EXEC SQL 被拒",
  `${HEADER}EXEC SQL. DELETE FROM e071 WHERE obj_name = 'X' ENDEXEC.
`,
  "exec-sql",
);

expectHit(
  "抬头缺项被拒",
  `REPORT zsd_r001.
WRITE 'x'.
`,
  "program-header",
);

expectClean(
  "完整抬头放行",
  HEADER,
);

expectHit(
  "ALV 三档不全",
  `${HEADER}gs_fcat-seltext_l = 'Company Code'.
`,
  "alv-texts",
);

expectHit(
  "硬编码客户端",
  `${HEADER}SELECT bukrs FROM t001 WHERE mandt = '100' INTO TABLE @DATA(lt_out).
`,
  "hardcoded-client",
);

expectHit(
  "SELECT * ",
  `${HEADER}SELECT * FROM t001 WHERE bukrs = @lv_bukrs INTO TABLE @DATA(lt_out).
`,
  "select-star",
);

test("契约版本范围：范围内的版本过", () => {
  const ok = ["1.0.0", "1.0.1", "1.1.0", "1.9.9", "v1.2.3-rc.1"].every((version) =>
    satisfiesRange(version, ">=1.0.0 <2.0.0"),
  );
  return ok ? null : "期望范围内的版本都通过";
});

test("契约版本范围：范围外的版本不过", () => {
  const refused = ["0.9.9", "2.0.0", "2.0.0-rc.1", "not-a-version", ""];
  const left = refused.filter((version) => satisfiesRange(version, ">=1.0.0 <2.0.0"));
  return left.length ? `期望这些版本被拒，实际通过：${left.join("、")}` : null;
});

test("契约版本范围：空范围不算通过", () =>
  satisfiesRange("1.1.0", "") ? "期望空范围不通过" : null,
);

let failed = 0;
for (const item of cases) {
  let problem = null;
  try {
    problem = item.fn();
  } catch (error) {
    problem = String(error && error.message ? error.message : error);
  }
  if (problem) {
    failed += 1;
    console.log(`FAIL ${item.name} — ${problem}`);
  } else {
    console.log(`PASS ${item.name}`);
  }
}
console.log(`\n${cases.length - failed}/${cases.length} 通过`);
if (failed) process.exitCode = 1;
