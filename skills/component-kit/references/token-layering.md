# 样式分层与宿主 Design Token 消费

## 两层解耦样式模型
1. **结构层（Layout & Behavior）**：盒模型、Flex/Grid 排布、定位、遮罩、过渡时长与 `prefers-reduced-motion` 兜底。
2. **语义 Token 层（Theme Consumption）**：所有颜色、圆角、阴影、间距均通过 CSS 自定义属性消费宿主设计系统，并给出安全回退值：

```css
.ck-dialog__panel {
  background: var(--surface-elevated, #ffffff);
  color: var(--text-primary, #0f172a);
  border: 1px solid var(--border-subtle, #e2e8f0);
  border-radius: var(--radius-md, 8px);
}

.ck-dialog__confirm {
  background: var(--brand-primary, #0f766e);
  color: var(--text-on-brand, #ffffff);
}

.ck-dialog__confirm:hover:not(:disabled) {
  background: var(--brand-primary-hover, var(--brand-primary, #115e59));
}
```

## 红线
- 严禁覆盖宿主 `:root` 中的全局主题变量。
- 严禁把第三方品牌皮肤（如 Apple 蓝 `#007aff`）硬编码进通用组件。
- 动画一律配 `@media (prefers-reduced-motion: reduce)` 降级。
