# 组件状态目录

状态：已采纳。

Storybook 是设计系统组件的可视状态目录。基础组件新增或修改时，至少维护以下状态：默认、禁用、加载、错误、长文本和键盘焦点。

## 当前组件

- Button、IconButton
- Input、Select、Slider
- Tabs、Dialog、Tooltip
- Progress、EmptyState、StatusBadge

## 使用规则

- 业务页面只组合设计系统组件。
- 新增基础变体前先说明现有变体无法覆盖的场景。
- Story 中使用真实长度的中文文案和极端内容。
- 组件通过后再进入工作台页面，避免局部样式反向污染基础组件。
