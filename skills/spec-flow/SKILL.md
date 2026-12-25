---
name: spec-flow
version: 1.0.0
description: >-
  Adaptive specification, architecture design-doc, and existing-feature change governance
  (impact analysis, spec/plan/tasks sync, rollback strategy, and verifiable acceptance checklists)
  for multi-module features, major architectural migrations, or breaking requirement changes.
  Routes by task scale so micro edits stay zero-ceremony while major changes get full traceability.
  Use when the user explicitly asks for architecture design docs, feature spec/plan/tasks planning,
  or structured requirement change impact analysis and doc sync (架构设计稿, 技术选型评审, 规格驱动,
  需求变更影响分析, 同步更新spec/plan, 变更留痕与验收清单).
  Do NOT use for small bug fixes, single-function edits, minor refactors, adding a simple field or
  unit test, or general coding Q&A — execute those directly without creating spec bureaucracy.
license: MIT
---

# Spec Flow — 自适应规格设计与需求变更治理

**认知范式**：按规模路由（Router）+ 统一文档契约（Contract）+ 零误报校验器（Verifier）。
彻底废除僵化的 10 阶段状态机与 `.skill-state.json` 仪式——**让任务规模决定文档重量，绝不为了小修改造纸山，也不让重大架构变更失控无痕。**

## 第一步：三档规模路由（决定写不写文档、写多轻）

| 档位 | 适用场景 | 做法（最小充分原则） | 产出 |
|---|---|---|---|
| **Micro（微改直做）** | 单函数 Bug 修复、补参数校验、加单个字段、小重构、补单元测试 | **零文档仪式**，直接最小改动修改代码并验证 | 仅代码与测试（**严禁**为微改创建 `spec/plan/tasks/retrospective`） |
| **Standard（常规特性/中型变更）** | 单模块新功能、清晰接口扩展、需留痕的常规需求变更 | 在 `specs/<feature>/` 更新或创建精炼 `spec.md`（目标、非目标、核心设计、可勾选验收清单 `- [ ]`） | `specs/<feature>/spec.md`（或变更小节） |
| **Major（跨模块架构/重大存量变更）** | 新建多模块子系统、技术选型迁移、破坏性需求变更（如 Session→JWT、同步→异步队列） | 统一目录契约产出影响分析、更新后规约、实施/回滚计划与独立验收清单，并跑 `validate.mjs --mode major --strict` | `specs/<feature>/` 完整且精炼的变更文档集 |

> **混合请求规则**：如果用户一次提出两个任务（例如任务 A 是架构级 JWT 迁移，任务 B 是单函数价格校验修复），**分别按各自档位路由**——任务 A 走 Major 治理，任务 B 走 Micro 直接修代码！

## 统一目录与文档契约（新建与存量变更无缝衔接）

全部落盘在代码仓库的 `specs/<feature>/` 下，**仅有一套目录结构**（消除历史两套方案打架）：

```text
specs/<feature>/
├── spec.md                     # 唯一权威当前规约（存量变更时同步更新至最新状态）
├── plan.md                     # [Major] 实施步骤、兼容过渡与回滚方案（可用 Mermaid 图示）
├── checklist.md                # [Major] 可独立逐项勾选的验收清单（- [ ] ...）
└── changes/                    # [存量 Major 变更留痕，可选]
    └── CHG-NNN-slug.md         # 变更原因、Delta 对比、代码/数据/接口影响面与风险等级表
```

### 核心写作不变量
1. **影响面与回滚优先（Major 必填）**：重大变更必须写清 **影响范围（接口/数据/兼容/依赖模块）**、**风险与缓解**、**灰度或回滚方案**。
2. **验收清单可机器/人工核验**：每条 `- [ ]` 写清可观察结果或命令验证标准，不写“功能正常”“代码优雅”等虚话。
3. **零仓库污染**：**严禁修改用户 `.gitignore`**，严禁创建临时状态文件（`.skill-state.json`），严禁硬编码要求使用特定搜索或 MCP 工具名。
4. **图表用原生 Mermaid**：流程、状态与架构图直接用 fenced ```` ```mermaid ````（允许在节点标签内使用 `<br/>` 换行，校验器自动剥离代码块零误报）。

## 确定性校验闭环

对 Standard / Major 产出的文档执行零依赖校验（`--strict` 真实将警告视为失败返回退出码 1）：

```bash
# Standard 模式校验
node "<SKILL>/scripts/validate.mjs" specs/<feature>

# Major 模式严格校验（额外校验影响分析/回滚方案与验收清单）
node "<SKILL>/scripts/validate.mjs" specs/<feature> --mode major --strict
```

## 高信号 Gotchas

- **绝不把 Micro 任务拖进文档瀑布**：用户让你给一个函数加负数校验或修小 Bug，直接改代码，不要写一份 `spec.md`。
- **更新存量 `spec.md` 本身**：存量变更不能只写 `CHG-NNN.md` 而不更新 `specs/<feature>/spec.md`，否则后续开发者读主 `spec.md` 会看到过期设计。
- **模板占位符必须清零**：禁止留下 `{{...}}`、`[TBD]`、`[待填]` 或字面量 `git config user.name`；日期统一 ISO 8601（`YYYY-MM-DD`）。
- **紧急线上止血（Urgent）**：允许先止血验证、后补最小变更记录，绝不因流程卡死线上恢复。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/templates.md](references/templates.md) | 查阅精简的 `spec.md`、`plan.md`、存量 `CHG-NNN.md` 与 `checklist.md` 结构模板 |
| [references/change-checklist.md](references/change-checklist.md) | 重大迁移（鉴权、数据模型、同步转异步）的影响分析与回滚核对清单 |
