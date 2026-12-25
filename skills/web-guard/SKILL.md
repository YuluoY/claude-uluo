---
name: web-guard
version: 1.0.0
description: >-
  Engineering code quality, architecture boundary, and unbiased static-analysis guardrail for Web/TS/JS
  codebases (frontend logic + backend/API). Catches domain/infra layer violations, swallowed exceptions,
  explicit any, missing input/security validation, and fixed-width CSS hazards without false positives on
  Tailwind v4 or oklch(). Use for engineering code review, architecture boundaries, error/type refactoring,
  API security audits, or static checks (工程代码审查, 架构分层, 错误处理与类型安全, 接口安全审计).
  Do NOT use for visual UI design/redesign/polish (use impeccable), line-by-line UI interface/a11y/form
  guideline audits (use web-design-guidelines), standalone HTML prototypes (use html-proto), or trivial Q&A.
license: MIT
---

# Web Guard — Web 工程质量、架构边界与无偏见静态护栏

**认知范式**：工程不变量契约（Contract）+ 零配置静态扫描器（Verifier）+ 代码审查透镜（Critic）。
不教基础语言语法、不强推个人格式化癖好（严格尊重宿主项目既有 K&R/Allman、Tailwind v4、OKLCH 风格），**只抓会造成线上故障、架构腐化与安全漏洞的真实工程问题。**

## 第一步：零配置快速扫描（开箱即跑，无需 package.json）

在修改或审查代码前后，运行确定性静态检查器（支持单文件或目录，零第三方依赖）：

```bash
node "<SKILL>/scripts/check.mjs" <目标路径> [--strict] [--json]
```

- **真实覆盖且零误报**：
  - `[ARCH]` `domain/` 层反向依赖 `infra/`、`infrastructure/`、`api/`、`ui/`、`views/`、`http`
  - `[ERR]` 空 `catch {}` 或 `catch` 中静默 `return null`/`undefined` 吞异常
  - `[TYPE]` 非测试 TS/Vue 代码中的显式 `: any`、`as any`、`<any>`、`@ts-ignore`
  - `[SEC]` `innerHTML`/`dangerouslySetInnerHTML` 风险与硬编码密钥/密码字面量
  - `[CSS]` 容易撑爆窄屏的固定大宽度（`width: >=600px`），**严格放行 `max-width`、`min-width`、`@media`、Tailwind v4 `@import "tailwindcss"` 与 `oklch()`**
- **若宿主项目自有工具链**：在存在 `package.json` 且装好依赖时，补充运行项目自身的 `tsc --noEmit` / `lint` / 单测命令；切勿强行用外部配置覆盖宿主项目风格。

## 五大工程不变量（审查与重构核心透镜）

1. **单向依赖与端口倒置（Architecture Boundary）**：
   - `domain`（核心领域模型与业务规则）必须是纯逻辑，严禁直接导入 HTTP 客户端、数据库驱动、UI 框架或具体基础设施；
   - 需要外部 I/O 时，在 `domain` 定义最小端口接口（Port），由外层 `application`/`api`/`infra` 注入具体适配器。
2. **错误不可沉默（Explicit Error Propagation）**：
   - 严禁空 `catch` 或捕获后悄悄返回 `null`/`false` 掩盖故障；
   - 网络请求必须检查 `res.ok` / HTTP 状态码并附带上下文抛出类型化 `Error`（或返回显式 discriminated union Result），在系统边界清晰处理或向上传播。
3. **系统边界输入校验与安全底线（Boundary Validation & Security）**：
   - 外部入参（API 参数、URL 路径段、表单值、JSON 响应）在进入核心逻辑前必须校验非空、类型、范围（如金额 `> 0` 且有限整数）并做好 URL 编码（`encodeURIComponent`）；
   - 杜绝 XSS 注入与硬编码密钥，敏感错误堆栈不直接回显给终端用户。
4. **严格类型契约（Strict TypeScript）**：
   - 用 `unknown` + 窄化守卫、明确 interface 或泛型替代 `any`；
   - 异步函数和外部接口声明真实返回类型，可空性精准标在具体字段或返回处。
5. **尊重宿主风格与最小必要变更（Host Discipline）**：
   - 严格沿用仓库原有大括号风格、分号、缩进、CSS 体系（Tailwind v4 / CSS Modules / OKLCH 等）；
   - 只修真实缺陷与直接受影响模块，禁止顺手全文件格式化或无关重构。

## 审查报告交付契约（要求输出 REVIEW 文档时）

按严重度分级给出可执行结论，避免空话清单：
- **Blocker / Error**：具体 `file:line`、根因、实际风险、修复方式
- **Warning / Follow-up**：边界隐患或建议补测项
- **Verification**：真实执行的检查命令（如 `check.mjs` / `tsc` / 单测）与实际通过结果

## 高信号 Gotchas

- **绝不把合法现代 CSS 当成 Bug**：`@import "tailwindcss"`（Tailwind v4 无 `tailwind.config.js` 是完全合法的）、`oklch()`、`max-width: 1200px`、`@media (max-width: 768px)` 都是现代最佳实践，禁止误报或删改。
- **不要越界干涉视觉审美或纯 UI 交互清单**：色彩搭配、排版层次、页面视觉打磨归 `impeccable`，逐行 UI 无障碍/表单/焦点/动效合规清单归 `web-design-guidelines`，本 skill 只做工程正确性、架构分层、错误处理、类型安全与静态安全门禁。
- **先跑扫描再改，改完复扫收口**：先用 `check.mjs` 建基线，修完再跑一次确认 0 error。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/architecture.md](references/architecture.md) | 领域分层、端口适配器（Ports & Adapters）与循环依赖解耦模式 |
| [references/error-and-types.md](references/error-and-types.md) | 显式错误传播、Result/Error 契约与严格 TS 边界窄化 |
| [references/api-and-security.md](references/api-and-security.md) | REST/HTTP 边界校验、幂等、XSS/SSRF/凭证安全红线 |
| [references/static-checklist.md](references/static-checklist.md) | 前端数据四态（加载/空/错/满）、可观测性与审查自检要点 |
