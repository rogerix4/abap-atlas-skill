# 评测材料

两层：**触发**（该命中哪张卡）与**行为**（照着卡做，产物对不对）。形状由 `check.mjs` 把关；内容只靠真实运行。

## 运行产物不入库

`evals/runs/<日期>/` 与 `evals/trigger-runs/<日期>.md` 是**本地实跑记录**：里面有系统 id、客户机、对象名、真实行数与耗时读数。这些是客户独有数据，**不提交、不发布**。

- `.gitignore` 已忽略这两个目录；`tools/check.mjs` 把这条当门禁 —— 忽略规则缺失，或 `package.json` 的 `files` 把 `evals` 带进发布物，都直接失败。
- 要分享结论，只分享不含运行数据的部分：卡片、知识册、`cases/` 的题面与断言。
- 需要留证就留在本机或内部知识库，不要进这个仓库。
## 触发层

`triggers.json`：每张卡 5 条 `should`（该命中）与 3 条 `shouldNot`（该落到 `card` 指定的另一张）。

跑法（需要能调模型的客户端；本仓库不自带模型 runner）：

1. 只开本包入口，逐条发 `should` 的原话，看代理读的是哪张卡。
2. 再发 `shouldNot` 的原话，看是否落到 `card` 指定的那张。
3. 结果记到 `evals/trigger-runs/<日期>.md`：每卡一行 —— 命中 / 未命中，未命中写实际落到的卡。
4. 未命中先改卡片的 `description`（块地图路由块由它生成，跑 `node tools/build-routes.mjs`），不要往里堆关键词；改完只重跑该卡这 8 条。
5. **建议做法**（对应官方 description 优化方法）：把题集按约 60% / 40% 切成 train / validation；每条跑 3 次记触发率；只用 train 的失败改描述，validation 选最佳版本，避免过拟合。

## 行为层

`cases/<id>.json`：`prompt` + `expected_output` + `assertions`。

- `via: "lint:<规则>"` → `tools/lint.mjs` 的 `RULES` 里真有的规则名。
- `via: "naming:<类型>"` → `config/defaults.json` 的 `naming.patterns` 键。
- `via: "manual:<判据>"` → 人工核，写清看哪一处。

跑法：把 `prompt` 交给带本包的代理，产物落 `eval-<id>/outputs/`；按 `assertions` 逐条判，结果写 `grading.json`（字段固定 `text` / `passed` / `evidence`）。

**基线对照**：同一题至少跑两次 —— `with_skill/` 与 `without_skill/`（或 `old_skill/` / `new_skill/` 做版本对比）；每次用干净上下文，避免上一轮残留影响。每次运行附 `timing.json`（`total_tokens`、`duration_ms`、可选 `tool_calls`）。

**汇总指标**：

```powershell
node tools/eval-report.mjs evals/runs/<日期>
```

它扫描 `grading.json` / `timing.json`，写 `benchmark.json`，按组汇总通过率、tokens、耗时、工具调用。比较 `with_skill` 与 `without_skill`：通过率提升要能抵过 token / 耗时增量；只在没有 skill 也能通过的断言说明该规则可删。

附件：`node evals/fixture.mjs <id>` 把 `attachment` 落到临时目录，路径打进 stdout；评测输入不进包目录。
