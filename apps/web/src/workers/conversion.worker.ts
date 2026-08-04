import {
  convertPixelsToPattern,
  type CleanupMode,
  type ColorMetric,
  type CropTransform,
  type DitheringMode,
  type PaletteEntry,
  type Pattern,
  type SamplingMode,
} from '@bead/pattern-core'

type ConvertRequest = {
  type: 'convert'
  id: string
  source: { width: number; height: number; data: ArrayBuffer }
  options: {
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
}

type ConvertResponse =
  | { type: 'progress'; id: string; progress: number }
  | { type: 'complete'; id: string; pattern: Omit<Pattern, 'cells'> & { cells: ArrayBuffer } }
  | { type: 'error'; id: string; message: string }

const workerScope = self as unknown as {
  addEventListener: (
    type: 'message',
    listener: (event: MessageEvent<ConvertRequest>) => void,
  ) => void
  postMessage: (message: ConvertResponse, transfer: Transferable[]) => void
}

workerScope.addEventListener('message', (event) => {
  if (event.data.type !== 'convert') return

  try {
    const pattern = convertPixelsToPattern(
      {
        width: event.data.source.width,
        height: event.data.source.height,
        data: new Uint8ClampedArray(event.data.source.data),
      },
      {
        id: event.data.id,
        width: event.data.options.width,
        height: event.data.options.height,
        palette: event.data.options.palette,
        paletteId: event.data.options.paletteVersion,
        sampling: event.data.options.sampling,
        colorMetric: event.data.options.colorMetric,
        dithering: event.data.options.dithering,
        ditherStrength: event.data.options.ditherStrength,
        cleanup: event.data.options.cleanup,
        cleanupSize: event.data.options.cleanupSize,
        mergeSimilarColors: event.data.options.mergeSimilarColors,
        mergeThreshold: event.data.options.mergeThreshold,
        fit: event.data.options.fit,
        crop: event.data.options.crop,
        maxColors: event.data.options.maxColors,
        onProgress: (progress) => {
          workerScope.postMessage({ type: 'progress', id: event.data.id, progress }, [])
        },
      },
    )
    const response: ConvertResponse = {
      type: 'complete',
      id: event.data.id,
      pattern: { ...pattern, cells: pattern.cells.slice().buffer },
    }
    workerScope.postMessage(response, [response.pattern.cells])
  } catch (error) {
    const response: ConvertResponse = {
      type: 'error',
      id: event.data.id,
      message: error instanceof Error ? error.message : 'Unable to convert image',
    }
    workerScope.postMessage(response, [])
  }
})
