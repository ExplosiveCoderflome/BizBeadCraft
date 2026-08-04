export type Pattern = {
  id: string
  width: number
  height: number
  cells: Uint16Array
  paletteId: string
  boardWidth: number
  boardHeight: number
  algorithmVersion: string
  ironingLevel: number
  startPoint?: PatternStartPoint
}

export type PatternStartPoint = {
  index: number
  horizontalDirection: 'left' | 'right'
  verticalDirection: 'up' | 'down'
}

export type PatternCommand =
  | { type: 'set-cell'; index: number; colorId: number }
  | { type: 'fill-region'; indices: number[]; colorId: number }
  | { type: 'clear-region'; indices: number[] }
  | { type: 'set-start-point'; startPoint: PatternStartPoint }
  | { type: 'clear-start-point' }

export const EMPTY_CELL = 0

export type PaletteEntry = {
  id: number
  hex: string
  brandCode?: string
  displayName?: string
  version?: string
}

export type SamplingMode = 'nearest' | 'area-average'
export type ColorMetric = 'rgb' | 'oklab' | 'ciede2000'
export type DitheringMode =
  'none' | 'floyd-steinberg' | 'atkinson' | 'bayer-2x2' | 'bayer-4x4' | 'clustered-4x4'
export type CleanupMode = 'none' | 'isolated' | 'small-regions'

export type PixelSource = {
  width: number
  height: number
  data: Uint8ClampedArray
}

export type CropTransform = {
  focusX: number
  focusY: number
  zoom: number
}

export type PatternConversionOptions = {
  id: string
  width: number
  height: number
  palette: PaletteEntry[]
  paletteId?: string
  /** Boolean values are retained for compatibility (`true` means Floyd-Steinberg). */
  dithering?: DitheringMode | boolean
  /** Alias used by the conversion UI; `dithering` takes precedence when provided. */
  ditherMode?: DitheringMode
  ditherStrength?: number
  sampling?: SamplingMode
  colorMetric?: ColorMetric
  cleanup?: CleanupMode
  cleanupSize?: number
  mergeSimilarColors?: boolean
  mergeThreshold?: number
  fit?: 'cover' | 'contain'
  crop?: CropTransform
  maxColors?: number
  transparencyThreshold?: number
  onProgress?: (progress: number) => void
}

export function assertPatternIndex(pattern: Pattern, index: number): void {
  if (!Number.isInteger(index) || index < 0 || index >= pattern.cells.length) {
    throw new RangeError(`Pattern cell index ${index} is out of bounds`)
  }
}

export function countBeads(pattern: Pattern): number {
  let count = 0
  for (const colorId of pattern.cells) {
    if (colorId !== EMPTY_CELL) count += 1
  }
  return count
}

export function countColors(pattern: Pattern): Map<number, number> {
  const counts = new Map<number, number>()
  for (const colorId of pattern.cells) {
    if (colorId === EMPTY_CELL) continue
    counts.set(colorId, (counts.get(colorId) ?? 0) + 1)
  }
  return counts
}

export function applyPatternCommand(pattern: Pattern, command: PatternCommand): Pattern {
  if (command.type === 'set-start-point') {
    assertPatternIndex(pattern, command.startPoint.index)
    if (pattern.cells[command.startPoint.index] === EMPTY_CELL) {
      throw new RangeError('Pattern start point must reference a non-empty cell')
    }
    return { ...pattern, startPoint: { ...command.startPoint } }
  }
  if (command.type === 'clear-start-point') {
    return { ...pattern, startPoint: undefined }
  }
  const cells = new Uint16Array(pattern.cells)
  const setCell = (index: number, colorId: number) => {
    assertPatternIndex(pattern, index)
    if (!Number.isInteger(colorId) || colorId < EMPTY_CELL || colorId > 65535) {
      throw new RangeError(`Pattern color id ${colorId} is invalid`)
    }
    cells[index] = colorId
  }

  if (command.type === 'set-cell') {
    setCell(command.index, command.colorId)
  } else if (command.type === 'fill-region') {
    command.indices.forEach((index) => setCell(index, command.colorId))
  } else if (command.type === 'clear-region') {
    command.indices.forEach((index) => setCell(index, EMPTY_CELL))
  }

  const startPoint =
    pattern.startPoint && cells[pattern.startPoint.index] !== EMPTY_CELL
      ? pattern.startPoint
      : undefined
  return { ...pattern, cells, startPoint }
}

