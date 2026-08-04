# 贡献指南

感谢你愿意改进 Biz-BeadCraft。项目优先保证“图片 → 可制作图纸”的闭环稳定，再逐步扩展 3D、导出和项目管理能力。

## 开发环境

- Node.js 22 或更高兼容版本
- pnpm 10
- Chromium（运行 Playwright 时需要）

```powershell
pnpm install
pnpm dev
```

## 分支与提交

- `main` 保持可构建、可测试。
- 新功能使用 `feature/<short-name>`，缺陷修复使用 `fix/<short-name>`。
- 提交信息使用动词开头，例如 `Improve background mask export`。
- 一个提交尽量只解决一个用户问题。

## 修改前的检查

```powershell
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test --run
pnpm build
```

涉及工作台交互时，补充桌面端和移动端 Playwright 流程：

```powershell
pnpm exec playwright test -c playwright.config.ts
```

## 代码约定

- 图片转换算法优先放在 `packages/pattern-core`，并配套纯函数单元测试。
- 大量像素计算不得阻塞主线程，应使用 Worker 或明确的防抖策略。
- 不上传用户图片；新增外部模型或服务时必须更新第三方说明和隐私说明。
- 保持 Pattern 数据格式兼容，涉及序列化时补充旧数据测试。
- UI 修改同时考虑桌面、平板和移动端布局。

## Pull Request

PR 描述请说明：

1. 用户遇到的问题和修改后的行为。
2. 受影响的桌面/移动端流程。
3. 新增或更新的测试。
4. 是否涉及第三方依赖、模型、许可证或隐私行为。

提交前请确认没有密钥、个人路径、原始用户图片、构建产物或测试报告进入 PR。
