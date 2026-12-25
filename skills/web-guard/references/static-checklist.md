# 前端工程四态与静态自检要点

## 数据驱动视图四态完整性
任何异步数据加载视图须显式覆盖：
1. **Loading**：骨架屏或轻量占位，防止布局跳动（CLS）；
2. **Empty**：明确空态文案与下一步引导；
3. **Error**：脱离文档流提示或预留错误槽位 + 重试出口，不静默白屏；
4. **Data**：正常数据展示与超长文本截断/溢出保护。

## 静态与宿主风格自检
- 先运行 `node "<SKILL>/scripts/check.mjs" <path>` 消除所有 `[ERROR]`；
- 宿主已配置 `tsconfig.json` / ESLint / Vitest 时，同步运行项目原生检查命令；
- 严格保留宿主项目的格式化风格与现代 CSS 特性（Tailwind v4 `@import "tailwindcss"`、`oklch()`、`max-width`、`@media`）。
