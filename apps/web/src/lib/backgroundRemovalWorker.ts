import type { PreparedImage } from './imageConversion'

export type BackgroundModel = 'portrait-fast' | 'general-balanced' | 'general-detail'

export type BackgroundRemovalStage = 'download' | 'initializing' | 'inference' | 'mask-processing'

export type BackgroundRemovalProgress = {
  stage: BackgroundRemovalStage
  progress: number
  overallProgress: number
  loaded?: number
  total?: number
  file?: string
}

export type BackgroundModelConfig = {
  id: string
  revision: string
  device: 'wasm' | 'webgpu'
  dtype: 'q8' | 'fp16'
  estimatedBytes: number
  requiresWebGPU: boolean
}

export const BACKGROUND_MODEL_CONFIGS: Readonly<Record<BackgroundModel, BackgroundModelConfig>> = {
  'portrait-fast': {
    id: 'Xenova/modnet',
    revision: 'fa2fa546052fba4c08921230a26cc69a333fca12',
    device: 'wasm',
    dtype: 'q8',
    estimatedBytes: 6_630_000,
    requiresWebGPU: false,
  },
  'general-balanced': {
    id: 'onnx-community/ormbg-ONNX',
    revision: '034e2d884afbab897e10e78fc5bb566b29533fd6',
    device: 'wasm',
    dtype: 'q8',
    estimatedBytes: 44_300_000,
    requiresWebGPU: false,
  },
  'general-detail': {
    id: 'onnx-community/BiRefNet_lite-ONNX',
    revision: 'de15b22ba131738a16dff04aab8bdf8dc32e3ac1',
    device: 'webgpu',
    dtype: 'fp16',
    estimatedBytes: 115_000_000,
    requiresWebGPU: true,
  },
}

export type BackgroundRemovalErrorCode =
  | 'invalid-source'
  | 'webgpu-unavailable'
  | 'model-load-failed'
  | 'inference-failed'
  | 'invalid-result'
  | 'worker-unavailable'
  | 'unknown'

export type BackgroundRemovalErrorData = {
  code: BackgroundRemovalErrorCode
  message: string
  stage?: BackgroundRemovalStage
  model: BackgroundModel
  recoverable: boolean
}

export class BackgroundRemovalError extends Error {
  readonly code: BackgroundRemovalErrorCode
  readonly stage?: BackgroundRemovalStage
  readonly model: BackgroundModel
  readonly recoverable: boolean

  constructor(data: BackgroundRemovalErrorData) {
    super(data.message)
    this.name = 'BackgroundRemovalError'
    this.code = data.code
    this.stage = data.stage
    this.model = data.model
    this.recoverable = data.recoverable
  }
}

export type BackgroundRemovalResult = {
  width: number
  height: number
  data: Uint8ClampedArray
  model: BackgroundModel
  modelId: string
  modelRevision: string
}

export type BackgroundRemovalWorkerRequest = {
  type: 'remove-background'
  id: string
  model: BackgroundModel
  source: { width: number; height: number; data: ArrayBuffer }
}

export type BackgroundRemovalWorkerResponse =
  | ({ type: 'progress'; id: string } & BackgroundRemovalProgress)
  | {
      type: 'complete'
      id: string
      model: BackgroundModel
      modelId: string
      modelRevision: string
      mask: { width: number; height: number; data: ArrayBuffer }
    }
  | ({ type: 'error'; id: string } & BackgroundRemovalErrorData)

type WorkerMessageListener = (event: MessageEvent<BackgroundRemovalWorkerResponse>) => void
type WorkerErrorListener = (event: ErrorEvent) => void

export type BackgroundRemovalWorkerLike = {
  addEventListener(type: 'message', listener: WorkerMessageListener): void
  addEventListener(type: 'error', listener: WorkerErrorListener): void
  removeEventListener(type: 'message', listener: WorkerMessageListener): void
  removeEventListener(type: 'error', listener: WorkerErrorListener): void
  postMessage(message: BackgroundRemovalWorkerRequest, transfer: Transferable[]): void
  terminate(): void
}

export type BackgroundRemovalWorkerFactory = () => BackgroundRemovalWorkerLike

export type BackgroundRemovalControl = {
  signal?: AbortSignal
  onProgress?: (progress: BackgroundRemovalProgress) => void
}

type ActiveRequest = {
  id: string
  model: BackgroundModel
  resolve: (result: BackgroundRemovalResult) => void
  reject: (reason: unknown) => void
  onProgress?: (progress: BackgroundRemovalProgress) => void
  signal?: AbortSignal
  abortListener?: () => void
}

type GPUAdapterLike = { features?: { has: (feature: string) => boolean } }

type NavigatorWithGPU = Navigator & {
  gpu?: { requestAdapter: () => Promise<GPUAdapterLike | null> }
}

export async function detectWebGPUSupport(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false
  const gpu = (navigator as NavigatorWithGPU).gpu
  if (!gpu) return false
  try {
    const adapter = await gpu.requestAdapter()
    return adapter?.features?.has('shader-f16') === true
  } catch {
    return false
  }
}

export class BackgroundRemovalWorkerController {
  private worker: BackgroundRemovalWorkerLike | null = null
  private workerModel: BackgroundModel | null = null
  private activeRequest: ActiveRequest | null = null
  private requestSequence = 0

  constructor(
    private readonly workerFactory: BackgroundRemovalWorkerFactory = createBackgroundRemovalWorker,
    private readonly webGPUDetector: () => Promise<boolean> = detectWebGPUSupport,
  ) {}