export function getRelativePatternCoordinate(
  pattern: Pattern,
  index: number,
): { column: number; row: number } | null {
  assertPatternIndex(pattern, index)
  if (!pattern.startPoint) return null
  const startX = pattern.startPoint.index % pattern.width
  const startY = Math.floor(pattern.startPoint.index / pattern.width)
  const x = index % pattern.width
  const y = Math.floor(index / pattern.width)
  return {
    column: (pattern.startPoint.horizontalDirection === 'right' ? x - startX : startX - x) + 1,
    row: (pattern.startPoint.verticalDirection === 'down' ? y - startY : startY - y) + 1,
  }
}

export function findContiguousRegion(pattern: Pattern, startIndex: number): number[] {
  assertPatternIndex(pattern, startIndex)
  const targetColor = pattern.cells[startIndex]
  const visited = new Set<number>([startIndex])
  const queue = [startIndex]

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor]
    const x = index % pattern.width
    const neighbors = [index - pattern.width, index + pattern.width]
    if (x > 0) neighbors.push(index - 1)
    if (x < pattern.width - 1) neighbors.push(index + 1)

    for (const neighbor of neighbors) {
      if (!visited.has(neighbor) && pattern.cells[neighbor] === targetColor) {
        visited.add(neighbor)
        queue.push(neighbor)
      }
    }
  }

  return queue
}

