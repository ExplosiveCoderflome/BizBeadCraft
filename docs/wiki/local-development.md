# 本地开发环境

状态：已采纳。

## 前置条件

- Node.js 22 或更高兼容版本。
- pnpm 10。
- Chromium（用于 Playwright）。

## 启动

```powershell
pnpm install
pnpm dev
```

工作台默认地址：`http://localhost:4173/workspace`。

## 工程命令

```powershell
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test --run
pnpm build
pnpm test:e2e
pnpm storybook
```

所有命令从仓库根目录执行。子包不得绕过根级质量门槛独立发布。
