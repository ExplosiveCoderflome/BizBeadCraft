import {
  composePreparedImage,
  processMask,
  resizeMask,
  type BackgroundMask,
  type BackgroundOutput,
} from './backgroundMask'
import type { PreparedImage } from './imageConversion'

export const MAX_BACKGROUND_EXPORT_PIXELS = 40_000_000
export const MAX_BACKGROUND_EXPORT_SIDE = 16_384

export type BackgroundExportDimensions = {
  width: number
  height: number
  downscaled: boolean
}

export type BackgroundExportOptions = {
  output: BackgroundOutput
  solidColor: string
  maskThreshold: number
  edgeExpansion: number
  edgeFeather: number
  defringe: number
  maxPixels?: number
  maxSide?: number
  confirmDownscale?: (dimensions: BackgroundExportDimensions) => boolean | Promise<boolean>
}

export type BackgroundExportResult = {
  blob: Blob
  width: number
  height: number
  downscaled: boolean
  fileName: string
}

export function backgroundExportFileName(sourceName: string): string {
  const base = sourceName.replace(/\.[^.]+$/, '') || 'image'
  return `${base}-no-bg.png`
}

export function constrainExportDimensions(
  width: number,
  height: number,
  maxPixels = MAX_BACKGROUND_EXPORT_PIXELS,
  maxSide = MAX_BACKGROUND_EXPORT_SIDE,
): BackgroundExportDimensions {
  if (width <= 0 || height <= 0 || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new RangeError('图片尺寸无效')
  }
  const scale = Math.min(
    1,
    Math.sqrt(maxPixels / (width * height)),
    maxSide / width,
    maxSide / height,
  )
  if (scale >= 1) {
    return { width: Math.round(width), height: Math.round(height), downscaled: false }
  }
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    downscaled: true,
  }
}

/**
 * Re-decodes the original file and applies the session mask to original RGB pixels.
 * The edited mask is processed before resizing so the exported silhouette matches the preview.
 */
export async function createBackgroundPng(
  file: File,
  mask: BackgroundMask,
  options: BackgroundExportOptions,
): Promise<BackgroundExportResult> {
  const decoded = await decodeOriginal(file)
  try {
    const dimensions = constrainExportDimensions(
      decoded.width,
      decoded.height,
      options.maxPixels,
      options.maxSide,
    )
    if (dimensions.downscaled && options.confirmDownscale) {
      const confirmed = await options.confirmDownscale(dimensions)
      if (!confirmed) throw new DOMException('已取消 PNG 导出', 'AbortError')
    }
    const canvas = document.createElement('canvas')
    canvas.width = dimensions.width
    canvas.height = dimensions.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('浏览器无法创建 PNG 导出画布')
    context.drawImage(decoded.source, 0, 0, dimensions.width, dimensions.height)
    const imageData = context.getImageData(0, 0, dimensions.width, dimensions.height)

    const processedMask = processMask(mask, {
      maskThreshold: options.maskThreshold,
      edgeExpansion: options.edgeExpansion,
      edgeFeather: options.edgeFeather,
    })
    const exportMask = resizeMask(processedMask, dimensions.width, dimensions.height)
    const image: PreparedImage = {
      width: dimensions.width,
      height: dimensions.height,
      data: imageData.data,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
    }
    const scale = Math.sqrt((dimensions.width * dimensions.height) / (mask.width * mask.height))
    const result = composePreparedImage(image, exportMask, {
      output: options.output,
      solidColor: options.solidColor,
      defringe: Math.min(8, Math.max(0, Math.round(options.defringe * scale))),
    })
    const canvasPixels = new Uint8ClampedArray(result.data.length)
    canvasPixels.set(result.data)
    context.putImageData(new ImageData(canvasPixels, dimensions.width, dimensions.height), 0, 0)
    const blob = await canvasToPng(canvas)
    return {
      blob,
      width: dimensions.width,
      height: dimensions.height,
      downscaled: dimensions.downscaled,
      fileName: backgroundExportFileName(file.name),
    }
  } finally {
    decoded.close()
  }
}

export function downloadBackgroundPng(result: BackgroundExportResult): void {
  const url = URL.createObjectURL(result.blob)
  const link = document.createElement('a')
  link.download = result.fileName
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

type DecodedOriginal = {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

async function decodeOriginal(file: File): Promise<DecodedOriginal> {
  try {
    const bitmap = await createImageBitmap(file)
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    }
  } catch {
    const url = URL.createObjectURL(file)
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image()
        element.onload = () => resolve(element)
        element.onerror = () => reject(new Error('无法重新解码原始图片'))
        element.src = url
      })
      return {
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        close: () => URL.revokeObjectURL(url),
      }
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }
}

function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('PNG 编码失败'))
    }, 'image/png')
  })
}
