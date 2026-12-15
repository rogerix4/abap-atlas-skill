# 安全

## 报告问题

用 GitHub 的私密漏洞报告（Security → Report a vulnerability），不要开公开 issue。

## 这个包不接触任何 SAP 系统

`abap-atlas-skill` 是**文档与流程**：任务卡、知识册、契约。它自己不发网络请求、不存凭据、不读 SAP，也**不带可执行钩子**。

- 连远端的是 `abap-atlas` MCP 服务器，它的 `policy`（读写开关、包白名单、系统模式）管住能碰到什么。本包**不替代**那层：包里没有绕过 policy 的通道。
- 确定性校验（建表类名字、传输描述 ASCII、SQL 只读、回读）在 `abap-atlas` 的工具里，**不是安全边界**。
- 安装时写进目标仓库的是 `.github/` 下的文件，`install --apply` 之前可以预演看清单。

## 包里不该出现的东西

系统 id、地址、账号、客户对象名、真实业务数据。`tools/check.mjs` 的隐私门按 `tools/sensitive-rules.json` 扫；项目私有配置放包外（`docs/PRIVATE-CONFIG.md`）。

## 支持的版本

当前发布线：`1.0.x`。旧版本不单独修，出问题先升到当前版本再报。
