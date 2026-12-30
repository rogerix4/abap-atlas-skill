// Orca ADE bot 目标清单：单个开发 bot `abap-atlas`。
// 安装器只写该 bot 的 bot home 文件 / MCP / 设置；大任务 / 并行任务由它用 Orca worker
// （`orca orchestration worker-start ...`）按需协助，没有常驻协作 bot；Bots 文件夹与群聊由
// owner 在 Orca UI 管理（单 bot 归属即可），安装器不改文件夹、群聊或成员关系。
// 安装器、检查脚本与测试共用这一份真源；模板在仓库 `orca/` 下（不进普通 skill 包体）：
// `orca/SOUL.md` 与 `orca/MEMORY.md`。
export const MAIN_BOT_NAME = "abap-atlas";

export const ORCA_BOTS = [
  {
    name: MAIN_BOT_NAME,
    role: "main",
    label: "ABAP 开发 bot",
    purpose: "ABAP / CDS / RAP 后端开发 bot：按 abap-atlas 技能包做 ABAP 工作，经 abap-atlas MCP 访问 SAP",
    soul: "orca/SOUL.md",
    memory: "orca/MEMORY.md",
  },
];

export function findOrcaBot(name) {
  if (typeof name !== "string" || !name.trim()) return null;
  const lower = name.toLowerCase();
  return ORCA_BOTS.find((item) => item.name === name) || ORCA_BOTS.find((item) => item.name.toLowerCase() === lower) || null;
}
