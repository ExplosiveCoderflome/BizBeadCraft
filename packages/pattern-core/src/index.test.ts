import { describe, expect, it } from 'vitest'
import {
  assertPatternIndex,
  applyPatternCommand,
  calculateCiede2000,
  convertPixelsToPattern,
  countBeads,
  countColors,
  createMockPattern,
  deserializePattern,
  findContiguousRegion,
  getCoverCropRect,
  getRelativePatternCoordinate,
  serializePattern,
} from './index'

describe('pattern core', () => {
  it('creates a stable mock pattern with useful statistics', () => {
    const pattern = createMockPattern()
    expect(pattern.cells.length).toBe(pattern.width * pattern.height)
    expect(countBeads(pattern)).toBeGreaterThan(0)
    expect(countColors(pattern).size).toBeGreaterThan(1)
  })

  it('validates cell boundaries', () => {
    const pattern = createMockPattern()
    expect(() => assertPatternIndex(pattern, 0)).not.toThrow()
    expect(() => assertPatternIndex(pattern, pattern.cells.length)).toThrow(RangeError)
  })

  it('round trips the typed cell array through JSON', () => {
    const pattern = createMockPattern()
    const restored = deserializePattern(serializePattern(pattern))
    expect(restored.cells).toEqual(pattern.cells)
    expect(restored.algorithmVersion).toBe('m0-mock')
  })

  it('applies validated edits without mutating the source pattern', () => {
    const pattern = createMockPattern()
    const updated = applyPatternCommand(pattern, { type: 'set-cell', index: 0, colorId: 6 })
    expect(updated.cells[0]).toBe(6)
    expect(updated.cells).not.toBe(pattern.cells)
    expect(() =>
      applyPatternCommand(pattern, { type: 'clear-region', indices: [pattern.cells.length] }),
    ).toThrow(RangeError)
  })

  it('stores, serializes, reorients, and clears a non-empty production start point', () => {
    const pattern = {
      ...createMockPattern(),
      width: 2,
      height: 2,
      cells: new Uint16Array([1, 0, 2, 3]),
    }
    const started = applyPatternCommand(pattern, {
      type: 'set-start-point',
      startPoint: { index: 0, horizontalDirection: 'right', verticalDirection: 'down' },
    })
    expect(getRelativePatternCoordinate(started, 3)).toEqual({ column: 2, row: 2 })
    expect(deserializePattern(serializePattern(started)).startPoint).toEqual(started.startPoint)
    const reversed = applyPatternCommand(started, {
      type: 'set-start-point',
      startPoint: { ...started.startPoint!, horizontalDirection: 'left', verticalDirection: 'up' },
    })
    expect(getRelativePatternCoordinate(reversed, 3)).toEqual({ column: 0, row: 0 })
    expect(() =>
      applyPatternCommand(pattern, {
        type: 'set-start-point',
        startPoint: { index: 1, horizontalDirection: 'right', verticalDirection: 'down' },
      }),
    ).toThrow('non-empty cell')
    expect(
      applyPatternCommand(started, { type: 'set-cell', index: 0, colorId: 0 }).startPoint,
    ).toBeUndefined()
    expect(applyPatternCommand(started, { type: 'clear-start-point' }).startPoint).toBeUndefined()
  })

  it('finds a bounded four-way contiguous region', () => {
    const pattern = {
      ...createMockPattern(),
      width: 3,
      height: 2,
      cells: new Uint16Array([1, 1, 2, 1, 2, 2]),
    }
    expect(findContiguousRegion(pattern, 0).sort()).toEqual([0, 1, 3])
    expect(findContiguousRegion(pattern, 2).sort()).toEqual([2, 4, 5])
  })

  it('maps pixels to the nearest palette color and keeps transparent pixels empty', () => {
    const pattern = convertPixelsToPattern(
      {
        width: 2,
        height: 1,
        data: new Uint8ClampedArray([250, 0, 0, 255, 0, 0, 255, 0]),
      },
      {
        id: 'conversion-test',
        width: 2,
        height: 1,
        palette: [
          { id: 1, hex: '#ff0000' },
          { id: 2, hex: '#0000ff' },
        ],
      },
    )
    expect(Array.from(pattern.cells)).toEqual([1, 0])
    expect(pattern.algorithmVersion).toBe('m1-nearest-rgb-cover-2c')
  })

  it('limits colors by image usage and can contain a wide source', () => {
    const source = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    }
    const palette = [
      { id: 1, hex: '#ff0000' },
      { id: 2, hex: '#0000ff' },
    ]
    const limited = convertPixelsToPattern(source, {
      id: 'limited-colors',
      width: 2,
      height: 1,
      palette,
      maxColors: 1,
    })
    const contained = convertPixelsToPattern(source, {
      id: 'contained',
      width: 2,
      height: 4,
      palette,
      fit: 'contain',
    })
    expect(countColors(limited).size).toBe(1)
    expect(Array.from(contained.cells)).toEqual([0, 0, 1, 2, 1, 2, 0, 0])
  })

  it('moves and zooms a bounded cover crop without changing the output dimensions', () => {
    expect(getCoverCropRect(400, 200, 100, 100, { focusX: 0.75, focusY: 0.5, zoom: 2 })).toEqual({
      x: 0.625,
      y: 0.25,
      width: 0.25,
      height: 0.5,
    })
    const source = {
      width: 4,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255]),
    }
    const palette = [
      { id: 1, hex: '#ff0000' },
      { id: 2, hex: '#0000ff' },
    ]
    const left = convertPixelsToPattern(source, {
      id: 'left-crop',
      width: 1,
      height: 1,
      palette,
      crop: { focusX: 0.25, focusY: 0.5, zoom: 1 },
    })
    const right = convertPixelsToPattern(source, {
      id: 'right-crop',
      width: 1,
      height: 1,
      palette,
      crop: { focusX: 0.75, focusY: 0.5, zoom: 1 },
    })
    expect(left.cells[0]).toBe(1)
    expect(right.cells[0]).toBe(2)
  })

  it('uses area averaging for photos while retaining nearest sampling for pixel art', () => {
    const source = {
      width: 2,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    }
    const palette = [
      { id: 1, hex: '#0000ff' },
      { id: 2, hex: '#800080' },
    ]
    const nearest = convertPixelsToPattern(source, {
      id: 'nearest-sampling',
      width: 1,
      height: 1,
      palette,
      sampling: 'nearest',
      colorMetric: 'rgb',
    })
    const averaged = convertPixelsToPattern(source, {
      id: 'average-sampling',
      width: 1,
      height: 1,
      palette,
      sampling: 'area-average',
      colorMetric: 'rgb',
    })
    expect(nearest.cells[0]).toBe(1)
    expect(averaged.cells[0]).toBe(2)
  })

  it('matches palettes in RGB, OKLab, and CIEDE2000 color spaces', () => {
    const source = {
      width: 1,
      height: 1,
      data: new Uint8ClampedArray([0, 160, 0, 255]),
    }
    const palette = [
      { id: 1, hex: '#e66d62' },
      { id: 2, hex: '#f3bd4d' },
    ]
    const rgb = convertPixelsToPattern(source, {
      id: 'rgb-metric',
      width: 1,
      height: 1,
      palette,
      colorMetric: 'rgb',
    })
    const oklab = convertPixelsToPattern(source, {
      id: 'oklab-metric',
      width: 1,
      height: 1,
      palette,
      colorMetric: 'oklab',
    })
    const ciede2000 = convertPixelsToPattern(source, {
      id: 'ciede2000-metric',
      width: 1,
      height: 1,
      palette,
      colorMetric: 'ciede2000',
    })
    expect(rgb.cells[0]).toBe(1)
    expect(oklab.cells[0]).toBe(2)
    expect([1, 2]).toContain(ciede2000.cells[0])
  })

  it('matches published CIEDE2000 reference pairs', () => {
    expect(calculateCiede2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4)
    expect(calculateCiede2000([50, 3.1571, -77.2803], [50, 0, -82.7485])).toBeCloseTo(2.8615, 4)
  })

  it('supports deterministic dithering modes and treats zero strength as no dithering', () => {
    const data: number[] = []
    for (const value of [16, 48, 80, 112, 144, 176, 208, 240]) {
      data.push(value, value, value, 255)
    }
    const source = { width: 8, height: 1, data: new Uint8ClampedArray(data) }
    const palette = [
      { id: 1, hex: '#000000' },
      { id: 2, hex: '#ffffff' },
    ]
    const none = convertPixelsToPattern(source, {
      id: 'no-dither',
      width: 8,
      height: 1,
      palette,
      dithering: 'none',
    })
    for (const mode of [
      'floyd-steinberg',
      'atkinson',
      'bayer-2x2',
      'bayer-4x4',
      'clustered-4x4',
    ] as const) {
      const options = {
        id: mode,
        width: 8,
        height: 1,
        palette,
        dithering: mode,
        ditherStrength: 70,
      }
      expect(convertPixelsToPattern(source, options).cells).toEqual(
        convertPixelsToPattern(source, options).cells,
      )
      expect(convertPixelsToPattern(source, { ...options, ditherStrength: 0 }).cells).toEqual(
        none.cells,
      )
    }
  })

  it('keeps legacy boolean dithering compatible with full Floyd-Steinberg strength', () => {
    const source = {
      width: 4,
      height: 1,
      data: new Uint8ClampedArray([
        96, 96, 96, 255, 112, 112, 112, 255, 144, 144, 144, 255, 160, 160, 160, 255,
      ]),
    }
    const palette = [
      { id: 1, hex: '#000000' },
      { id: 2, hex: '#ffffff' },
    ]
    const legacy = convertPixelsToPattern(source, {
      id: 'legacy-dither',
      width: 4,
      height: 1,
      palette,
      dithering: true,
    })
    const modern = convertPixelsToPattern(source, {
      id: 'modern-dither',
      width: 4,
      height: 1,
      palette,
      dithering: 'floyd-steinberg',
      ditherStrength: 100,
    })
    expect(legacy.cells).toEqual(modern.cells)
    expect(legacy.algorithmVersion).toBe('m1-nearest-rgb-fs-cover-2c')
  })

  it('combines maxColors with deterministic similar-color merging before final matching', () => {
    const source = {
      width: 4,
      height: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 255, 0, 0, 255, 254, 1, 1, 255, 0, 0, 255, 255]),
    }
    const palette = [
      { id: 1, hex: '#ff0000' },
      { id: 2, hex: '#fe0101' },
      { id: 3, hex: '#0000ff' },
    ]
    const unmerged = convertPixelsToPattern(source, {
      id: 'unmerged-colors',
      width: 4,
      height: 1,
      palette,
      maxColors: 3,
      colorMetric: 'oklab',
    })
    const merged = convertPixelsToPattern(source, {
      id: 'merged-colors',
      width: 4,
      height: 1,
      palette,
      maxColors: 3,
      colorMetric: 'oklab',
      mergeSimilarColors: true,
      mergeThreshold: 0.01,
    })
    expect(countColors(unmerged).size).toBe(3)
    expect(countColors(merged).size).toBe(2)
    expect(Array.from(merged.cells)).toEqual([1, 1, 1, 3])
  })

  it('cleans isolated and small regions without filling transparent cells', () => {
    const palette = [
      { id: 1, hex: '#0000ff' },
      { id: 2, hex: '#ff0000' },
    ]
    const isolatedData: number[] = []
    for (let index = 0; index < 9; index += 1) {
      isolatedData.push(...(index === 4 ? [255, 0, 0, 255] : [0, 0, 255, 255]))
    }
    const isolated = convertPixelsToPattern(
      { width: 3, height: 3, data: new Uint8ClampedArray(isolatedData) },
      {
        id: 'isolated-cleanup',
        width: 3,
        height: 3,
        palette,
        cleanup: 'isolated',
      },
    )
    expect(Array.from(isolated.cells)).toEqual(new Array(9).fill(1))

    const regionData: number[] = []
    for (let index = 0; index < 12; index += 1) {
      regionData.push(...(index === 5 || index === 6 ? [255, 0, 0, 255] : [0, 0, 255, 255]))
    }
    const region = convertPixelsToPattern(
      { width: 4, height: 3, data: new Uint8ClampedArray(regionData) },
      {
        id: 'small-region-cleanup',
        width: 4,
        height: 3,
        palette,
        cleanup: 'small-regions',
        cleanupSize: 2,
      },
    )
    expect(Array.from(region.cells)).toEqual(new Array(12).fill(1))

    const transparentData = new Uint8ClampedArray(isolatedData)
    transparentData[4 * 4 + 3] = 0
    const transparent = convertPixelsToPattern(
      { width: 3, height: 3, data: transparentData },
      {
        id: 'transparent-cleanup',
        width: 3,
        height: 3,
        palette,
        cleanup: 'isolated',
      },
    )
    expect(transparent.cells[4]).toBe(0)
  })
})
