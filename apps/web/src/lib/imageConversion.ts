import type {
  CleanupMode,
  ColorMetric,
  CropTransform,
  DitheringMode,
  PaletteEntry,
  Pattern,
  SamplingMode,
} from '@bead/pattern-core'

export type { CleanupMode, ColorMetric, DitheringMode, SamplingMode } from '@bead/pattern-core'

export type ConversionOptions = {
  width: number
  height: number
  palette: PaletteEntry[]
  paletteVersion: string
  sampling: SamplingMode
  colorMetric: ColorMetric
  dithering: DitheringMode | boolean
  ditherStrength: number
  cleanup: CleanupMode
  cleanupSize: number
  mergeSimilarColors: boolean
  mergeThreshold: number
  fit: 'cover' | 'contain'
  crop: CropTransform
  maxColors: number
}

export type PreparedImage = {
  width: number
  height: number
  data: Uint8ClampedArray
  originalWidth: number
  originalHeight: number
}

type ConversionControl = {
  signal?: AbortSignal
  onProgress?: (progress: number) => void
}

type WorkerResponse =
  | { type: 'progress'; id: string; progress: number }
  | { type: 'complete'; id: string; pattern: Omit<Pattern, 'cells'> & { cells: ArrayBuffer } }
  | { type: 'error'; id: string; message: string }

export async function convertImageFile(
  file: File,
  options: ConversionOptions,
  onProgress: (progress: number) => void = () => undefined,
): Promise<Pattern> {
  onProgress(5)
  const source = await prepareImageFile(file)
  onProgress(30)
  return convertPreparedImage(source, options, { onProgress })
}

export async function prepareImageFile(file: File, signal?: AbortSignal): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) throw new TypeError('请选择 PNG、JPG 或 WebP 图片')
  if (file.size > 10 * 1024 * 1024) throw new RangeError('图片不能超过 10 MB')
  throwIfAborted(signal)
  return fileToPixels(file, signal)
}

export function convertPreparedImage(
  source: PreparedImage,
  options: ConversionOptions,
  control: ConversionControl = {},
): Promise<Pattern> {
  const onProgress = control.onProgress ?? (() => undefined)
  throwIfAborted(control.signal)
  const id = `pattern-${Date.now()}`
  const transferablePixels = source.data.slice()

  return new Promise<Pattern>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/conversion.worker.ts', import.meta.url), {
      type: 'module',
    })
    const cleanup = () => {
      worker.terminate()
      control.signal?.removeEventListener('abort', handleAbort)
    }
    const handleAbort = () => {
      cleanup()
      reject(new DOMException('图片转换已取消', 'AbortError'))
    }
    control.signal?.addEventListener('abort', handleAbort, { once: true })
    worker.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      if (event.data.type === 'progress') {
        onProgress(35 + Math.round(event.data.progress * 60))
        return
      }
      cleanup()
      if (event.data.type === 'error') {
        reject(new Error(event.data.message))
        return
      }
      onProgress(100)
      resolve({ ...event.data.pattern, cells: new Uint16Array(event.data.pattern.cells) })
    })
    worker.addEventListener('error', () => {
      cleanup()
      reject(new Error('图纸转换服务暂时不可用'))
    })
    worker.postMessage(
      {
        type: 'convert',
        id,
        source: { width: source.width, height: source.height, data: transferablePixels.buffer },
        options,
      },
      [transferablePixels.buffer],
    )
  })
}

async function fileToPixels(file: File, signal?: AbortSignal): Promise<PreparedImage> {
  try {
    const bitmap = await createImageBitmap(file)
    throwIfAborted(signal)
    const maxPixels = 1_048_576
    const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const originalWidth = bitmap.width
    const originalHeight = bitmap.height
    const pixels = drawToPixels(bitmap, width, height)
    bitmap.close()
    return { ...pixels, originalWidth, originalHeight }
  } catch {
    throwIfAborted(signal)
    return fileToPixelsWithImageElement(file, signal)
  }
}

function drawToPixels(
  image: CanvasImageSource,
  width: number,
  height: number,
): { width: number; height: number; data: Uint8ClampedArray } {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) {
    throw new Error('无法读取图片像素')
  }
  context.drawImage(image, 0, 0, width, height)
  const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
  return { width: imageData.width, height: imageData.height, data: imageData.data }
}

async function fileToPixelsWithImageElement(
  file: File,
  signal?: AbortSignal,
): Promise<PreparedImage> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('无法读取图片像素'))
      element.src = objectUrl
    })
    throwIfAborted(signal)
    const maxPixels = 1_048_576
    const scale = Math.min(1, Math.sqrt(maxPixels / (image.naturalWidth * image.naturalHeight)))
    const pixels = drawToPixels(
      image,
      Math.max(1, Math.round(image.naturalWidth * scale)),
      Math.max(1, Math.round(image.naturalHeight * scale)),
    )
    return {
      ...pixels,
      originalWidth: image.naturalWidth,
      originalHeight: image.naturalHeight,
    }
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('图片转换已取消', 'AbortError')
}
