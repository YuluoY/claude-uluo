# 组件 API 契约与无障碍速查

## 1. 受控与非受控模式
- **Vue 3**：受控用 `modelValue` + `emit('update:modelValue', next)`；需要时额外提供 `defaultOpen` / `defaultValue` 支持非受控内部态。
- **React**：受控用 `open` + `onOpenChange`（或 `value` + `onChange`），非受控用 `defaultOpen` / `defaultValue`，禁止在组件内静默忽略外部受控值。
- **Web Components**：属性（attribute）与 JS property 同步，状态变更派发带 `bubbles: true, composed: true` 的 `CustomEvent`。

## 2. 独立公开类型 (`types.ts`)
- 所有对外 `Props`、`Emits`、`Slots`、`Expose` 类型定义在 `types.ts` 并由 `index.ts` 重导出，避免消费方因 `.vue` 宏或内部路径无法导入类型。
- 严格禁用 `: any`、`as any`、`Function`；回调函数写清入参与返回类型。

## 3. 常见原语 ARIA 与键盘契约

| 原语类型 | 必配 ARIA | 必配键盘与交互边界 |
|---|---|---|
| **Modal / Alert Dialog** | `role="dialog"` / `"alertdialog"`, `aria-modal="true"`, `aria-labelledby`, `aria-describedby` | `Escape` 关闭（高危告警可显式要求按钮确认）；打开时焦点进入弹层，关闭时焦点归还触发元素 |
| **Drawer / Side Sheet** | 阻断式同 `dialog`；非阻断式用 `role="region"` 或 `complementary` + `aria-label` | `Escape` 收起；非阻断抽屉保留主画布上下文与滚动，不强制锁定背景交互 |
| **Popover（交互轻浮层）** | 触发按钮配 `aria-expanded`、`aria-haspopup`、`aria-controls`（或原生 `popover="auto"`） | `click` / `Enter` / `Space` 切换，点击外部（Light Dismiss）与 `Escape` 关闭并归还焦点 |
| **Tooltip（只读微提示）** | `role="tooltip"` + 触发器 `aria-describedby` | `hover + focus-visible` 显示，`Escape` 隐藏；**严禁包含按钮/链接等交互控件**，不可藏核心信息 |
| **Select / Combobox** | `role="combobox"` / `listbox` / `option`, `aria-expanded`, `aria-activedescendant`, `aria-selected` | `ArrowUp`/`ArrowDown` 移动，`Enter` 选中，`Escape` 收起 |
| **Tabs** | `role="tablist"` / `tab` / `tabpanel`, `aria-selected`, `aria-controls` | `ArrowLeft`/`ArrowRight` 切换，`Home`/`End` 跳首尾 |
| **Switch / Checkbox** | 原生 `<input>` 或 `role="switch"`, `aria-checked`, `aria-disabled` | `Space` 切换，禁用态阻止一切交互 |
