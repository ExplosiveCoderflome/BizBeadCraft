import type { PreparedImage } from './imageConversion'

export type BackgroundModel = 'portrait-fast' | 'general-balanced' | 'general-detail'

export type BackgroundOutput = 'transparent' | 'solid'

export type MaskTool = 'keep' | 'erase' | 'background-picker' | 'pan'

export type BackgroundMask = {
  width: number
  height: number
  data: Uint8ClampedArray
  revision: number
}

export type BackgroundSettings = {
  model: BackgroundModel
  output: BackgroundOutput
  solidColor: string
  maskThreshold: number
  edgeFeather: number
  edgeExpansion: number
  defringe: number
  pickerTolerance: number
  pickerConnectedOnly: boolean
  brushSize: number
  brushHardness: number
}

export type MaskPixelChange = {
  index: number
  before: number
  after: number
}

export type MaskDiff = {
  changes: MaskPixelChange[]
  revisionBefore: number
  revisionAfter: number
}

export type MaskPoint = { x: number; y: number }

export const DEFAULT_BACKGROUND_SETTINGS: Readonly<BackgroundSettings> = {
  model: 'general-balanced',
  output: 'transparent',
  solidColor: '#ffffff',
  maskThreshold: 50,
  edgeFeather: 1,
  edgeExpansion: 0,
  defringe: 1,
  pickerTolerance: 18,
  pickerConnectedOnly: true,
  brushSize: 40,
  brushHardness: 0.8,
}

export function createForegroundMask(width: number, height: number, revision = 0): BackgroundMask {
  assertDimensions(width, height)
  const data = new Uint8ClampedArray(width * height)
  data.fill(255)
  return { width, height, data, revision }
}

export const createFullForegroundMask = createForegroundMask

export function cloneMask(mask: BackgroundMask): BackgroundMask {
  assertMask(mask)
  return { ...mask, data: mask.data.slice() }
}

/** Bilinearly resizes a mask. The source revision is retained unless explicitly overridden. */
export function resizeMask(
  mask: BackgroundMask,
  width: number,
  height: number,
  revision = mask.revision,
): BackgroundMask {
  assertMask(mask)
  assertDimensions(width, height)
  if (width === mask.width && height === mask.height) {
    return { width, height, data: mask.data.slice(), revision }
  }
  const data = new Uint8ClampedArray(width * height)
  const scaleX = mask.width / width
  const scaleY = mask.height / height
  for (let y = 0; y < height; y += 1) {
    const sourceY = clamp((y + 0.5) * scaleY - 0.5, 0, mask.height - 1)
    const y0 = Math.floor(sourceY)
    const y1 = Math.min(y0 + 1, mask.height - 1)
    const fy = sourceY - y0
    for (let x = 0; x < width; x += 1) {
      const sourceX = clamp((x + 0.5) * scaleX - 0.5, 0, mask.width - 1)
      const x0 = Math.floor(sourceX)
      const x1 = Math.min(x0 + 1, mask.width - 1)
      const fx = sourceX - x0
      const top = lerp(mask.data[y0 * mask.width + x0], mask.data[y0 * mask.width + x1], fx)
      const bottom = lerp(mask.data[y1 * mask.width + x0], mask.data[y1 * mask.width + x1], fx)
      data[y * width + x] = Math.round(lerp(top, bottom, fy))
    }
  }
  return { width, height, data, revision }
}

export function createMaskDiff(mask: BackgroundMask, changes: MaskPixelChange[]): MaskDiff {
  assertMask(mask)
  const normalized = changes.filter(
    ({ index, before, after }) =>
      index >= 0 && index < mask.data.length && clampByte(before) !== clampByte(after),
  )
  return {
    changes: normalized,
    revisionBefore: mask.revision,
    revisionAfter: normalized.length > 0 ? mask.revision + 1 : mask.revision,
  }
}

/** Applies or reverses an edit without mutating the source mask. */
export function applyMaskDiff(
  mask: BackgroundMask,
  diff: MaskDiff,
  direction: 'apply' | 'undo' = 'apply',
): BackgroundMask {
  assertMask(mask)
  if (diff.changes.length === 0) return cloneMask(mask)
  const data = mask.data.slice()
  for (const change of diff.changes) {
    if (change.index < 0 || change.index >= data.length) continue
    data[change.index] = direction === 'apply' ? change.after : change.before
  }
  return {
    ...mask,
    data,
    revision: direction === 'apply' ? diff.revisionAfter : diff.revisionBefore,
  }
}

export function undoMaskDiff(mask: BackgroundMask, diff: MaskDiff): BackgroundMask {
  return applyMaskDiff(mask, diff, 'undo')
}

