import { create } from 'zustand'
import { basicPalette } from '@bead/palette'
import type { CropTransform, Pattern } from '@bead/pattern-core'
import {
  convertPreparedImage,
  prepareImageFile,
  type CleanupMode,
  type ColorMetric,
  type ConversionOptions,
  type DitheringMode,
  type PreparedImage,
  type SamplingMode,
} from '../lib/imageConversion'
import {
  DEFAULT_BACKGROUND_SETTINGS,
  applyMaskDiff,
  cloneMask,
  createForegroundMask,
  paintMaskStroke,
  pickBackground,
  processAndComposePreparedImage,
  resizeMask,
  type BackgroundMask,
  type BackgroundModel,
  type BackgroundOutput,
  type BackgroundSettings,
  type MaskDiff,
  type MaskPoint,
  type MaskTool,
} from '../lib/backgroundMask'
import {
  BACKGROUND_MODEL_CONFIGS,
  BackgroundRemovalWorkerController,
  detectWebGPUSupport,
  type BackgroundRemovalStage,
} from '../lib/backgroundRemovalWorker'
import { createBackgroundPng, downloadBackgroundPng } from '../lib/backgroundExport'
import { useWorkspaceStore } from './workbench'

const minimumDimension = 8
const maximumDimension = 256
const defaultCrop: CropTransform = { focusX: 0.5, focusY: 0.5, zoom: 1 }
const basicPaletteVersion = 'basic-v1'
const maximumMaskHistoryChanges = 1_500_000

type ConversionStatus = 'idle' | 'preparing' | 'previewing' | 'applying' | 'error'
export type BackgroundStatus =
  'idle' | 'downloading' | 'initializing' | 'inferencing' | 'processing' | 'manual' | 'error'

export type BackgroundView = 'original' | 'overlay' | 'result'

type ConversionState = {
  file: File | null
  sourceUrl: string | null
  originalPreparedImage: PreparedImage | null
  preparedImage: PreparedImage | null
  aiMask: BackgroundMask | null
  backgroundMask: BackgroundMask | null
  maskModel: BackgroundModel | 'manual' | null
  maskModelVersion: string
  maskUndo: MaskDiff[]
  maskRedo: MaskDiff[]
  backgroundModel: BackgroundModel
  backgroundOutput: BackgroundOutput
  solidColor: string
  maskThreshold: number
  edgeFeather: number
  edgeExpansion: number
  defringe: number
  pickerTolerance: number
  pickerConnectedOnly: boolean
  brushSize: number
  brushHardness: number
  maskTool: MaskTool
  backgroundView: BackgroundView
  backgroundEditing: boolean
  backgroundStatus: BackgroundStatus
  backgroundStage: string
  backgroundProgress: number
  backgroundError: string
  sourceRevision: number
  webGpuAvailable: boolean
  width: string
  height: string
  dimensionsLocked: boolean
  fit: 'cover' | 'contain'
  crop: CropTransform
  maxColors: number
  sampling: SamplingMode
  colorMetric: ColorMetric
  ditherMode: DitheringMode
  ditherStrength: number
  cleanupMode: CleanupMode
  cleanupSize: number
  mergeSimilarColors: boolean
  mergeThreshold: number
  /** @deprecated Use ditherMode instead. */
  dithering: boolean
  showCompositionGuides: boolean
  showPixelGrid: boolean
  previewPattern: Pattern | null
  previewSignature: string
  status: ConversionStatus
  progress: number
  error: string
  mobilePreview: 'source' | 'background' | 'pixels'
  mobileControlsOpen: boolean
  replacementOpen: boolean
  selectFile: (file: File) => void
  setBackgroundModel: (model: BackgroundModel) => void
  setBackgroundOutput: (output: BackgroundOutput) => void
  setSolidColor: (color: string) => void
  setMaskThreshold: (value: number) => void
  setEdgeFeather: (value: number) => void
  setEdgeExpansion: (value: number) => void
  setDefringe: (value: number) => void
  setPickerTolerance: (value: number) => void
  setPickerConnectedOnly: (value: boolean) => void
  setBrushSize: (value: number) => void
  setBrushHardness: (value: number) => void
  setMaskTool: (tool: MaskTool) => void
  setBackgroundView: (view: BackgroundView) => void
  setBackgroundEditing: (editing: boolean) => void
  setBackgroundStatus: (status: BackgroundStatus, progress?: number, stage?: string) => void
  setAiMask: (
    mask: BackgroundMask,
    provenance?: { model: BackgroundModel; modelId: string; modelRevision: string },
  ) => void
  applyMaskStroke: (points: readonly MaskPoint[], tool?: 'keep' | 'erase') => void
  applyBackgroundPicker: (point: MaskPoint) => void
  undoMask: () => void
  redoMask: () => void
  resetMaskToAi: () => void
  restoreOriginalBackground: () => void
  startBackgroundRemoval: () => Promise<void>
  cancelBackgroundRemoval: () => void
  downloadBackgroundPng: () => Promise<void>
  setWidth: (width: string) => void
  setHeight: (height: string) => void
  setPresetSize: (size: number) => void
  toggleDimensionsLocked: () => void
  setFit: (fit: 'cover' | 'contain') => void
  setCrop: (crop: CropTransform) => void
  resetCrop: () => void
  setMaxColors: (maxColors: number) => void
  setSampling: (sampling: SamplingMode) => void
  setColorMetric: (colorMetric: ColorMetric) => void
  setDitherMode: (ditherMode: DitheringMode) => void
  setDitherStrength: (ditherStrength: number) => void
  setCleanupMode: (cleanupMode: CleanupMode) => void
  setCleanupSize: (cleanupSize: number) => void
  setMergeSimilarColors: (mergeSimilarColors: boolean) => void
  setMergeThreshold: (mergeThreshold: number) => void
  /** @deprecated Use setDitherMode instead. */
  setDithering: (dithering: boolean) => void
  toggleCompositionGuides: () => void
  togglePixelGrid: () => void
  setMobilePreview: (mobilePreview: 'source' | 'background' | 'pixels') => void
  setMobileControlsOpen: (mobileControlsOpen: boolean) => void
  setReplacementOpen: (replacementOpen: boolean) => void
  applyAsPattern: () => Promise<void>
}