export function convertPixelsToPattern(
  source: PixelSource,
  options: PatternConversionOptions,
): Pattern {
  if (
    !Number.isInteger(source.width) ||
    !Number.isInteger(source.height) ||
    source.width < 1 ||
    source.height < 1
  ) {
    throw new RangeError('Pixel source dimensions must be positive integers')
  }
  if (source.data.length < source.width * source.height * 4) {
    throw new RangeError('Pixel source data is shorter than its dimensions require')
  }
  if (
    !Number.isInteger(options.width) ||
    !Number.isInteger(options.height) ||
    options.width < 1 ||
    options.height < 1
  ) {
    throw new RangeError('Pattern dimensions must be positive integers')
  }
  if (options.palette.length === 0) throw new RangeError('A palette is required for conversion')
  if (
    options.maxColors !== undefined &&
    (!Number.isInteger(options.maxColors) ||
      options.maxColors < 1 ||
      options.maxColors > options.palette.length)
  ) {
    throw new RangeError('Maximum colors must be within the available palette')
  }
  const sampling = options.sampling ?? 'nearest'
  const colorMetric = options.colorMetric ?? 'rgb'
  const ditherMode = resolveDitherMode(options)
  const defaultDitherStrength = options.dithering === true ? 100 : 35
  const ditherStrength = clamp(options.ditherStrength ?? defaultDitherStrength, 0, 100)
  const cleanup = options.cleanup ?? 'none'
  const cleanupSize = Math.max(1, Math.floor(options.cleanupSize ?? 4))
  const transparencyThreshold = options.transparencyThreshold ?? 16
  const palette = options.palette.map(preparePaletteColor)
  const sampled = new Float32Array(options.width * options.height * 4)
  const cells = new Uint16Array(options.width * options.height)
  const integral = sampling === 'area-average' ? buildPremultipliedIntegral(source) : undefined

  for (let y = 0; y < options.height; y += 1) {
    for (let x = 0; x < options.width; x += 1) {
      const targetIndex = (y * options.width + x) * 4
      const rect = mapTargetToSourceRect(
        source,
        options.width,
        options.height,
        x,
        y,
        options.fit ?? 'cover',
        options.crop,
      )
      if (!rect) continue
      const color =
        sampling === 'area-average' && integral
          ? sampleAreaAverage(source, integral, rect)
          : sampleNearest(source, rect)
      sampled[targetIndex] = color[0]
      sampled[targetIndex + 1] = color[1]
      sampled[targetIndex + 2] = color[2]
      sampled[targetIndex + 3] = color[3]
    }
  }
  options.onProgress?.(0.25)
  const metricSamples =
    colorMetric === 'rgb'
      ? undefined
      : buildColorSpaceSamples(sampled, transparencyThreshold, colorMetric)

  const activePalette = selectActivePalette(
    sampled,
    palette,
    options.maxColors ?? palette.length,
    transparencyThreshold,
    colorMetric,
    metricSamples,
  )
  const matchingPalette = options.mergeSimilarColors
    ? selectMergedPalette(
        sampled,
        activePalette,
        transparencyThreshold,
        colorMetric,
        clamp(options.mergeThreshold ?? 0.03, 0, 1),
        metricSamples,
      )
    : activePalette
  options.onProgress?.(0.5)

  for (let y = 0; y < options.height; y += 1) {
    for (let x = 0; x < options.width; x += 1) {
      const pixelIndex = y * options.width + x
      const sampleIndex = pixelIndex * 4
      if (sampled[sampleIndex + 3] < transparencyThreshold) continue

      let red = sampled[sampleIndex]
      let green = sampled[sampleIndex + 1]
      let blue = sampled[sampleIndex + 2]
      if (isOrderedDither(ditherMode) && ditherStrength > 0) {
        const offset = orderedDitherOffset(ditherMode, x, y) * ditherStrength * 0.48
        red = clamp(red + offset, 0, 255)
        green = clamp(green + offset, 0, 255)
        blue = clamp(blue + offset, 0, 255)
      }
      const cachedMetric =
        metricSamples && (ditherMode === 'none' || ditherStrength === 0)
          ? readColorSpaceSample(metricSamples, pixelIndex)
          : undefined
      const match = findClosestPaletteColor(
        red,
        green,
        blue,
        matchingPalette,
        colorMetric,
        cachedMetric,
      )
      cells[pixelIndex] = match.id

      if (isErrorDither(ditherMode) && ditherStrength > 0) {
        const currentLinear = rgbToLinear(red, green, blue)
        const error = [
          currentLinear[0] - match.linear[0],
          currentLinear[1] - match.linear[1],
          currentLinear[2] - match.linear[2],
        ]
        const strength = ditherStrength / 100
        const diffuse = (dx: number, dy: number, factor: number) =>
          diffuseLinearError(
            sampled,
            options.width,
            options.height,
            x + dx,
            y + dy,
            error[0],
            error[1],
            error[2],
            factor * strength,
          )
        if (ditherMode === 'floyd-steinberg') {
          diffuse(1, 0, 7 / 16)
          diffuse(-1, 1, 3 / 16)
          diffuse(0, 1, 5 / 16)
          diffuse(1, 1, 1 / 16)
        } else {
          diffuse(1, 0, 1 / 8)
          diffuse(2, 0, 1 / 8)
          diffuse(-1, 1, 1 / 8)
          diffuse(0, 1, 1 / 8)
          diffuse(1, 1, 1 / 8)
          diffuse(0, 2, 1 / 8)
        }
      }
    }
    if (y % Math.max(1, Math.ceil(options.height / 20)) === 0) {
      options.onProgress?.(0.5 + ((y + 1) / options.height) * 0.5)
    }
  }

  if (cleanup !== 'none') {
    cleanupPatternCells(cells, options.width, options.height, cleanup, cleanupSize)
  }
  options.onProgress?.(1)

  const isLegacyOptions =
    options.sampling === undefined &&
    options.colorMetric === undefined &&
    (options.dithering === undefined || typeof options.dithering === 'boolean') &&
    options.ditherMode === undefined &&
    options.ditherStrength === undefined &&
    options.cleanup === undefined &&
    options.cleanupSize === undefined &&
    options.mergeSimilarColors === undefined &&
    options.mergeThreshold === undefined
  const algorithmVersion = isLegacyOptions
    ? `m1-nearest-rgb${ditherMode === 'floyd-steinberg' ? '-fs' : ''}-${options.fit ?? 'cover'}-${activePalette.length}c`
    : `m2-${sampling}-${colorMetric}-${ditherMode}-${Math.round(ditherStrength)}-${options.fit ?? 'cover'}-${cleanup}-${options.mergeSimilarColors ? 'merge' : 'nomerge'}-${matchingPalette.length}c`

  return {
    id: options.id,
    width: options.width,
    height: options.height,
    cells,
    paletteId: options.paletteId ?? 'custom',
    boardWidth: 29,
    boardHeight: 29,
    algorithmVersion,
    ironingLevel: 0,
  }
}

type SourceRect = { x: number; y: number; width: number; height: number }

type PreparedPaletteColor = {
  id: number
  rgb: [number, number, number]
  linear: [number, number, number]
  oklab: [number, number, number]
  lab: [number, number, number]
}