/** Creates one sparse diff for an entire brush stroke. */
export function paintMaskStroke(
  mask: BackgroundMask,
  points: readonly MaskPoint[],
  tool: Extract<MaskTool, 'keep' | 'erase'>,
  brushSize: number,
  brushHardness: number,
): MaskDiff {
  assertMask(mask)
  if (points.length === 0 || brushSize <= 0) return createMaskDiff(mask, [])
  const radius = Math.max(0.5, brushSize / 2)
  const hardness = normalizeRatio(brushHardness)
  const working = mask.data.slice()
  const beforeByIndex = new Map<number, number>()
  const sampledPoints = interpolateStroke(points, Math.max(0.5, radius * 0.35))
  for (const point of sampledPoints) {
    const minX = Math.max(0, Math.floor(point.x - radius))
    const maxX = Math.min(mask.width - 1, Math.ceil(point.x + radius))
    const minY = Math.max(0, Math.floor(point.y - radius))
    const maxY = Math.min(mask.height - 1, Math.ceil(point.y + radius))
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const distance = Math.hypot(x + 0.5 - point.x, y + 0.5 - point.y)
        if (distance > radius) continue
        const normalizedDistance = distance / radius
        const opacity =
          normalizedDistance <= hardness
            ? 1
            : 1 - (normalizedDistance - hardness) / Math.max(1e-6, 1 - hardness)
        const index = y * mask.width + x
        if (!beforeByIndex.has(index)) beforeByIndex.set(index, working[index])
        const target = tool === 'keep' ? 255 : 0
        working[index] = Math.round(lerp(working[index], target, clamp(opacity, 0, 1)))
      }
    }
  }
  const changes: MaskPixelChange[] = []
  for (const [index, before] of beforeByIndex) {
    const after = working[index]
    if (before !== after) changes.push({ index, before, after })
  }
  return createMaskDiff(mask, changes)
}

export function paintMask(
  mask: BackgroundMask,
  x: number,
  y: number,
  tool: Extract<MaskTool, 'keep' | 'erase'>,
  brushSize: number,
  brushHardness: number,
): MaskDiff {
  return paintMaskStroke(mask, [{ x, y }], tool, brushSize, brushHardness)
}

/** Removes colors perceptually similar to the sampled background color. */
export function pickBackground(
  image: PreparedImage,
  mask: BackgroundMask,
  x: number,
  y: number,
  tolerance: number,
  connectedOnly = true,
): MaskDiff {
  assertPreparedImage(image)
  assertMaskMatches(image.width, image.height, mask)
  const startX = clamp(Math.floor(x), 0, image.width - 1)
  const startY = clamp(Math.floor(y), 0, image.height - 1)
  const seedIndex = startY * image.width + startX
  const seed = pixelOklab(image.data, seedIndex)
  const threshold = Math.max(0, tolerance) / 100
  const changes: MaskPixelChange[] = []

  if (!connectedOnly) {
    for (let index = 0; index < mask.data.length; index += 1) {
      if (
        mask.data[index] !== 0 &&
        oklabDistance(seed, pixelOklab(image.data, index)) <= threshold
      ) {
        changes.push({ index, before: mask.data[index], after: 0 })
      }
    }
  } else {
    const visited = new Uint8Array(mask.data.length)
    const queue = new Int32Array(mask.data.length)
    let read = 0
    let write = 0
    queue[write++] = seedIndex
    visited[seedIndex] = 1
    while (read < write) {
      const index = queue[read++]
      if (oklabDistance(seed, pixelOklab(image.data, index)) > threshold) continue
      if (mask.data[index] !== 0) {
        changes.push({ index, before: mask.data[index], after: 0 })
      }
      const px = index % image.width
      const py = Math.floor(index / image.width)
      const neighbours = [
        px > 0 ? index - 1 : -1,
        px + 1 < image.width ? index + 1 : -1,
        py > 0 ? index - image.width : -1,
        py + 1 < image.height ? index + image.width : -1,
      ]
      for (const neighbour of neighbours) {
        if (neighbour >= 0 && visited[neighbour] === 0) {
          visited[neighbour] = 1
          queue[write++] = neighbour
        }
      }
    }
  }

  return createMaskDiff(mask, changes)
}

export const pickBackgroundColor = pickBackground

export function thresholdMask(mask: BackgroundMask, thresholdPercent: number): BackgroundMask {
  assertMask(mask)
  const threshold = (clamp(thresholdPercent, 0, 100) / 100) * 255
  const data = mask.data.slice()
  for (let index = 0; index < data.length; index += 1) {
    data[index] = data[index] >= threshold ? 255 : 0
  }
  return { ...mask, data }
}