let prepareController: AbortController | null = null
let previewController: AbortController | null = null
let previewTimer: ReturnType<typeof setTimeout> | null = null
let backgroundResultTimer: ReturnType<typeof setTimeout> | null = null
let backgroundController: AbortController | null = null
let backgroundExportSequence = 0
const backgroundWorker = new BackgroundRemovalWorkerController()

const backgroundStageLabels: Record<BackgroundRemovalStage, string> = {
  download: '下载本地模型',
  initializing: '初始化模型',
  inference: '分析主体',
  'mask-processing': '处理遮罩',
}

function backgroundSettingsFromState(state: ConversionState): BackgroundSettings {
  return {
    model: state.backgroundModel,
    output: state.backgroundOutput,
    solidColor: state.solidColor,
    maskThreshold: state.maskThreshold,
    edgeFeather: state.edgeFeather,
    edgeExpansion: state.edgeExpansion,
    defringe: state.defringe,
    pickerTolerance: state.pickerTolerance,
    pickerConnectedOnly: state.pickerConnectedOnly,
    brushSize: state.brushSize,
    brushHardness: state.brushHardness,
  }
}

function effectiveImage(
  original: PreparedImage | null,
  mask: BackgroundMask | null,
  settings: BackgroundSettings,
): PreparedImage | null {
  if (!original) return null
  if (!mask) return original
  return processAndComposePreparedImage(original, mask, settings).image
}

function updateBackgroundResult(
  patch: Partial<ConversionState>,
  { incrementRevision = true }: { incrementRevision?: boolean } = {},
): void {
  if (backgroundResultTimer) {
    clearTimeout(backgroundResultTimer)
    backgroundResultTimer = null
  }
  const state = { ...useConversionStore.getState(), ...patch }
  useConversionStore.setState({
    ...patch,
    preparedImage: effectiveImage(
      state.originalPreparedImage,
      state.backgroundMask,
      backgroundSettingsFromState(state),
    ),
    sourceRevision: state.sourceRevision + (incrementRevision ? 1 : 0),
  })
  schedulePreview()
}