type PremultipliedIntegral = {
  width: number
  height: number
  red: Float64Array
  green: Float64Array
  blue: Float64Array
  alpha: Float64Array
}

function resolveDitherMode(options: PatternConversionOptions): DitheringMode {
  if (options.dithering !== undefined) {
    if (typeof options.dithering === 'boolean')
      return options.dithering ? 'floyd-steinberg' : 'none'
    return options.dithering
  }
  return options.ditherMode ?? 'none'
}

function preparePaletteColor(color: PaletteEntry): PreparedPaletteColor {
  const rgb = hexToRgb(color.hex)
  const linear = rgbToLinear(rgb[0], rgb[1], rgb[2])
  return { id: color.id, rgb, linear, oklab: linearToOklab(linear), lab: linearToLab(linear) }
}

function mapTargetToSourceRect(
  source: PixelSource,
  targetWidth: number,
  targetHeight: number,
  x: number,
  y: number,
  fit: 'cover' | 'contain',
  crop: CropTransform | undefined,
): SourceRect | null {
  const targetX0 = x / targetWidth
  const targetY0 = y / targetHeight
  const targetX1 = (x + 1) / targetWidth
  const targetY1 = (y + 1) / targetHeight
  if (fit === 'cover') {
    const cropRect = getCoverCropRect(source.width, source.height, targetWidth, targetHeight, crop)
    return {
      x: (cropRect.x + targetX0 * cropRect.width) * source.width,
      y: (cropRect.y + targetY0 * cropRect.height) * source.height,
      width: (cropRect.width * source.width) / targetWidth,
      height: (cropRect.height * source.height) / targetHeight,
    }
  }

  const sourceAspect = source.width / source.height
  const targetAspect = targetWidth / targetHeight
  if (sourceAspect > targetAspect) {
    const contentHeight = targetAspect / sourceAspect
    const contentY = (1 - contentHeight) / 2
    const y0 = Math.max(targetY0, contentY)
    const y1 = Math.min(targetY1, contentY + contentHeight)
    if (y0 >= y1) return null
    return {
      x: targetX0 * source.width,
      y: ((y0 - contentY) / contentHeight) * source.height,
      width: (targetX1 - targetX0) * source.width,
      height: ((y1 - y0) / contentHeight) * source.height,
    }
  }
  const contentWidth = sourceAspect / targetAspect
  const contentX = (1 - contentWidth) / 2
  const x0 = Math.max(targetX0, contentX)
  const x1 = Math.min(targetX1, contentX + contentWidth)
  if (x0 >= x1) return null
  return {
    x: ((x0 - contentX) / contentWidth) * source.width,
    y: targetY0 * source.height,
    width: ((x1 - x0) / contentWidth) * source.width,
    height: (targetY1 - targetY0) * source.height,
  }
}

function sampleNearest(source: PixelSource, rect: SourceRect): [number, number, number, number] {
  const x = Math.min(source.width - 1, Math.max(0, Math.floor(rect.x + rect.width / 2)))
  const y = Math.min(source.height - 1, Math.max(0, Math.floor(rect.y + rect.height / 2)))
  const index = (y * source.width + x) * 4
  return [
    source.data[index],
    source.data[index + 1],
    source.data[index + 2],
    source.data[index + 3],
  ]
}

function buildPremultipliedIntegral(source: PixelSource): PremultipliedIntegral {
  const width = source.width + 1
  const height = source.height + 1
  const size = width * height
  const red = new Float64Array(size)
  const green = new Float64Array(size)
  const blue = new Float64Array(size)
  const alpha = new Float64Array(size)
  for (let y = 1; y <= source.height; y += 1) {
    let rowRed = 0
    let rowGreen = 0
    let rowBlue = 0
    let rowAlpha = 0
    for (let x = 1; x <= source.width; x += 1) {
      const sourceIndex = ((y - 1) * source.width + x - 1) * 4
      const a = source.data[sourceIndex + 3] / 255
      rowRed += source.data[sourceIndex] * a
      rowGreen += source.data[sourceIndex + 1] * a
      rowBlue += source.data[sourceIndex + 2] * a
      rowAlpha += a
      const index = y * width + x
      const above = (y - 1) * width + x
      red[index] = red[above] + rowRed
      green[index] = green[above] + rowGreen
      blue[index] = blue[above] + rowBlue
      alpha[index] = alpha[above] + rowAlpha
    }
  }
  return { width, height, red, green, blue, alpha }
}

