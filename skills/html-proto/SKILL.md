---
name: html-proto
version: 1.0.0
description: >-
  Zero-build standalone HTML/CSS interactive prototype and component-handoff blueprint that opens
  directly in any browser without React, Vue, npm, or bundlers. Uses semantic :root CSS tokens,
  vanilla interactive state/theme toggles, and data-component boundary annotations for engineering handoff.
  Use when the user explicitly wants a standalone HTML/CSS prototype, clickable wireframe, or zero-build
  design handoff draft (纯HTML原型, 无构建设计稿, 浏览器直接打开预览, HTML交互蓝图, data-component标注).
  Do NOT use for production React/Vue/Next.js/Tailwind web app UI design, redesign, or visual polish
  (use impeccable), nor reusable framework component library packages (use component-kit).
license: MIT
---

# HTML Proto — 零构建纯 HTML/CSS 交互原型与交接蓝图

**认知范式**：双轨路由（Router）+ 交付契约（Contract）+ 离线验证（Verifier）。
交付物只有一个核心价值：**无需安装任何依赖或打包工具，双击即可在浏览器里打开预览、交互，并携带清晰的组件切分标注供工程落地。**

## 规模路由（按需求选最简轨道，拒绝杀鸡用牛刀）

| 轨道 | 适用场景 | 交付产物 |
|---|---|---|
| **Single-Page Track（默认轻轨）** | 单页原型、功能过稿、交互线框、单页搜索/详情/控制台预览 | 单个自包含 `index.html`（内联 `:root` tokens + 语义 CSS + 轻量原生 JS 状态切换 + `data-component` 标注） |
| **Multi-Page Track（按需升级）** | 用户明确要求多页站点、独立 `tokens.css` 预览页或组件目录页 | `tokens.css` + `index.html` + `pages/*.html`（共享同一套 `tokens.css`，页面间相对链接真实可点） |

> **防过度工程与快速闭环红线**：
> - 单页任务绝不强行生成 50+ 无关原子组件页或空壳导航站；禁止在运行时联网拉取外部第三方 GitHub 仓库或外部技能包。
> - **Compact First-Pass（先完整落盘，再精修）**：单页原型无需先读完所有参考，直接一步写出紧凑完整的 `index.html`（核心布局 + 语义 `:root` 与 `[data-theme="dark"]` 变量 + 真实交互状态切换 + `data-component` 标注，约 **160–280 行**高密代码即可，避免单版堆砌数百行冗余假数据或装饰 SVG 拖慢交付），立刻跑 `validate.mjs --strict` 闭环验证，再按需打磨细节。

## 核心交付契约（不变量）

1. **真正零构建自包含**：
   - 纯原生 HTML5 + 现代 CSS + 可选轻量原生 `<script>`；
   - 严禁出现未编译的 JSX、`import React`、Vue SFC 或依赖本地打包器的模块路径；
   - 离线双击即可完整渲染（不强依赖外网 CDN 才能看到基本布局和文字）。
2. **语义化 Design Tokens**：
   - 在 `:root`（及可选 `[data-theme="dark"]`）定义清晰的语义 CSS 变量（surface / text / border / accent / radius / spacing），所有组件样式引用 `var(--...)`。
3. **工程交接标注（`data-component`）**：
   - 在每个核心可复用区块/控件根节点标注 `data-component="SearchBar"`、`data-component="FilterPills"`、`data-component="PreviewPane"` 等语义组件名（可选附 `data-state` 标示当前交互态），方便前端直接映射组件树。
4. **信息优先级、渐进披露与空间容器选型**：
   - **主次分明，拒绝全量平铺**：主画布只直显核心 20% 高频信息与唯一主动作，同决策点并行组块控制在 ≤4–5 组，优先靠留白与字阶区分层级而非堆砌等重卡片或冗余说明小字；
   - **按打断度由低到高选空间载体**：补充明细优先**就地展开**（`<details>`/Inline）→ 极短只读释义用 **`hover+focus` Tooltip**（不含交互控件）→ 局部筛选/菜单/快览用 **点击 Popover**（锚定轻退）→ 需对照主画布上下文的详情/配置用 **Drawer / Sheet** → **仅高危确认或强聚焦流才用阻断 Modal**。
5. **真实可用交互 + 高审美上限**：
   - 交互原型必须真能点（例如筛选、搜索过滤、Tab/主题切换、抽屉/浮层开关、空状态切换），而非死图片；
   - 保持视觉克制（避免默认紫色渐变、无意义霓虹发光或千篇一律的均等卡片墙）；强模型可在契约内自由发挥高水准版式与微交互。

## 确定性离线校验

生成完成后，执行零依赖校验器验证结构、Token、组件标注与本地链接完整性：

```bash
node "<SKILL>/scripts/validate.mjs" <index.html或原型目录> --strict
```

- 退出码 `0` 通过；`1` 表示缺少语义 Token、`data-component` 标注、混入未编译框架代码或存在断链，按输出逐项修复后重跑。

## 高信号 Gotchas

- **明确区分“交接原型”与“生产页面”**：若用户已在 React/Vue/Next.js 仓库里做正式页面开发或视觉改版，直接退出并交由 `impeccable`，不要硬写静态 HTML 覆盖工程代码。
- **暗黑主题不是硬编码反色**：通过 `[data-theme="dark"]` 覆盖语义变量即可，确保正文与占位符在双主题下都具备清晰对比度（≥4.5:1）。
- **窄屏不横向溢出**：使用响应式 Grid / Flex 与 `max-width` / `clamp()`，避免大像素固定宽度。
- **核心信息不藏进纯 Hover**：Hover 仅用于桌面端只读微提示或非阻塞辅助显露，关键操作与校验规则须兼顾键盘 `:focus-visible` 与触屏点击可达。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/disclosure-and-spatial.md](references/disclosure-and-spatial.md) | 信息优先级分层、渐进披露深度与 6 级空间容器（Inline/Tooltip/Popover/Drawer/Modal/Page）选型矩阵 |
| [references/handoff-contract.md](references/handoff-contract.md) | `data-component` 命名规范、状态标注与多页蓝图组织建议 |
| [references/token-skeleton.md](references/token-skeleton.md) | 轻量 `:root` + `[data-theme="dark"]` 语义 Token 起手骨架 |