  async removeBackground(
    source: Pick<PreparedImage, 'width' | 'height' | 'data'>,
    model: BackgroundModel,
    control: BackgroundRemovalControl = {},
  ): Promise<BackgroundRemovalResult> {
    validateSource(source, model)
    throwIfAborted(control.signal)
    const invocation = ++this.requestSequence
    if (this.activeRequest) this.cancelActiveRequest('新的背景移除任务已开始')

    if (BACKGROUND_MODEL_CONFIGS[model].requiresWebGPU) {
      const supported = await withAbort(this.webGPUDetector(), control.signal)
      if (invocation !== this.requestSequence) {
        throw createAbortError('背景移除任务已被更新')
      }
      if (!supported) {
        throw new BackgroundRemovalError({
          code: 'webgpu-unavailable',
          message: '当前设备不支持 WebGPU，请改用均衡档位。',
          model,
          recoverable: true,
        })
      }
    }
    throwIfAborted(control.signal)

    const worker = this.ensureWorker(model)
    const id = `background-${Date.now()}-${invocation}`
    const transferablePixels = source.data.slice()

    return new Promise<BackgroundRemovalResult>((resolve, reject) => {
      const request: ActiveRequest = {
        id,
        model,
        resolve,
        reject,
        onProgress: control.onProgress,
        signal: control.signal,
      }
      request.abortListener = () => this.cancel('背景移除已取消')
      control.signal?.addEventListener('abort', request.abortListener, { once: true })
      this.activeRequest = request
      worker.postMessage(
        {
          type: 'remove-background',
          id,
          model,
          source: {
            width: source.width,
            height: source.height,
            data: transferablePixels.buffer,
          },
        },
        [transferablePixels.buffer],
      )
    })
  }

  cancel(message = '背景移除已取消'): void {
    this.requestSequence += 1
    this.cancelActiveRequest(message)
  }

  private cancelActiveRequest(message: string): void {
    const active = this.activeRequest
    this.activeRequest = null
    this.terminateWorker()
    if (!active) return
    this.detachAbortListener(active)
    active.reject(createAbortError(message))
  }

  dispose(): void {
    this.cancel('背景移除服务已关闭')
    this.terminateWorker()
  }

  private ensureWorker(model: BackgroundModel): BackgroundRemovalWorkerLike {
    if (this.worker && this.workerModel === model) return this.worker
    this.terminateWorker()
    const worker = this.workerFactory()
    worker.addEventListener('message', this.handleMessage)
    worker.addEventListener('error', this.handleWorkerError)
    this.worker = worker
    this.workerModel = model
    return worker
  }

  private terminateWorker(): void {
    if (!this.worker) return
    this.worker.removeEventListener('message', this.handleMessage)
    this.worker.removeEventListener('error', this.handleWorkerError)
    this.worker.terminate()
    this.worker = null
    this.workerModel = null
  }

  private readonly handleMessage: WorkerMessageListener = (event) => {
    const active = this.activeRequest
    const response = event.data
    if (!active || response.id !== active.id) return

    if (response.type === 'progress') {
      active.onProgress?.({
        stage: response.stage,
        progress: response.progress,
        overallProgress: response.overallProgress,
        loaded: response.loaded,
        total: response.total,
        file: response.file,
      })
      return
    }

    this.activeRequest = null
    this.detachAbortListener(active)
    if (response.type === 'error') {
      active.reject(new BackgroundRemovalError(response))
      return
    }

    active.resolve({
      width: response.mask.width,
      height: response.mask.height,
      data: new Uint8ClampedArray(response.mask.data),
      model: response.model,
      modelId: response.modelId,
      modelRevision: response.modelRevision,
    })
  }

  private readonly handleWorkerError: WorkerErrorListener = () => {
    const active = this.activeRequest
    this.activeRequest = null
    this.terminateWorker()
    if (!active) return
    this.detachAbortListener(active)
    active.reject(
      new BackgroundRemovalError({
        code: 'worker-unavailable',
        message: '本地背景移除服务暂时不可用，可继续使用手动遮罩。',
        model: active.model,
        recoverable: true,
      }),
    )
  }

  private detachAbortListener(request: ActiveRequest): void {
    if (request.abortListener) {
      request.signal?.removeEventListener('abort', request.abortListener)
    }
  }
}

function createBackgroundRemovalWorker(): BackgroundRemovalWorkerLike {
  return new Worker(new URL('../workers/backgroundRemoval.worker.ts', import.meta.url), {
    type: 'module',
  }) as BackgroundRemovalWorkerLike
}

function validateSource(
  source: Pick<PreparedImage, 'width' | 'height' | 'data'>,
  model: BackgroundModel,
): void {
  if (
    !Number.isInteger(source.width) ||
    !Number.isInteger(source.height) ||
    source.width <= 0 ||
    source.height <= 0 ||
    source.data.length !== source.width * source.height * 4
  ) {
    throw new BackgroundRemovalError({
      code: 'invalid-source',
      message: '背景移除收到的图片像素无效。',
      model,
      recoverable: true,
    })
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError('背景移除已取消')
}

function createAbortError(message: string): DOMException {
  return new DOMException(message, 'AbortError')
}

function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  throwIfAborted(signal)
  return new Promise<T>((resolve, reject) => {
    const handleAbort = () => reject(createAbortError('背景移除已取消'))
    signal.addEventListener('abort', handleAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', handleAbort)
        reject(error)
      },
    )
  })
}