function sampleAreaAverage(
  source: PixelSource,
  integral: PremultipliedIntegral,
  rect: SourceRect,
): [number, number, number, number] {
  if (rect.width < 1 || rect.height < 1) return sampleNearest(source, rect)
  const x0 = Math.max(0, Math.min(source.width - 1, Math.floor(rect.x)))
  const y0 = Math.max(0, Math.min(source.height - 1, Math.floor(rect.y)))
  const x1 = Math.max(x0 + 1, Math.min(source.width, Math.ceil(rect.x + rect.width)))
  const y1 = Math.max(y0 + 1, Math.min(source.height, Math.ceil(rect.y + rect.height)))
  const sum = (table: Float64Array): number => {
    const w = integral.width
    return table[y1 * w + x1] - table[y0 * w + x1] - table[y1 * w + x0] + table[y0 * w + x0]
  }
  const count = (x1 - x0) * (y1 - y0)
  const alpha = sum(integral.alpha) / count
  if (alpha <= 1e-9) return [0, 0, 0, 0]
  return [
    sum(integral.red) / sum(integral.alpha),
    sum(integral.green) / sum(integral.alpha),
    sum(integral.blue) / sum(integral.alpha),
    alpha * 255,
  ]
}

export function getCoverCropRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  crop: CropTransform = { focusX: 0.5, focusY: 0.5, zoom: 1 },
): { x: number; y: number; width: number; height: number } {
  const sourceAspect = sourceWidth / sourceHeight
  const targetAspect = targetWidth / targetHeight
  const baseWidth = sourceAspect > targetAspect ? targetAspect / sourceAspect : 1
  const baseHeight = sourceAspect > targetAspect ? 1 : sourceAspect / targetAspect
  const zoom = Math.max(1, Math.min(8, Number.isFinite(crop.zoom) ? crop.zoom : 1))
  const width = baseWidth / zoom
  const height = baseHeight / zoom
  const focusX = Math.max(0, Math.min(1, Number.isFinite(crop.focusX) ? crop.focusX : 0.5))
  const focusY = Math.max(0, Math.min(1, Number.isFinite(crop.focusY) ? crop.focusY : 0.5))
  return {
    x: Math.max(0, Math.min(1 - width, focusX - width / 2)),
    y: Math.max(0, Math.min(1 - height, focusY - height / 2)),
    width,
    height,
  }
}

function selectActivePalette(
  sampled: Float32Array,
  palette: PreparedPaletteColor[],
  maxColors: number,
  transparencyThreshold: number,
  colorMetric: ColorMetric,
  metricSamples?: Float32Array,
): PreparedPaletteColor[] {
  if (maxColors >= palette.length) return palette
  const usage = new Map<number, number>()
  for (let index = 0; index < sampled.length; index += 4) {
    if (sampled[index + 3] < transparencyThreshold) continue
    const match = findClosestPaletteColor(
      sampled[index],
      sampled[index + 1],
      sampled[index + 2],
      palette,
      colorMetric,
      metricSamples ? readColorSpaceSample(metricSamples, index / 4) : undefined,
    )
    usage.set(match.id, (usage.get(match.id) ?? 0) + 1)
  }
  return [...palette]
    .sort(
      (left, right) => (usage.get(right.id) ?? 0) - (usage.get(left.id) ?? 0) || left.id - right.id,
    )
    .slice(0, maxColors)
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = hex.replace('#', '')
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) throw new TypeError(`Invalid palette hex ${hex}`)
  return [
    Number.parseInt(normalized.slice(0, 2), 16),
    Number.parseInt(normalized.slice(2, 4), 16),
    Number.parseInt(normalized.slice(4, 6), 16),
  ]
}

function findClosestPaletteColor(
  red: number,
  green: number,
  blue: number,
  palette: PreparedPaletteColor[],
  colorMetric: ColorMetric,
  preparedSource?: [number, number, number],
): PreparedPaletteColor {
  const source =
    colorMetric === 'rgb'
      ? undefined
      : (preparedSource ?? rgbToColorSpace(red, green, blue, colorMetric))
  return palette.reduce((closest, candidate) => {
    const currentDistance = colorDistance(red, green, blue, closest, colorMetric, source)
    const candidateDistance = colorDistance(red, green, blue, candidate, colorMetric, source)
    return candidateDistance < currentDistance ? candidate : closest
  })
}