function scheduleBackgroundResult(patch: Partial<ConversionState>): void {
  if (backgroundResultTimer) clearTimeout(backgroundResultTimer)
  useConversionStore.setState(patch)
  backgroundResultTimer = setTimeout(() => {
    backgroundResultTimer = null
    updateBackgroundResult({})
  }, 140)
}

function flushBackgroundResult(): void {
  if (!backgroundResultTimer) return
  clearTimeout(backgroundResultTimer)
  backgroundResultTimer = null
  updateBackgroundResult({})
}

function commitMaskDiff(diff: MaskDiff): void {
  if (diff.changes.length === 0) return
  const state = useConversionStore.getState()
  if (!state.backgroundMask) return
  const mask = applyMaskDiff(state.backgroundMask, diff)
  updateBackgroundResult({
    backgroundMask: mask,
    maskUndo: limitMaskUndoHistory([...state.maskUndo, diff]),
    maskRedo: [],
    backgroundStatus: 'idle',
    backgroundError: '',
  })
}

function limitMaskUndoHistory(history: MaskDiff[]): MaskDiff[] {
  const recent = history.slice(-50)
  let total = 0
  let start = recent.length
  for (let index = recent.length - 1; index >= 0; index -= 1) {
    const next = total + recent[index].changes.length
    if (start < recent.length && next > maximumMaskHistoryChanges) break
    total = next
    start = index
  }
  return recent.slice(start)
}

function limitMaskRedoHistory(history: MaskDiff[]): MaskDiff[] {
  const recent = history.slice(0, 50)
  let total = 0
  let end = 0
  for (const diff of recent) {
    const next = total + diff.changes.length
    if (end > 0 && next > maximumMaskHistoryChanges) break
    total = next
    end += 1
  }
  return recent.slice(0, end)
}

function projectNameFromFile(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || '未命名项目'
}

function validDimension(value: string): boolean {
  const number = Number(value)
  return Number.isInteger(number) && number >= minimumDimension && number <= maximumDimension
}

function optionsFromState(state: ConversionState): ConversionOptions | null {
  if (!validDimension(state.width) || !validDimension(state.height)) return null
  return {
    width: Number(state.width),
    height: Number(state.height),
    palette: basicPalette,
    paletteVersion: basicPaletteVersion,
    sampling: state.sampling,
    colorMetric: state.colorMetric,
    dithering: state.ditherMode,
    ditherStrength: state.ditherStrength,
    cleanup: state.cleanupMode,
    cleanupSize: state.cleanupSize,
    mergeSimilarColors: state.mergeSimilarColors,
    mergeThreshold: state.mergeThreshold,
    fit: state.fit,
    maxColors: state.maxColors,
    crop: state.crop,
  }
}

export function signatureFor(options: ConversionOptions): string
export function signatureFor(
  options: ConversionOptions,
  background: {
    sourceRevision: number
    model: BackgroundModel | 'manual' | 'none'
    output: BackgroundOutput
    solidColor: string
    maskThreshold: number
    edgeFeather: number
    edgeExpansion: number
    defringe: number
    modelVersion: string
  },
): string
export function signatureFor(
  options: ConversionOptions,
  background?: {
    sourceRevision: number
    model: BackgroundModel | 'manual' | 'none'
    output: BackgroundOutput
    solidColor: string
    maskThreshold: number
    edgeFeather: number
    edgeExpansion: number
    defringe: number
    modelVersion: string
  },
): string {
  return JSON.stringify({
    width: options.width,
    height: options.height,
    paletteVersion: options.paletteVersion,
    sampling: options.sampling,
    colorMetric: options.colorMetric,
    dithering: options.dithering,
    ditherStrength: options.ditherStrength,
    cleanup: options.cleanup,
    cleanupSize: options.cleanupSize,
    mergeSimilarColors: options.mergeSimilarColors,
    mergeThreshold: options.mergeThreshold,
    fit: options.fit,
    maxColors: options.maxColors,
    crop: options.crop,
    background,
  })
}

