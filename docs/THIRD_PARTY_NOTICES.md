# 第三方组件与模型说明

图片背景移除功能在用户主动点击后，才会从 Hugging Face 下载所选模型并在浏览器本地运行。原始图片、遮罩和导出结果不会上传到模型服务。

## 运行时

- [Transformers.js](https://github.com/huggingface/transformers.js) — Apache License 2.0
- 浏览器中的 ONNX Runtime 由 Transformers.js 按其依赖和许可证条款使用。

## 可选背景移除模型

- `Xenova/modnet`（界面名称：人像快速）— Apache License 2.0
  来源：[模型页](https://huggingface.co/Xenova/modnet)；适合人像抠图。当前锁定版本：`fa2fa546052fba4c08921230a26cc69a333fca12`。
- `onnx-community/ormbg-ONNX`（界面名称：通用均衡）— Apache License 2.0
  来源：[模型页](https://huggingface.co/onnx-community/ormbg-ONNX)；适合人物、宠物和一般物体。当前锁定版本：`034e2d884afbab897e10e78fc5bb566b29533fd6`。
- `onnx-community/BiRefNet_lite-ONNX`（界面名称：通用精细）— MIT License
  来源：[模型页](https://huggingface.co/onnx-community/BiRefNet_lite-ONNX)；需要支持 `shader-f16` 的 WebGPU。当前锁定版本：`de15b22ba131738a16dff04aab8bdf8dc32e3ac1`。

模型权重由模型作者和 Hugging Face 托管，首次使用时会产生网络下载；后续是否命中缓存取决于浏览器存储策略。模型许可证及模型卡可能由上游更新，发布前应重新核对对应模型页面。
