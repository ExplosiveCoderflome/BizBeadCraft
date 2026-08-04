# 技术架构

## 1. 架构决策

采用 Web/PWA 优先、浏览器端优先处理、服务端负责同步与重任务的方案。

### 推荐技术栈

| 层次         | 方案                            | 责任                               |
| ------------ | ------------------------------- | ---------------------------------- |
| 应用前端     | React + TypeScript + Vite       | 编辑器、工作流和响应式页面         |
| UI           | Tailwind CSS + Radix Primitives | 语义令牌、工具界面和可访问交互     |
| UI 文档/测试 | Storybook + Playwright          | 组件状态目录与页面截图回归         |
| 状态         | Zustand                         | 当前项目、选区、预览和导出状态     |
| 本地数据     | IndexedDB + Dexie               | 草稿、网格数据和最近项目           |
| 2D 渲染      | PixiJS 8 + @pixi/react          | 单纹理网格图、缩放、选区和批量绘制 |
| 3D 渲染      | Three.js + React Three Fiber    | 拼豆模型、相机、灯光和交互         |
| 3D 批量化    | Three.js InstancedMesh          | 大量相同豆粒的高效渲染             |
| 图像计算     | Web Worker + OffscreenCanvas    | 缩放、量化、抖动和统计             |
| 模型推理     | ONNX Runtime Web                | 可选的主体分割和图片增强           |
| API          | NestJS                          | 账户、项目、色卡和导出任务         |
| 图像任务     | Python Worker（后置）           | OpenCV、Pillow 和重型模型          |
| 数据库       | PostgreSQL                      | 用户、项目、版本、色卡和分享       |
| 文件存储     | S3 兼容对象存储                 | 原图、缩略图和导出文件             |
| 异步任务     | Redis + BullMQ                  | 高清导出、批量转换和清理任务       |

## 2. 模块边界

```text
apps/web
  ├─ features/import        图片上传与裁切
  ├─ features/conversion    图像到网格的策略
  ├─ features/pattern        网格编辑和项目状态
  ├─ features/preview-3d     3D 豆粒与熨烫材质
  ├─ features/materials      色卡与用量统计
  └─ features/export         PNG/PDF/效果图导出

packages/pattern-core        与界面无关的 Pattern 数据和算法
packages/palette             色卡、色号和颜色距离
packages/rendering           2D/3D 渲染共享类型和参数
packages/design-system       UI 令牌、基础组件和交互模式
services/api                 账户、项目、版本、分享 API
services/worker              重型转换和导出任务
```

依赖方向必须保持：`feature → design-system / domain packages`；基础 UI 组件不能依赖业务 feature；服务端不直接依赖前端组件；3D 渲染读取 Pattern，不反向修改转换算法。完整规则见 [UI 工程架构](../design/ui-architecture.md)。

### M0 实际工程基线

- `apps/web`：Vite 8 + React 19 + Tailwind 4 工作台。
- `packages/design-system`：Radix Primitives、Lucide 和 Storybook 10。
- `packages/pattern-core`：Pattern、PatternCommand、统计与序列化。
- `packages/palette`：基础色卡和色号查询。
- `packages/rendering`：2D 视口、命中、裁剪和图纸差异检测，以及 2D/3D 预览公共契约。
- 根级命令统一执行 lint、格式、类型、测试、构建和端到端测试。

依赖策略为“优先当前稳定新版本，同时不突破上游 peer compatibility”。因此 TypeScript 使用 `typescript-eslint` 当前稳定支持范围内的最新版本。

### M1 2D 渲染实现

`apps/web` 的 `PatternPixiCanvas` 用一个离屏 Canvas 维护颜色索引纹理，并以一个 Pixi `Sprite` 显示图案。单格编辑只更新变化像素；选中格、悬停格和高倍率网格线由独立 `Graphics` 图层绘制。视口只变换世界容器，不触发图案重绘。WebGL 不可用时降级到原生 Canvas 2D；`Pattern` 与 `PatternCommand` 仍是唯一业务数据源。

## 3. 图像转换策略

第一版将转换运行在 Web Worker 中，避免大图处理阻塞界面。流程为：裁切 → 缩放 → 色卡匹配 → 可选抖动 → 相似色合并 → 孤立点清理 → 生成统计。

每一步都应是可替换策略，而不是散落在 UI 事件中。后续可按人像、宠物、动漫和 Logo 使用不同策略。

## 4. 3D 预览策略

- 每种豆粒尺寸维护一个基础几何体。
- 使用 InstancedMesh 存储位置、颜色和实例状态。
- 通过 instanceId 支持单颗豆点击。
- 熨烫程度用 0 到 1 的参数驱动预设几何、孔洞可见度和材质粗糙度。
- 透明、夜光、珠光等特殊材质按材质组拆分渲染。
- 超大图使用 LOD、简化几何或平面化预览。

WebGL 作为默认渲染路径；WebGPU 只作为后续增强，不作为 MVP 的硬依赖。

## 5. 性能目标

- 桌面端 128 × 128 网格的 3D 预览接近 60 FPS。
- 中端移动设备至少保持 30 FPS。
- 普通图片转换不依赖服务器，界面不出现长时间阻塞。
- 2 万颗以内支持实时局部编辑；超过阈值自动降级显示。
- 首次打开 3D 预览尽量控制在 2 秒内。

## 6. 隐私与故障回退

- 普通转换默认在本地完成，原图不必上传。
- 用户主动使用云端 AI 或跨设备同步时才上传原图。
- WebGPU、AI 模型和高质量导出失败时，回退到 WASM、基础分割和客户端导出。
- 所有导出任务都带幂等键，重复请求不重复计费或生成。