function buildColorSpaceSamples(
  sampled: Float32Array,
  transparencyThreshold: number,
  metric: Exclude<ColorMetric, 'rgb'>,
): Float32Array {
  const result = new Float32Array((sampled.length / 4) * 3)
  for (let pixelIndex = 0; pixelIndex < sampled.length / 4; pixelIndex += 1) {
    const sampleIndex = pixelIndex * 4
    if (sampled[sampleIndex + 3] < transparencyThreshold) continue
    const value = rgbToColorSpace(
      sampled[sampleIndex],
      sampled[sampleIndex + 1],
      sampled[sampleIndex + 2],
      metric,
    )
    const resultIndex = pixelIndex * 3
    result[resultIndex] = value[0]
    result[resultIndex + 1] = value[1]
    result[resultIndex + 2] = value[2]
  }
  return result
}

function readColorSpaceSample(samples: Float32Array, pixelIndex: number): [number, number, number] {
  const index = pixelIndex * 3
  return [samples[index], samples[index + 1], samples[index + 2]]
}

function colorDistance(
  red: number,
  green: number,
  blue: number,
  target: PreparedPaletteColor,
  colorMetric: ColorMetric,
  source?: [number, number, number],
): number {
  if (colorMetric === 'rgb') {
    return (red - target.rgb[0]) ** 2 + (green - target.rgb[1]) ** 2 + (blue - target.rgb[2]) ** 2
  }
  if (colorMetric === 'oklab') {
    const value = source ?? rgbToColorSpace(red, green, blue, colorMetric)
    return squaredDistance3(value, target.oklab)
  }
  const value = source ?? rgbToColorSpace(red, green, blue, colorMetric)
  return calculateCiede2000(value, target.lab)
}

function rgbToColorSpace(
  red: number,
  green: number,
  blue: number,
  colorMetric: ColorMetric,
): [number, number, number] {
  const linear = rgbToLinear(red, green, blue)
  return colorMetric === 'oklab' ? linearToOklab(linear) : linearToLab(linear)
}

function squaredDistance3(left: [number, number, number], right: [number, number, number]): number {
  return (left[0] - right[0]) ** 2 + (left[1] - right[1]) ** 2 + (left[2] - right[2]) ** 2
}

function rgbToLinear(red: number, green: number, blue: number): [number, number, number] {
  const convert = (value: number): number => {
    const normalized = clamp(value, 0, 255) / 255
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
  }
  return [convert(red), convert(green), convert(blue)]
}

function linearToSrgb(value: number): number {
  const normalized = clamp(value, 0, 1)
  return (
    (normalized <= 0.0031308 ? normalized * 12.92 : 1.055 * normalized ** (1 / 2.4) - 0.055) * 255
  )
}

function linearToOklab(linear: [number, number, number]): [number, number, number] {
  const l = 0.4122214708 * linear[0] + 0.5363325363 * linear[1] + 0.0514459929 * linear[2]
  const m = 0.2119034982 * linear[0] + 0.6806995451 * linear[1] + 0.1073969566 * linear[2]
  const s = 0.0883024619 * linear[0] + 0.2817188376 * linear[1] + 0.6299787005 * linear[2]
  const lRoot = Math.cbrt(Math.max(0, l))
  const mRoot = Math.cbrt(Math.max(0, m))
  const sRoot = Math.cbrt(Math.max(0, s))
  return [
    0.2104542553 * lRoot + 0.793617785 * mRoot - 0.0040720468 * sRoot,
    1.9779984951 * lRoot - 2.428592205 * mRoot + 0.4505937099 * sRoot,
    0.0259040371 * lRoot + 0.7827717662 * mRoot - 0.808675766 * sRoot,
  ]
}

