import type { RawImage } from '@huggingface/transformers'

import {
  BACKGROUND_MODEL_CONFIGS,
  type BackgroundModel,
  BackgroundRemovalErrorCode,
  BackgroundRemovalStage,
  BackgroundRemovalWorkerRequest,
  BackgroundRemovalWorkerResponse,
} from '../lib/backgroundRemovalWorker'

type ProgressInfo = {
  status: string
  progress?: number
  loaded?: number
  total?: number
  file?: string
}

type BackgroundRemover = ((image: RawImage) => Promise<RawImage>) & {
  dispose?: () => void | Promise<void>
}

const workerScope = self as unknown as {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<BackgroundRemovalWorkerRequest>) => void,
  ) => void
  postMessage: (message: BackgroundRemovalWorkerResponse, transfer: Transferable[]) => void
}

let remover: BackgroundRemover | null = null
let loadedModel: BackgroundModel | null = null

workerScope.addEventListener('message', (event) => {
  if (event.data.type !== 'remove-background') return
  void runRemoval(event.data)
})

async function runRemoval(request: BackgroundRemovalWorkerRequest): Promise<void> {
  let stage: BackgroundRemovalStage = 'download'
  try {
    postProgress(request.id, stage, 0)
    const transformers = await import('@huggingface/transformers')
    transformers.env.allowLocalModels = false
    transformers.env.useBrowserCache = true

    const config = BACKGROUND_MODEL_CONFIGS[request.model]
    if (config.requiresWebGPU && !(await hasWebGPU())) {
      throw createCodedError('webgpu-unavailable', '当前设备不支持 WebGPU，请改用均衡档位。')
    }

    if (!remover || loadedModel !== request.model) {
      await disposeRemover()
      remover = (await transformers.pipeline('background-removal', config.id, {
        revision: config.revision,
        device: config.device,
        dtype: config.dtype,
        progress_callback: (info: ProgressInfo) => {
          if (info.status === 'progress_total') {
            postProgress(request.id, 'download', info.progress ?? 0, info.loaded, info.total)
          } else if (info.status === 'ready') {
            postProgress(request.id, 'download', 100)
          }
        },
      })) as BackgroundRemover
      loadedModel = request.model
      stage = 'initializing'
      postProgress(request.id, stage, 0)
      postProgress(request.id, stage, 100)
    }

    stage = 'inference'
    postProgress(request.id, stage, 0)
    const source = new transformers.RawImage(
      new Uint8ClampedArray(request.source.data),
      request.source.width,
      request.source.height,
      4,
    )
    let output = await remover(source)
    postProgress(request.id, stage, 100)

    stage = 'mask-processing'
    postProgress(request.id, stage, 0)
    if (output.width !== request.source.width || output.height !== request.source.height) {
      output = await output.resize(request.source.width, request.source.height, { resample: 2 })
    }
    const mask = extractAlphaMask(output)
    postProgress(request.id, stage, 100)

    const response: BackgroundRemovalWorkerResponse = {
      type: 'complete',
      id: request.id,
      model: request.model,
      modelId: config.id,
      modelRevision: config.revision,
      mask: {
        width: request.source.width,
        height: request.source.height,
        data: mask.buffer,
      },
    }
    workerScope.postMessage(response, [mask.buffer])
  } catch (error) {
    const details = structureError(error, request.model, stage)
    workerScope.postMessage({ type: 'error', id: request.id, ...details }, [])
  }
}

async function disposeRemover(): Promise<void> {
  const current = remover
  remover = null
  loadedModel = null
  await current?.dispose?.()
}

function extractAlphaMask(image: RawImage): Uint8ClampedArray<ArrayBuffer> {
  const pixelCount = image.width * image.height
  const mask = new Uint8ClampedArray(pixelCount)
  if (image.channels === 1) {
    mask.set(image.data.subarray(0, pixelCount))
    return mask
  }
  if (image.channels === 2) {
    for (let index = 0; index < pixelCount; index += 1) mask[index] = image.data[index * 2 + 1]
    return mask
  }
  if (image.channels === 4) {
    for (let index = 0; index < pixelCount; index += 1) mask[index] = image.data[index * 4 + 3]
    return mask
  }
  throw createCodedError('invalid-result', '本地模型没有返回有效的透明遮罩。')
}

function postProgress(
  id: string,
  stage: BackgroundRemovalStage,
  progress: number,
  loaded?: number,
  total?: number,
  file?: string,
): void {
  const normalized = clampProgress(progress)
  const ranges: Record<BackgroundRemovalStage, [number, number]> = {
    download: [0, 65],
    initializing: [65, 75],
    inference: [75, 95],
    'mask-processing': [95, 100],
  }
  const [start, end] = ranges[stage]
  workerScope.postMessage(
    {
      type: 'progress',
      id,
      stage,
      progress: normalized,
      overallProgress: Math.round(start + ((end - start) * normalized) / 100),
      loaded,
      total,
      file,
    },
    [],
  )
}

function clampProgress(progress: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(progress) ? progress : 0))
}

async function hasWebGPU(): Promise<boolean> {
  const gpu = (
    navigator as WorkerNavigator & {
      gpu?: {
        requestAdapter: () => Promise<{
          features?: { has: (feature: string) => boolean }
        } | null>
      }
    }
  ).gpu
  if (!gpu) return false
  try {
    const adapter = await gpu.requestAdapter()
    return adapter?.features?.has('shader-f16') === true
  } catch {
    return false
  }
}

type CodedError = Error & { code?: BackgroundRemovalErrorCode }

function createCodedError(code: BackgroundRemovalErrorCode, message: string): CodedError {
  const error = new Error(message) as CodedError
  error.code = code
  return error
}

function structureError(
  error: unknown,
  model: BackgroundModel,
  stage: BackgroundRemovalStage,
): {
  code: BackgroundRemovalErrorCode
  message: string
  stage: BackgroundRemovalStage
  model: BackgroundModel
  recoverable: true
} {
  const coded = error as CodedError
  let code = coded.code
  if (!code) {
    if (stage === 'inference') code = 'inference-failed'
    else if (stage === 'mask-processing') code = 'invalid-result'
    else code = 'model-load-failed'
  }
  const fallback =
    code === 'inference-failed'
      ? '本地模型推理失败，可继续使用手动遮罩。'
      : code === 'invalid-result'
        ? '本地模型返回的遮罩无效，可继续使用手动遮罩。'
        : '本地模型加载失败，可继续使用手动遮罩。'
  return {
    code,
    message: error instanceof Error && error.message ? error.message : fallback,
    stage,
    model,
    recoverable: true,
  }
}