function signatureFromState(options: ConversionOptions, state: ConversionState): string {
  return signatureFor(options, {
    sourceRevision: state.sourceRevision,
    model: state.maskModel ?? 'none',
    output: state.backgroundOutput,
    solidColor: state.solidColor,
    maskThreshold: state.maskThreshold,
    edgeFeather: state.edgeFeather,
    edgeExpansion: state.edgeExpansion,
    defringe: state.defringe,
    modelVersion: state.maskModelVersion || 'none',
  })
}

function markBackgroundAlgorithm(pattern: Pattern, state: ConversionState): Pattern {
  if (!state.backgroundMask) return pattern
  const maskModel = state.maskModel ?? 'manual'
  const modelRevision = (state.maskModelVersion || 'manual-v1').split('@').at(-1)!.slice(0, 8)
  const marker = [
    `bg-v1-${maskModel}@${modelRevision}`,
    state.backgroundOutput,
    state.backgroundOutput === 'solid' ? state.solidColor.replace('#', '').toLowerCase() : '',
    `t${state.maskThreshold}`,
    `x${state.edgeExpansion}`,
    `f${state.edgeFeather}`,
    `d${state.defringe}`,
  ]
    .filter(Boolean)
    .join('-')
  return pattern.algorithmVersion.includes(marker)
    ? pattern
    : { ...pattern, algorithmVersion: `${pattern.algorithmVersion}-${marker}` }
}

function schedulePreview(): void {
  if (previewTimer) clearTimeout(previewTimer)
  previewController?.abort()
  previewTimer = setTimeout(() => void generatePreview(), 180)
}