function linearToLab(linear: [number, number, number]): [number, number, number] {
  const x = (0.4124564 * linear[0] + 0.3575761 * linear[1] + 0.1804375 * linear[2]) / 0.95047
  const y = 0.2126729 * linear[0] + 0.7151522 * linear[1] + 0.072175 * linear[2]
  const z = (0.0193339 * linear[0] + 0.119192 * linear[1] + 0.9503041 * linear[2]) / 1.08883
  const f = (value: number): number =>
    value > 0.008856451679 ? Math.cbrt(value) : 7.787037037 * value + 16 / 116
  const fx = f(x)
  const fy = f(y)
  const fz = f(z)
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export function calculateCiede2000(
  left: [number, number, number],
  right: [number, number, number],
): number {
  const [l1, a1, b1] = left
  const [l2, a2, b2] = right
  const c1 = Math.hypot(a1, b1)
  const c2 = Math.hypot(a2, b2)
  const cBar = (c1 + c2) / 2
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)))
  const a1p = (1 + g) * a1
  const a2p = (1 + g) * a2
  const c1p = Math.hypot(a1p, b1)
  const c2p = Math.hypot(a2p, b2)
  const h1p = hueAngle(a1p, b1)
  const h2p = hueAngle(a2p, b2)
  const dL = l2 - l1
  const dC = c2p - c1p
  const dh = hueDifference(h1p, h2p)
  const dH = 2 * Math.sqrt(c1p * c2p) * Math.sin((dh * Math.PI) / 360)
  const lBar = (l1 + l2) / 2
  const cBarP = (c1p + c2p) / 2
  const hBar = meanHue(h1p, h2p, c1p * c2p)
  const t =
    1 -
    0.17 * Math.cos(((hBar - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hBar * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hBar + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hBar - 63) * Math.PI) / 180)
  const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2))
  const rc = 2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7))
  const sl = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2)
  const sc = 1 + 0.045 * cBarP
  const sh = 1 + 0.015 * cBarP * t
  const rt = -Math.sin((2 * dTheta * Math.PI) / 180) * rc
  return Math.sqrt((dL / sl) ** 2 + (dC / sc) ** 2 + (dH / sh) ** 2 + rt * (dC / sc) * (dH / sh))
}

function hueAngle(a: number, b: number): number {
  if (a === 0 && b === 0) return 0
  const angle = (Math.atan2(b, a) * 180) / Math.PI
  return angle >= 0 ? angle : angle + 360
}

function hueDifference(left: number, right: number): number {
  const difference = right - left
  if (Math.abs(difference) <= 180) return difference
  return difference > 0 ? difference - 360 : difference + 360
}

function meanHue(left: number, right: number, chromaProduct: number): number {
  if (chromaProduct === 0) return left + right
  if (Math.abs(left - right) <= 180) return (left + right) / 2
  return left + right < 360 ? (left + right + 360) / 2 : (left + right - 360) / 2
}

function diffuseLinearError(
  sampled: Float32Array,
  width: number,
  height: number,
  x: number,
  y: number,
  red: number,
  green: number,
  blue: number,
  factor: number,
): void {
  if (x < 0 || x >= width || y < 0 || y >= height) return
  const index = (y * width + x) * 4
  const current = rgbToLinear(sampled[index], sampled[index + 1], sampled[index + 2])
  sampled[index] = linearToSrgb(current[0] + red * factor)
  sampled[index + 1] = linearToSrgb(current[1] + green * factor)
  sampled[index + 2] = linearToSrgb(current[2] + blue * factor)
}

function isErrorDither(mode: DitheringMode): boolean {
  return mode === 'floyd-steinberg' || mode === 'atkinson'
}

function isOrderedDither(mode: DitheringMode): boolean {
  return mode === 'bayer-2x2' || mode === 'bayer-4x4' || mode === 'clustered-4x4'
}

