---
name: component-kit
version: 1.0.0
description: >-
  Architecture and implementation contract for reusable cross-project UI component library primitives
  and composite business components (Vue 3, React, Web Components). Enforces barrel public entrypoints,
  decoupled TypeScript types, headless composable/hook logic separation, semantic host CSS token
  consumption, and ARIA/keyboard accessibility, verified by a source-level static validator.
  Use when building or refactoring reusable UI component library packages (组件库开发, 原子原语组件,
  跨项目复用组件, Button/Input/Dialog/Select/DatePicker 原语设计, Props/Slots/Types 与逻辑视图解耦).
  Do NOT use for one-off application pages, dashboard layouts, or visual redesign/polish (use impeccable),
  standalone zero-build HTML prototypes (use html-proto), nor backend/pure-logic utilities (use web-guard).
license: MIT
---

# Component Kit — 跨项目 UI 组件库原语工程契约

**认知范式**：架构契约（Contract）+ 源码验证器（Verifier）+ 设计评审透镜（Critic）。
不重述框架基础语法、不强塞第三方品牌皮肤、不强迫写 9 节中文官僚 README——**聚焦真正决定组件库可维护性、可组合性与无障碍质量的硬边界。**

## 第一步：层次判定（不串层）

| 层级 | 定位 | 允许依赖 | 严禁越界 |
|---|---|---|---|
| **原子原语层（Primitives）** | `Button`、`Input`、`Dialog`、`Select`、`Popover` 等跨业务通用原语 | 仅基础工具、宿主设计 Token（CSS 变量）、标准浏览器/框架 API | 严禁耦合业务 API、业务文案、特定 store 或硬编码品牌色 |
| **业务复合层（Domain Composite）** | `UserSelect`、`OrderTable` 等带领域语义的可复用组件 | 组合原子原语 + 抽象数据适配器/Props 注入 | 严禁侵入或修改原子原语内部私有 DOM / 样式 |

## 目录与解耦契约（默认标准，服从宿主既有规范）

每个对外可复用组件独立建目录，**一入口、三解耦**：

```text
<component-name>/
├── index.ts                # 唯一公开出口：导出组件本体与公开类型（封装内部实现）
├── types.ts                # 独立公开类型：Props / Emits / Slots / Expose，零 explicit `any`
├── use<Component>.ts       # 状态、受控/非受控同步、键盘/焦点等交互逻辑（纯静态展示组件可省）
├── <Component>.vue|.tsx    # 薄视图渲染层：绑定语义结构、ARIA 与插槽
└── <Component>.css         # 结构样式 + 消费宿主 CSS Token 变量（var(--...)）
```

## 核心设计不变量（强弱模型共享底线）

1. **受控与非受控兼容**：表单与弹层组件（如 `Dialog`、`Select`、`Input`）清晰定义受控接口（Vue `modelValue` + `update:modelValue`；React `value`/`open` + `onChange`/`onOpenChange`），并在必要时支持默认初值。
2. **宿主设计 Token 优先（严禁强塞第三方皮肤）**：
   - 先检查工作区是否已有 `tokens.css` / 主题变量（如 `--brand-primary`、`--surface-elevated`、`--text-primary`）；
   - 样式必须消费宿主变量（`background: var(--brand-primary, ...)`），**绝不硬编码特定大厂配色覆盖宿主品牌**；
   - 三层样式分离思想：结构定位（布局/层级）与语义 Token（表面/前景色/边框/圆角）分离，避免在组件内部写死全局不可覆盖的 `!important` 或任意 `z-index: 9999`。
3. **无障碍、键盘与浮层语义一等公民**：
   - 模态/抽屉类（Dialog/Modal/Drawer）：阻断式提供 `role="dialog"`、`aria-modal="true"`、`aria-labelledby`/`aria-describedby`、`Escape` 关闭与焦点进入/归还；非阻断侧栏（Drawer）允许保留主画布交互上下文；
   - 轻浮层区分职责：**Tooltip** 仅承载只读短释义（`hover + focus-visible` 触发、`role="tooltip"`、严禁内嵌交互控件）；**Popover** 承载轻量交互内容（`click` 触发、锚定源元素、支持点击外部与 `Escape` 轻退）；
   - 选择/菜单/选项卡类：支持键盘方向键与 `Enter`/`Space` 激活，禁用态不接受误操作；交互元素优先原生语义标签（`<button>`、`<dialog>`、Popover API），少用可点击 `<div>`。
4. **严格类型，零 `any`**：公开 Props/Emits/Slots/Expose 全量导出，可空性标在使用处，不依赖编译器私有宏锁死外部消费方的类型推导。
5. **文档克制务实**：若项目需要文档，写清组件定位、核心 Props/Slots 表和 1–2 个最小可运行示例即可，不搞机械套节填空。

## 确定性源码校验

实现完成后，执行源码级静态验证器（真正检查 `.ts/.vue/.tsx/.css` 源码，绝不跳过假通过）：

```bash
node "<SKILL>/scripts/validate.mjs" <component-dir> --strict
```

- 退出码 `0` 通过；`1` 时按具体规则（缺失 `index.ts` / `types.ts` / 出现 `: any` / 缺失 CSS Token 变量或 ARIA/键盘处理）修复源码后复检。

## 高信号 Gotchas

- **别为了“规范”花光全部预算写文档而不写代码**：源码契约、逻辑解耦、无障碍与 Token 消费永远是第一优先级。
- **单向数据流与最小惊讶**：组件内部绝不直接修改传入的 prop 对象；受控关闭请求通过事件通知父级而非悄悄自篡改外部状态。
- **浮层避坑**：下拉/弹层避免受限于父级 `overflow: hidden`，优先 `<Teleport>` / Portal 或原生 `<dialog>` / Popover API。

## 按需查阅 references/

| 文件 | 何时读取 |
|---|---|
| [references/api-and-a11y.md](references/api-and-a11y.md) | 受控/非受控 API 设计、插槽约定与常见原语 ARIA/键盘速查 |
| [references/token-layering.md](references/token-layering.md) | 结构层/语义 Token 层样式分离与组件覆写接口模式 |
