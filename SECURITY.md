# 安全

## 报告问题

用 GitHub 的私密漏洞报告（Security → Report a vulnerability），不要开公开 issue。

## 这个包不接触任何 SAP 系统

`abap-atlas-skill` 是**文档与流程**：任务卡、知识册、契约。它自己不发网络请求、不存凭据、不读 SAP，也**不带可执行钩子**。

- 连远端的是 `abap-atlas` MCP 服务器，它的 `policy`（读写开关、包白名单、系统模式）管住能碰到什么。本包**不替代**那层：包里没有绕过 policy 的通道。
- 确定性校验（建表类名字、传输描述 ASCII、SQL 只读、回读）在 `abap-atlas` 的工具里，**不是安全边界**。
- 普通模式安装只写 `.agents/skills/abap-atlas/`（用户级 `~/.agents/skills/abap-atlas/`）；Orca 模式只写 bot home 下的 `skills/abap-atlas/`、按条件写 `SOUL.md` / `MEMORY.md` 并调用 `orca bot tools add`。`install --apply` 之前可以预演看清单；配置文件只检查存在性，不读取内容。

## 包里不该出现的东西

系统 id、地址、账号、客户对象名、真实业务数据。`tools/check.mjs` 做内容 / 结构 / 契约检查；格式与隐私检查由维护流水线负责（不在本仓阻断），项目私有配置放包外（`docs/PRIVATE-CONFIG.md`）。

## 支持的版本

当前发布线：`1.0.x`。旧版本不单独修，出问题先升到当前版本再报。