async function generatePreview(): Promise<void> {
  const state = useConversionStore.getState()
  const options = optionsFromState(state)
  if (!state.preparedImage || !options) return
  const controller = new AbortController()
  previewController = controller
  useConversionStore.setState({ status: 'previewing', error: '' })
  try {
    const converted = await convertPreparedImage(state.preparedImage, options, {
      signal: controller.signal,
    })
    if (controller.signal.aborted) return
    const pattern = markBackgroundAlgorithm(converted, state)
    useConversionStore.setState({
      previewPattern: pattern,
      previewSignature: signatureFromState(options, state),
      status: 'idle',
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    useConversionStore.setState({
      error: error instanceof Error ? error.message : '图纸预览失败，请重试',
      status: 'error',
    })
  }
}

async function prepareSelectedFile(file: File): Promise<void> {
  prepareController?.abort()
  previewController?.abort()
  const controller = new AbortController()
  prepareController = controller
  try {
    const preparedImage = await prepareImageFile(file, controller.signal)
    if (controller.signal.aborted || useConversionStore.getState().file !== file) return
    const width = 64
    const height = Math.max(
      minimumDimension,
      Math.min(
        maximumDimension,
        Math.round(width / (preparedImage.originalWidth / preparedImage.originalHeight)),
      ),
    )
    useConversionStore.setState({
      originalPreparedImage: preparedImage,
      preparedImage,
      width: String(width),
      height: String(height),
      dimensionsLocked: true,
      crop: defaultCrop,
      status: 'idle',
    })
    schedulePreview()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    useConversionStore.setState({
      error: error instanceof Error ? error.message : '无法读取图片',
      status: 'error',
    })
  }
}

function linkedHeight(width: number, preparedImage: PreparedImage): number {
  return Math.max(
    minimumDimension,
    Math.min(
      maximumDimension,
      Math.round(width / (preparedImage.originalWidth / preparedImage.originalHeight)),
    ),
  )
}

function linkedWidth(height: number, preparedImage: PreparedImage): number {
  return Math.max(
    minimumDimension,
    Math.min(
      maximumDimension,
      Math.round(height * (preparedImage.originalWidth / preparedImage.originalHeight)),
    ),
  )
}

export const useConversionStore = create<ConversionState>((set, get) => ({
  file: null,
  sourceUrl: null,
  originalPreparedImage: null,
  preparedImage: null,
  aiMask: null,
  backgroundMask: null,
  maskModel: null,
  maskModelVersion: '',
  maskUndo: [],
  maskRedo: [],
  backgroundModel: DEFAULT_BACKGROUND_SETTINGS.model,
  backgroundOutput: DEFAULT_BACKGROUND_SETTINGS.output,
  solidColor: DEFAULT_BACKGROUND_SETTINGS.solidColor,
  maskThreshold: DEFAULT_BACKGROUND_SETTINGS.maskThreshold,
  edgeFeather: DEFAULT_BACKGROUND_SETTINGS.edgeFeather,
  edgeExpansion: DEFAULT_BACKGROUND_SETTINGS.edgeExpansion,
  defringe: DEFAULT_BACKGROUND_SETTINGS.defringe,
  pickerTolerance: DEFAULT_BACKGROUND_SETTINGS.pickerTolerance,
  pickerConnectedOnly: DEFAULT_BACKGROUND_SETTINGS.pickerConnectedOnly,
  brushSize: DEFAULT_BACKGROUND_SETTINGS.brushSize,
  brushHardness: DEFAULT_BACKGROUND_SETTINGS.brushHardness,
  maskTool: 'erase',
  backgroundView: 'overlay',
  backgroundEditing: false,
  backgroundStatus: 'idle',
  backgroundStage: '',
  backgroundProgress: 0,
  backgroundError: '',
  sourceRevision: 0,
  webGpuAvailable: typeof navigator !== 'undefined' && 'gpu' in navigator,
  width: '64',
  height: '64',
  dimensionsLocked: true,
  fit: 'cover',
  crop: defaultCrop,
  maxColors: 18,
  sampling: 'area-average',
  colorMetric: 'oklab',
  ditherMode: 'none',
  ditherStrength: 35,
  cleanupMode: 'none',
  cleanupSize: 3,
  mergeSimilarColors: false,
  mergeThreshold: 0.03,
  dithering: false,
  showCompositionGuides: true,
  showPixelGrid: true,
  previewPattern: null,
  previewSignature: '',
  status: 'idle',
  progress: 0,
  error: '',
  mobilePreview: 'source',
  mobileControlsOpen: false,
  replacementOpen: false,
  selectFile: (file) => {
    if (backgroundResultTimer) {
      clearTimeout(backgroundResultTimer)
      backgroundResultTimer = null
    }
    backgroundExportSequence += 1
    backgroundController?.abort()
    backgroundController = null
    const previousUrl = get().sourceUrl
    if (previousUrl) URL.revokeObjectURL(previousUrl)
    set({
      file,
      sourceUrl: URL.createObjectURL(file),
      originalPreparedImage: null,
      preparedImage: null,
      aiMask: null,
      backgroundMask: null,
      maskModel: null,
      maskModelVersion: '',
      maskUndo: [],
      maskRedo: [],
      backgroundEditing: false,
      mobilePreview: 'source',
      backgroundStatus: 'idle',
      backgroundProgress: 0,
      backgroundStage: '',
      backgroundError: '',
      sourceRevision: get().sourceRevision + 1,
      previewPattern: null,
      previewSignature: '',
      crop: defaultCrop,
      status: 'preparing',
      progress: 0,
      error: '',
    })
    void prepareSelectedFile(file)
  },
  setBackgroundModel: (backgroundModel) => {
    backgroundController?.abort()
    backgroundWorker.dispose()
    backgroundController = null
    set({
      backgroundModel,
      backgroundStatus: 'idle',
      backgroundProgress: 0,
      backgroundStage: '',
    })
  },
  setBackgroundOutput: (backgroundOutput) => updateBackgroundResult({ backgroundOutput }),
  setSolidColor: (solidColor) => updateBackgroundResult({ solidColor }),
  setMaskThreshold: (maskThreshold) => scheduleBackgroundResult({ maskThreshold }),
  setEdgeFeather: (edgeFeather) => scheduleBackgroundResult({ edgeFeather }),
  setEdgeExpansion: (edgeExpansion) => scheduleBackgroundResult({ edgeExpansion }),
  setDefringe: (defringe) => scheduleBackgroundResult({ defringe }),
  setPickerTolerance: (pickerTolerance) => set({ pickerTolerance }),
  setPickerConnectedOnly: (pickerConnectedOnly) => set({ pickerConnectedOnly }),
  setBrushSize: (brushSize) => set({ brushSize }),
  setBrushHardness: (brushHardness) => set({ brushHardness }),
  setMaskTool: (maskTool) => set({ maskTool }),
  setBackgroundView: (backgroundView) => set({ backgroundView }),
  setBackgroundEditing: (backgroundEditing) =>
    set({ backgroundEditing, mobilePreview: backgroundEditing ? 'background' : 'source' }),
  setBackgroundStatus: (backgroundStatus, backgroundProgress, backgroundStage) =>
    set({
      backgroundStatus,
      ...(backgroundProgress === undefined ? {} : { backgroundProgress }),
      ...(backgroundStage === undefined ? {} : { backgroundStage }),
    }),
  setAiMask: (incomingMask, provenance) => {
    const state = get()
    const original = state.originalPreparedImage
    if (!original) return
    const mask = resizeMask(incomingMask, original.width, original.height, state.sourceRevision + 1)
    updateBackgroundResult({
      aiMask: cloneMask(mask),
      backgroundMask: mask,
      maskModel: provenance?.model ?? state.backgroundModel,
      maskModelVersion: provenance
        ? `${provenance.modelId}@${provenance.modelRevision}`
        : `${BACKGROUND_MODEL_CONFIGS[state.backgroundModel].id}@${BACKGROUND_MODEL_CONFIGS[state.backgroundModel].revision}`,
      maskUndo: [],
      maskRedo: [],
      backgroundEditing: true,
      mobilePreview: 'background',
      backgroundStatus: 'idle',
      backgroundProgress: 100,
      backgroundStage: '遮罩已生成',
      backgroundError: '',
    })
  },
  applyMaskStroke: (points, requestedTool) => {
    const state = get()
    if (!state.backgroundMask) return
    const tool = requestedTool ?? state.maskTool
    if (tool !== 'keep' && tool !== 'erase') return
    commitMaskDiff(
      paintMaskStroke(state.backgroundMask, points, tool, state.brushSize, state.brushHardness),
    )
  },
  applyBackgroundPicker: (point) => {
    const state = get()
    if (!state.backgroundMask || !state.originalPreparedImage) return
    commitMaskDiff(
      pickBackground(
        state.originalPreparedImage,
        state.backgroundMask,
        point.x,
        point.y,
        state.pickerTolerance,
        state.pickerConnectedOnly,
      ),
    )
  },
  undoMask: () => {
    const state = get()
    const diff = state.maskUndo.at(-1)
    if (!diff || !state.backgroundMask) return
    updateBackgroundResult({
      backgroundMask: applyMaskDiff(state.backgroundMask, diff, 'undo'),
      maskUndo: state.maskUndo.slice(0, -1),
      maskRedo: limitMaskRedoHistory([diff, ...state.maskRedo]),
    })
  },
  redoMask: () => {
    const state = get()
    const [diff, ...maskRedo] = state.maskRedo
    if (!diff || !state.backgroundMask) return
    updateBackgroundResult({
      backgroundMask: applyMaskDiff(state.backgroundMask, diff, 'apply'),
      maskUndo: limitMaskUndoHistory([...state.maskUndo, diff]),
      maskRedo,
    })
  },
  resetMaskToAi: () => {
    const state = get()
    if (!state.aiMask) return
    updateBackgroundResult({
      backgroundMask: cloneMask(state.aiMask),
      maskUndo: [],
      maskRedo: [],
    })
  },
  restoreOriginalBackground: () => {
    if (backgroundResultTimer) {
      clearTimeout(backgroundResultTimer)
      backgroundResultTimer = null
    }
    backgroundController?.abort()
    const state = get()
    if (!state.originalPreparedImage) return
    set({
      preparedImage: state.originalPreparedImage,
      aiMask: null,
      backgroundMask: null,
      maskModel: null,
      maskModelVersion: '',
      maskUndo: [],
      maskRedo: [],
      backgroundEditing: false,
      backgroundStatus: 'idle',
      backgroundProgress: 0,
      backgroundStage: '',
      backgroundError: '',
      sourceRevision: state.sourceRevision + 1,
    })
    schedulePreview()
  },
  startBackgroundRemoval: async () => {
    const state = get()
    if (!state.originalPreparedImage) return
    backgroundController?.abort()
    const controller = new AbortController()
    backgroundController = controller
    set({
      backgroundStatus: 'downloading',
      backgroundProgress: 0,
      backgroundStage: '准备本地模型',
      backgroundError: '',
    })
    try {
      const result = await backgroundWorker.removeBackground(
        state.originalPreparedImage,
        state.backgroundModel,
        {
          signal: controller.signal,
          onProgress: ({ stage, overallProgress }) => {
            if (controller.signal.aborted) return
            const backgroundStatus: BackgroundStatus =
              stage === 'download'
                ? 'downloading'
                : stage === 'initializing'
                  ? 'initializing'
                  : stage === 'inference'
                    ? 'inferencing'
                    : 'processing'
            set({
              backgroundStatus,
              backgroundProgress: Math.round(overallProgress),
              backgroundStage: backgroundStageLabels[stage],
            })
          },
        },
      )
      if (controller.signal.aborted || get().file !== state.file) return
      get().setAiMask(
        {
          width: result.width,
          height: result.height,
          data: result.data,
          revision: get().sourceRevision + 1,
        },
        {
          model: result.model,
          modelId: result.modelId,
          modelRevision: result.modelRevision,
        },
      )
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      ) {
        if (backgroundController === controller) {
          set({ backgroundStatus: 'idle', backgroundProgress: 0, backgroundStage: '' })
        }
        return
      }
      const current = get()
      const fallbackMask =
        current.backgroundMask ??
        (current.originalPreparedImage
          ? createForegroundMask(
              current.originalPreparedImage.width,
              current.originalPreparedImage.height,
              current.sourceRevision + 1,
            )
          : null)
      if (fallbackMask && !current.backgroundMask) {
        updateBackgroundResult({
          backgroundMask: fallbackMask,
          maskModel: 'manual',
          maskModelVersion: 'manual-v1',
        })
      }
      set({
        backgroundEditing: true,
        mobilePreview: 'background',
        backgroundStatus: 'manual',
        backgroundProgress: 0,
        backgroundStage: '已切换到手动遮罩',
        backgroundError:
          error instanceof Error
            ? `${error.message} 可继续使用吸管或画笔手动移除背景。`
            : '本地模型运行失败，可继续使用吸管或画笔手动移除背景。',
      })
    } finally {
      if (backgroundController === controller) backgroundController = null
    }
  },
  cancelBackgroundRemoval: () => {
    backgroundController?.abort()
    backgroundWorker.cancel()
    backgroundController = null
    set({ backgroundStatus: 'idle', backgroundProgress: 0, backgroundStage: '' })
  },
  downloadBackgroundPng: async () => {
    const state = get()
    if (!state.file || !state.backgroundMask) return
    const requestSequence = ++backgroundExportSequence
    const sourceRevision = state.sourceRevision
    const maskRevision = state.backgroundMask.revision
    set({ backgroundStage: '正在生成 PNG', backgroundStatus: 'processing', backgroundError: '' })
    try {
      const result = await createBackgroundPng(state.file, state.backgroundMask, {
        output: state.backgroundOutput,
        solidColor: state.solidColor,
        maskThreshold: state.maskThreshold,
        edgeExpansion: state.edgeExpansion,
        edgeFeather: state.edgeFeather,
        defringe: state.defringe,
        confirmDownscale: ({ width, height }) =>
          typeof window === 'undefined' ||
          window.confirm(`原图超过安全导出尺寸，将缩小为 ${width} × ${height} 后下载。继续吗？`),
      })
      if (
        requestSequence !== backgroundExportSequence ||
        get().file !== state.file ||
        get().sourceRevision !== sourceRevision ||
        get().backgroundMask?.revision !== maskRevision
      ) {
        if (requestSequence === backgroundExportSequence) {
          set({ backgroundStatus: 'idle', backgroundStage: '' })
        }
        return
      }
      downloadBackgroundPng(result)
      set({ backgroundStatus: 'idle', backgroundStage: 'PNG 已下载' })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        if (requestSequence === backgroundExportSequence) {
          set({ backgroundStatus: 'idle', backgroundStage: '' })
        }
        return
      }
      if (requestSequence !== backgroundExportSequence) return
      set({
        backgroundStatus: 'error',
        backgroundError: error instanceof Error ? error.message : 'PNG 导出失败',
      })
    }
  },
  setWidth: (width) => {
    const state = get()
    const numericWidth = Number(width)
    set({
      width,
      ...(state.dimensionsLocked && state.preparedImage && numericWidth > 0
        ? { height: String(linkedHeight(numericWidth, state.preparedImage)) }
        : {}),
    })
    schedulePreview()
  },
  setHeight: (height) => {
    const state = get()
    const numericHeight = Number(height)
    set({
      height,
      ...(state.dimensionsLocked && state.preparedImage && numericHeight > 0
        ? { width: String(linkedWidth(numericHeight, state.preparedImage)) }
        : {}),
    })
    schedulePreview()
  },
  setPresetSize: (size) => {
    const state = get()
    set({
      width: String(size),
      height:
        state.dimensionsLocked && state.preparedImage
          ? String(linkedHeight(size, state.preparedImage))
          : String(size),
    })
    schedulePreview()
  },
  toggleDimensionsLocked: () => set((state) => ({ dimensionsLocked: !state.dimensionsLocked })),
  setFit: (fit) => {
    set({ fit })
    schedulePreview()
  },
  setCrop: (crop) => {
    set({ crop })
    schedulePreview()
  },
  resetCrop: () => {
    set({ crop: defaultCrop })
    schedulePreview()
  },
  setMaxColors: (maxColors) => {
    set({ maxColors })
    schedulePreview()
  },
  setSampling: (sampling) => {
    set({ sampling })
    schedulePreview()
  },
  setColorMetric: (colorMetric) => {
    set({ colorMetric })
    schedulePreview()
  },
  setDitherMode: (ditherMode) => {
    set({ ditherMode, dithering: ditherMode !== 'none' })
    schedulePreview()
  },
  setDitherStrength: (ditherStrength) => {
    set({ ditherStrength })
    schedulePreview()
  },
  setCleanupMode: (cleanupMode) => {
    set({ cleanupMode })
    schedulePreview()
  },
  setCleanupSize: (cleanupSize) => {
    set({ cleanupSize })
    schedulePreview()
  },
  setMergeSimilarColors: (mergeSimilarColors) => {
    set({ mergeSimilarColors })
    schedulePreview()
  },
  setMergeThreshold: (mergeThreshold) => {
    set({ mergeThreshold })
    schedulePreview()
  },
  setDithering: (dithering) => {
    set({ dithering, ditherMode: dithering ? 'floyd-steinberg' : 'none' })
    schedulePreview()
  },
  toggleCompositionGuides: () =>
    set((state) => ({ showCompositionGuides: !state.showCompositionGuides })),
  togglePixelGrid: () => set((state) => ({ showPixelGrid: !state.showPixelGrid })),
  setMobilePreview: (mobilePreview) => set({ mobilePreview }),
  setMobileControlsOpen: (mobileControlsOpen) => set({ mobileControlsOpen }),
  setReplacementOpen: (replacementOpen) => set({ replacementOpen }),
  applyAsPattern: async () => {
    flushBackgroundResult()
    const state = get()
    const options = optionsFromState(state)
    if (!state.file || !state.preparedImage || !options) return
    previewController?.abort()
    set({ status: 'applying', progress: 0, error: '', replacementOpen: false })
    try {
      const signature = signatureFromState(options, state)
      const pattern =
        state.previewPattern && state.previewSignature === signature
          ? state.previewPattern
          : markBackgroundAlgorithm(
              await convertPreparedImage(state.preparedImage, options, {
                onProgress: (progress) => set({ progress }),
              }),
              state,
            )
      useWorkspaceStore.getState().loadPattern(pattern, projectNameFromFile(state.file.name))
      set({ status: 'idle', progress: 100, mobileControlsOpen: false })
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : '应用图纸失败，请重试',
        status: 'error',
      })
    }
  },
}))

export function hasValidConversion(): boolean {
  const state = useConversionStore.getState()
  return Boolean(state.file && state.preparedImage && optionsFromState(state))
}

if (typeof navigator !== 'undefined') {
  void detectWebGPUSupport().then((webGpuAvailable) => {
    useConversionStore.setState({ webGpuAvailable })
  })
}