function orderedDitherOffset(mode: DitheringMode, x: number, y: number): number {
  if (mode === 'bayer-2x2') {
    const matrix = [0, 2, 3, 1]
    return (matrix[(y & 1) * 2 + (x & 1)] / 3 - 0.5) * 2
  }
  const matrix =
    mode === 'clustered-4x4'
      ? [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 14, 9, 10, 15]
      : [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
  return (matrix[(y & 3) * 4 + (x & 3)] / 15 - 0.5) * 2
}

function selectMergedPalette(
  sampled: Float32Array,
  palette: PreparedPaletteColor[],
  transparencyThreshold: number,
  metric: ColorMetric,
  threshold: number,
  metricSamples?: Float32Array,
): PreparedPaletteColor[] {
  const usage = new Map<number, number>()
  for (let index = 0; index < sampled.length; index += 4) {
    if (sampled[index + 3] < transparencyThreshold) continue
    const match = findClosestPaletteColor(
      sampled[index],
      sampled[index + 1],
      sampled[index + 2],
      palette,
      metric,
      metricSamples ? readColorSpaceSample(metricSamples, index / 4) : undefined,
    )
    usage.set(match.id, (usage.get(match.id) ?? 0) + 1)
  }
  const ordered = [...palette].sort(
    (left, right) => (usage.get(right.id) ?? 0) - (usage.get(left.id) ?? 0) || left.id - right.id,
  )
  const representatives: PreparedPaletteColor[] = []
  for (const candidate of ordered) {
    const representative = representatives.find(
      (item) => normalizedPaletteDistance(candidate, item, metric) <= threshold,
    )
    if (!representative) representatives.push(candidate)
  }
  return representatives
}

function normalizedPaletteDistance(
  left: PreparedPaletteColor,
  right: PreparedPaletteColor,
  metric: ColorMetric,
): number {
  if (metric === 'rgb')
    return Math.sqrt(squaredDistance3(left.rgb, right.rgb)) / (Math.sqrt(3) * 255)
  if (metric === 'oklab') return Math.sqrt(squaredDistance3(left.oklab, right.oklab))
  return calculateCiede2000(left.lab, right.lab) / 100
}

function cleanupPatternCells(
  cells: Uint16Array,
  width: number,
  height: number,
  mode: CleanupMode,
  maxSize: number,
): void {
  const sourceCells = cells.slice()
  const visited = new Uint8Array(cells.length)
  const limit = mode === 'isolated' ? 1 : maxSize
  for (let start = 0; start < cells.length; start += 1) {
    if (visited[start] || sourceCells[start] === EMPTY_CELL) continue
    const color = sourceCells[start]
    const region: number[] = [start]
    visited[start] = 1
    for (let cursor = 0; cursor < region.length; cursor += 1) {
      const index = region[cursor]
      const x = index % width
      const y = Math.floor(index / width)
      for (const neighbor of neighborIndices(index, x, y, width, height)) {
        if (!visited[neighbor] && sourceCells[neighbor] === color) {
          visited[neighbor] = 1
          region.push(neighbor)
        }
      }
    }
    if (region.length > limit) continue
    const boundary = new Map<number, number>()
    for (const index of region) {
      const x = index % width
      const y = Math.floor(index / width)
      for (const neighbor of neighborIndices(index, x, y, width, height)) {
        const neighborColor = sourceCells[neighbor]
        if (neighborColor !== EMPTY_CELL && neighborColor !== color) {
          boundary.set(neighborColor, (boundary.get(neighborColor) ?? 0) + 1)
        }
      }
    }
    const best = [...boundary.entries()].sort(
      (left, right) => right[1] - left[1] || left[0] - right[0],
    )[0]
    const boundaryCount = [...boundary.values()].reduce((sum, value) => sum + value, 0)
    if (best && (best[1] >= 2 || best[1] > boundaryCount / 2)) {
      for (const index of region) cells[index] = best[0]
    }
  }
}

function neighborIndices(
  index: number,
  x: number,
  y: number,
  width: number,
  height: number,
): number[] {
  const neighbors: number[] = []
  if (x > 0) neighbors.push(index - 1)
  if (x < width - 1) neighbors.push(index + 1)
  if (y > 0) neighbors.push(index - width)
  if (y < height - 1) neighbors.push(index + width)
  return neighbors
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum))
}

export function createMockPattern(): Pattern {
  const width = 24
  const height = 18
  const cells = new Uint16Array(width * height)
  const colors = [1, 2, 3, 4, 5, 6]

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
      const ring = Math.abs(x - width / 2) + Math.abs(y - height / 2) < 8
      const color = edge
        ? colors[(x + y) % colors.length]
        : ring
          ? colors[(x + y + 2) % colors.length]
          : EMPTY_CELL
      cells[y * width + x] = color
    }
  }

  return {
    id: 'mock-sunrise',
    width,
    height,
    cells,
    paletteId: 'basic-v1',
    boardWidth: 29,
    boardHeight: 29,
    algorithmVersion: 'm0-mock',
    ironingLevel: 0,
  }
}

export function serializePattern(pattern: Pattern): string {
  return JSON.stringify({ ...pattern, cells: Array.from(pattern.cells) })
}

export function deserializePattern(serialized: string): Pattern {
  const value = JSON.parse(serialized) as Omit<Pattern, 'cells'> & { cells: number[] }
  if (!Array.isArray(value.cells)) throw new TypeError('Pattern cells must be an array')
  return { ...value, cells: Uint16Array.from(value.cells) }
}