/** Positive radius expands foreground, negative radius contracts it. */
export function expandMask(mask: BackgroundMask, radius: number): BackgroundMask {
  assertMask(mask)
  const amount = Math.trunc(radius)
  if (amount === 0) return cloneMask(mask)
  const source = mask.data
  const data = new Uint8ClampedArray(source.length)
  const useMaximum = amount > 0
  const r = Math.abs(amount)
  for (let y = 0; y < mask.height; y += 1) {
    for (let x = 0; x < mask.width; x += 1) {
      let value = useMaximum ? 0 : 255
      for (let dy = -r; dy <= r; dy += 1) {
        const sy = y + dy
        if (sy < 0 || sy >= mask.height) {
          if (!useMaximum) value = 0
          continue
        }
        for (let dx = -r; dx <= r; dx += 1) {
          if (dx * dx + dy * dy > r * r) continue
          const sx = x + dx
          const sample = sx < 0 || sx >= mask.width ? 0 : source[sy * mask.width + sx]
          value = useMaximum ? Math.max(value, sample) : Math.min(value, sample)
        }
      }
      data[y * mask.width + x] = value
    }
  }
  return { ...mask, data }
}

export function featherMask(mask: BackgroundMask, radius: number): BackgroundMask {
  assertMask(mask)
  const r = Math.max(0, Math.trunc(radius))
  if (r === 0) return cloneMask(mask)
  const horizontal = boxBlurPass(mask.data, mask.width, mask.height, r, true)
  const data = boxBlurPass(horizontal, mask.width, mask.height, r, false)
  return { ...mask, data }
}

export function processMask(
  mask: BackgroundMask,
  settings: Pick<BackgroundSettings, 'maskThreshold' | 'edgeExpansion' | 'edgeFeather'>,
): BackgroundMask {
  let result = thresholdMask(mask, settings.maskThreshold)
  result = expandMask(result, settings.edgeExpansion)
  result = featherMask(result, settings.edgeFeather)
  return result
}

/**
 * Replaces colors on semi-transparent mask edges with nearby opaque foreground colors.
 * Alpha is intentionally left untouched.
 */
export function defringeImage(
  image: PreparedImage,
  mask: BackgroundMask,
  radius: number,
): Uint8ClampedArray {
  assertPreparedImage(image)
  assertMaskMatches(image.width, image.height, mask)
  const r = Math.max(0, Math.trunc(radius))
  const output = image.data.slice()
  if (r === 0) return output
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const index = y * image.width + x
      const alpha = mask.data[index]
      if (alpha === 0 || alpha === 255) continue
      let red = 0
      let green = 0
      let blue = 0
      let weight = 0
      for (let dy = -r; dy <= r; dy += 1) {
        const sy = y + dy
        if (sy < 0 || sy >= image.height) continue
        for (let dx = -r; dx <= r; dx += 1) {
          const sx = x + dx
          if (sx < 0 || sx >= image.width || (dx === 0 && dy === 0)) continue
          const neighbour = sy * image.width + sx
          const foregroundWeight = mask.data[neighbour] / 255
          if (foregroundWeight < 0.9) continue
          const sourceOffset = neighbour * 4
          const originalAlpha = image.data[sourceOffset + 3] / 255
          const sampleWeight = foregroundWeight * originalAlpha
          red += image.data[sourceOffset] * sampleWeight
          green += image.data[sourceOffset + 1] * sampleWeight
          blue += image.data[sourceOffset + 2] * sampleWeight
          weight += sampleWeight
        }
      }
      if (weight > 0) {
        const offset = index * 4
        output[offset] = Math.round(red / weight)
        output[offset + 1] = Math.round(green / weight)
        output[offset + 2] = Math.round(blue / weight)
      }
    }
  }
  return output
}

export type ComposeBackgroundOptions = {
  output: BackgroundOutput
  solidColor?: string
  defringe?: number
}

/** Pure RGBA compositor used by both PreparedImage previews and full-size PNG export. */
export function composeRgbaWithMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  mask: BackgroundMask,
  options: ComposeBackgroundOptions,
): Uint8ClampedArray {
  assertDimensions(width, height)
  if (rgba.length !== width * height * 4)
    throw new RangeError('RGBA pixel data has an invalid length')
  assertMaskMatches(width, height, mask)
  const [backgroundRed, backgroundGreen, backgroundBlue] = parseHexColor(
    options.solidColor ?? '#ffffff',
  )
  const output = new Uint8ClampedArray(rgba.length)
  for (let index = 0; index < mask.data.length; index += 1) {
    const offset = index * 4
    const effectiveAlpha = (rgba[offset + 3] / 255) * (mask.data[index] / 255)
    if (options.output === 'transparent') {
      output[offset] = rgba[offset]
      output[offset + 1] = rgba[offset + 1]
      output[offset + 2] = rgba[offset + 2]
      output[offset + 3] = Math.round(effectiveAlpha * 255)
    } else {
      output[offset] = Math.round(lerp(backgroundRed, rgba[offset], effectiveAlpha))
      output[offset + 1] = Math.round(lerp(backgroundGreen, rgba[offset + 1], effectiveAlpha))
      output[offset + 2] = Math.round(lerp(backgroundBlue, rgba[offset + 2], effectiveAlpha))
      output[offset + 3] = 255
    }
  }
  return output
}

