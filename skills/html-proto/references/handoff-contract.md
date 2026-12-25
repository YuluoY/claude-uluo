# 工程交接标注契约（Handoff Contract）

## 1. `data-component` 标注原则
- 只标**有复用或拆分价值的结构边界**（如 `AppHeader`、`SearchBar`、`FilterPills`、`ResultList`、`ResultCard`、`DetailPreview`、`EmptyState`），不要给每个普通 `<span>`/`<p>` 乱加标注。
- 命名采用 PascalCase，与目标工程组件名直接对应。
- 对有多态的区块可补 `data-state="idle|loading|empty|active"`，方便前端对照实现状态机。

## 2. 单页 vs 多页组织
- **单页原型（Single-Page）**：全放在一个 `index.html` 中，样式写在 `<style>`，交互写在底部 `<script>`，零外部文件即可直接转发审阅。
- **多页原型（Multi-Page）**：
  ```text
  prototype/
  ├── tokens.css          # 共享语义变量与双主题
  ├── index.html          # 入口总览或主页面
  └── pages/
      ├── list.html
      └── detail.html
  ```
  所有页面通过相对路径 `<link rel="stylesheet" href="../tokens.css">` 共享 Token，链接彼此可点击跳转。
