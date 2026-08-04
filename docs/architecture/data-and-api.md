# 数据与接口

## 1. 核心数据模型

### Pattern

```ts
type Pattern = {
  id: string
  width: number
  height: number
  cells: Uint16Array
  paletteId: string
  boardWidth: number
  boardHeight: number
  sourceImageHash?: string
  algorithmVersion: string
  ironingLevel: number
}
```

`cells` 使用色号索引而不是 RGB。空白格使用保留值；保存和传输时使用压缩后的二进制或 RLE，避免大型图纸膨胀成 JSON 数组。

### PaletteColor

```ts
type PaletteColor = {
  id: string
  paletteId: string
  brandCode: string
  displayName: string
  hex: string
  sortOrder: number
  materialTags: string[]
  active: boolean
}
```

色卡必须有版本号。颜色调整不能直接覆盖历史色卡，否则旧项目无法复现。

## 2. MVP API

| 方法 | 路径                         | 说明               |
| ---- | ---------------------------- | ------------------ |
| GET  | `/api/palettes`              | 获取可用色卡       |
| GET  | `/api/palettes/:id/colors`   | 获取色卡颜色       |
| POST | `/api/projects`              | 创建项目           |
| GET  | `/api/projects/:id`          | 读取项目和最新版本 |
| POST | `/api/projects/:id/versions` | 保存 Pattern 版本  |
| POST | `/api/exports`               | 创建导出任务       |
| GET  | `/api/exports/:id`           | 查询导出状态       |

## 3. 接口原则

- 所有请求返回稳定的错误码和用户可读提示。
- 保存版本使用客户端生成的幂等键。
- 长任务返回任务 ID，不保持长连接等待。
- 版本记录包含 `algorithmVersion` 和 `paletteVersion`。
- 未登录用户只使用本地存储；登录后再同步。