export const composePngPixels = composeRgbaWithMask

export function composePreparedImage(
  image: PreparedImage,
  mask: BackgroundMask,
  options: ComposeBackgroundOptions,
): PreparedImage {
  assertPreparedImage(image)
  assertMaskMatches(image.width, image.height, mask)
  const sourceData = options.defringe
    ? defringeImage(image, mask, options.defringe)
    : image.data.slice()
  return {
    ...image,
    data: composeRgbaWithMask(sourceData, image.width, image.height, mask, options),
  }
}

export function processAndComposePreparedImage(
  image: PreparedImage,
  mask: BackgroundMask,
  settings: BackgroundSettings,
): { image: PreparedImage; mask: BackgroundMask } {
  const processedMask = processMask(mask, settings)
  return {
    mask: processedMask,
    image: composePreparedImage(image, processedMask, {
      output: settings.output,
      solidColor: settings.solidColor,
      defringe: settings.defringe,
    }),
  }
}

function interpolateStroke(points: readonly MaskPoint[], spacing: number): MaskPoint[] {
  if (points.length <= 1) return [...points]
  const result: MaskPoint[] = [points[0]]
  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1]
    const current = points[index]
    const distance = Math.hypot(current.x - previous.x, current.y - previous.y)
    const steps = Math.max(1, Math.ceil(distance / spacing))
    for (let step = 1; step <= steps; step += 1) {
      const amount = step / steps
      result.push({
        x: lerp(previous.x, current.x, amount),
        y: lerp(previous.y, current.y, amount),
      })
    }
  }
  return result
}

function boxBlurPass(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
  horizontal: boolean,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(source.length)
  const major = horizontal ? width : height
  const minor = horizontal ? height : width
  for (let line = 0; line < minor; line += 1) {
    let sum = 0
    let count = 0
    for (let position = -radius; position <= radius; position += 1) {
      if (position >= 0 && position < major) {
        sum += source[horizontal ? line * width + position : position * width + line]
        count += 1
      }
    }
    for (let position = 0; position < major; position += 1) {
      output[horizontal ? line * width + position : position * width + line] = Math.round(
        sum / count,
      )
      const leaving = position - radius
      const entering = position + radius + 1
      if (leaving >= 0) {
        sum -= source[horizontal ? line * width + leaving : leaving * width + line]
        count -= 1
      }
      if (entering < major) {
        sum += source[horizontal ? line * width + entering : entering * width + line]
        count += 1
      }
    }
  }
  return output
}

type Oklab = readonly [number, number, number]

function pixelOklab(data: Uint8ClampedArray, pixelIndex: number): Oklab {
  const offset = pixelIndex * 4
  return rgbToOklab(data[offset], data[offset + 1], data[offset + 2])
}

function rgbToOklab(red: number, green: number, blue: number): Oklab {
  const r = srgbToLinear(red / 255)
  const g = srgbToLinear(green / 255)
  const b = srgbToLinear(blue / 255)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function oklabDistance(left: Oklab, right: Oklab): number {
  return Math.hypot(left[0] - right[0], left[1] - right[1], left[2] - right[2])
}

function parseHexColor(value: string): readonly [number, number, number] {
  const match = /^#?([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim())
  if (!match) throw new TypeError(`Invalid solid background color: ${value}`)
  const hex =
    match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1]
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ]
}

function assertPreparedImage(image: PreparedImage): void {
  assertDimensions(image.width, image.height)
  if (image.data.length !== image.width * image.height * 4) {
    throw new RangeError('PreparedImage pixel data has an invalid length')
  }
}

function assertMask(mask: BackgroundMask): void {
  assertDimensions(mask.width, mask.height)
  if (mask.data.length !== mask.width * mask.height) {
    throw new RangeError('Background mask data has an invalid length')
  }
}

function assertMaskMatches(width: number, height: number, mask: BackgroundMask): void {
  assertMask(mask)
  if (mask.width !== width || mask.height !== height) {
    throw new RangeError('Background mask dimensions must match the source image')
  }
}

function assertDimensions(width: number, height: number): void {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new RangeError('Image dimensions must be positive integers')
  }
}

function normalizeRatio(value: number): number {
  return clamp(value > 1 ? value / 100 : value, 0, 1)
}

function clampByte(value: number): number {
  return Math.round(clamp(value, 0, 255))
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value))
}

function lerp(left: number, right: number, amount: number): number {
  return left + (right - left) * amount
}
