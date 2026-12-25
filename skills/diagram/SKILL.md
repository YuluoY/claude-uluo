---
name: diagram
version: 1.0.0
description: >-
  Technical diagram & static figure compiler for architecture docs, papers, patents, and reports.
  Unifies Mermaid (flowchart, sequence, ER, class, state, gantt, mindmap, C4, timeline, git) and
  Matplotlib/PIL direct rendering (radar, sankey, swimlane, quadrant, layered architecture) behind
  a single python3 CLI with deterministic theme injection and validation.
  Use when the user asks to draw, render, or export technical diagrams or static charts (流程图,
  架构图, 时序图, ER图, 状态图, 类图, 甘特图, 思维导图, 雷达图, 桑基图, 专利附图, 论文插图).
  Do NOT use for interactive frontend web charts (ECharts/Recharts/Chart.js), web UI page design
  (use impeccable), standalone HTML prototypes (use html-proto), or animated video scenes (use video).
license: MIT
---

# Diagram — 技术图表与静态插图编译器

**认知范式**：编译器原语（Compiler）+ 输出契约（Contract）。
模型负责表达清晰的关系、层级与数据；样式注入、语法自检与 Matplotlib/PNG 渲染统一交给单入口脚本 `python3 "<SKILL>/scripts/diagram.py"`。

## 选路决策（两条路径）

| 场景 | 适用类型 | 推荐命令 |
|---|---|---|
| **路径 A · 语义图表**（Mermaid 源码 / 可选导图） | `flowchart`, `sequence`, `er`, `class`, `state`, `gantt`, `pie`, `timeline`, `mindmap`, `git`, `c4`, `journey` | 直接编写或用 `template` 起稿 → `enforce --type <t> --theme <theme>` 规范化与注入主题 → 需要图片且已装 `mmdc` 时 `export` |
| **路径 B · 数据驱动直出**（YAML/JSON → 图） | `radar`, `sankey`, `swimlane`, `quadrant`, `c4`, `journey`（其中 `radar`/`sankey`/`swimlane` **无需 `mmdc`**，自动走 Matplotlib 渲染 PNG） | `schema --type <t>` 查字段 → 写 YAML/JSON → `generate --type <t> --data data.yaml -o out.png` |
| **路径 C · 多层论文/专利架构图**（Matplotlib 直出） | N 层系统架构、跨层虚线箭头与模块分区 | `layered --layout arch.yaml --theme default -o arch.png` |

## 核心命令速查

将 `<SKILL>` 替换为本 skill 所在目录路径（全平台统一使用 `python3`）：

```bash
# 查看支持类型与别名
python3 "<SKILL>/scripts/diagram.py" types

# 规范化 + 注入主题（支持 default / dark / midnight / warm / business）
python3 "<SKILL>/scripts/diagram.py" enforce input.mmd --type sequence --theme dark

# 语法与样式校验（退出码 0 通过，1 失败）
python3 "<SKILL>/scripts/diagram.py" validate output.mmd --type sequence

# 数据驱动生成（如雷达图直出 PNG，无需 mmdc）
python3 "<SKILL>/scripts/diagram.py" schema --type radar
python3 "<SKILL>/scripts/diagram.py" generate --type radar --data radar.yaml -o radar.png

# 导出 Mermaid 图片（需要系统安装 mmdc；若未安装将返回退出码 1 并给出提示）
python3 "<SKILL>/scripts/diagram.py" export output.mmd --theme dark -o output.png

# 多层论文/专利架构图（Matplotlib 直出，无需 mmdc）
python3 "<SKILL>/scripts/diagram.py" layered --theme default -o arch.png
```

## 质量契约（不变量）

- **主题显式真实生效**：使用 `enforce --theme <name>` 或规范 `%%{init: ...}%%` 块，禁止声称深色主题却产出白底 `#ffffff` 背景；深色场景选 `dark` 或 `midnight`，黑白论文/专利附图选 `default`。
- **真实图片验证**：要求输出 PNG/SVG 时，必须验证目标文件真实存在且非空有效；若环境缺少 `mmdc`，对 `radar`/`sankey`/`swimlane`/`layered` 直接用 Matplotlib 渲染，对纯 Mermaid 明确交付已通过 `validate` 的 `.mmd` 源码并如实说明缺少 `mmdc`（绝不伪报成功）。
- **释放强模型上限**：熟悉 Mermaid 语法时无需强制先调 `template`，可直接起草后过 `enforce`/`validate`；弱模型或生疏图种先调 `template` 或 `schema` 查准确字段，避免猜键名。
- **跨平台路径**：临时文件放在当前工作目录或系统临时目录，不硬编码 `/tmp/`，命令一律写 `python3`。

## 高信号 Gotchas

- **`radar` 数据字段是 `axes` + `items`（不是 `series`）**：不确定字段时先跑 `schema --type <t>`，一秒确认零试错。
- **`pie`/`gantt`/`timeline` 走路径 A（Mermaid 语法）**：不要传 `--data` 走 `generate`。
- **含特殊字符的节点标签加引号**：括号、冒号、斜杠或 `<br/>` 放在引号内（如 `A["网关 (HTTPS)"]`），防止 Mermaid 解析报错。
- **单图克制信息密度**：流程图/架构图尽量控制在 8–18 个核心节点，过复杂时拆分为总览图 + 子模块细化图。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/style-spec.md](references/style-spec.md) | 论文/专利/深色汇报配色与字体细节 |
| [references/config-system.md](references/config-system.md) | 自定义主题 YAML（`assets/themes/diagram-themes.yaml`）或分层架构布局 YAML |
| [references/export-guide.md](references/export-guide.md) | 高分辨率导出尺寸、透明背景与矢量 SVG 说明 |
| [references/troubleshooting.md](references/troubleshooting.md) | 中文字体缺字、Matplotlib/mmdc 缺失排查 |
