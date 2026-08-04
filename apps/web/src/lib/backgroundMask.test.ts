import { describe, expect, it } from 'vitest'
import type { PreparedImage } from './imageConversion'
import {
  DEFAULT_BACKGROUND_SETTINGS,
  applyMaskDiff,
  composePreparedImage,
  composeRgbaWithMask,
  createForegroundMask,
  defringeImage,
  expandMask,
  featherMask,
  paintMask,
  paintMaskStroke,
  pickBackground,
  processMask,
  resizeMask,
  thresholdMask,
  undoMaskDiff,
  type BackgroundMask,
} from './backgroundMask'

function image(width: number, height: number, pixels: number[]): PreparedImage {
  return {
    width,
    height,
    data: new Uint8ClampedArray(pixels),
    originalWidth: width,
    originalHeight: height,
  }
}

function mask(width: number, height: number, data: number[], revision = 0): BackgroundMask {
  return { width, height, data: new Uint8ClampedArray(data), revision }
}

describe('background mask algorithms', () => {
  it('creates a full foreground mask and bilinearly resizes AI output', () => {
    expect([...createForegroundMask(2, 2).data]).toEqual([255, 255, 255, 255])
    const resized = resizeMask(mask(2, 1, [0, 255], 4), 4, 1)
    expect([...resized.data]).toEqual([0, 64, 191, 255])
    expect(resized.revision).toBe(4)
  })

  it('keeps original PNG transparency when composing a transparent result', () => {
    const source = image(2, 1, [100, 80, 60, 128, 20, 40, 60, 255])
    const result = composePreparedImage(source, mask(2, 1, [128, 0]), {
      output: 'transparent',
    })
    expect([...result.data]).toEqual([100, 80, 60, 64, 20, 40, 60, 0])
    expect(source.data[3]).toBe(128)
  })

  it('composites a solid background with effective source and mask alpha', () => {
    const pixels = composeRgbaWithMask(
      new Uint8ClampedArray([255, 0, 0, 128]),
      1,
      1,
      mask(1, 1, [128]),
      { output: 'solid', solidColor: '#0000ff' },
    )
    expect([...pixels]).toEqual([64, 0, 191, 255])
  })

  it('background picker removes only the connected OKLab-similar region by default', () => {
    const source = image(
      3,
      2,
      [
        250, 250, 250, 255, 245, 245, 245, 255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255, 250, 250,
        250, 255,
      ],
    )
    const base = createForegroundMask(3, 2)
    const connected = applyMaskDiff(base, pickBackground(source, base, 0, 0, 5, true))
    expect([...connected.data]).toEqual([0, 0, 255, 255, 255, 255])
    const global = applyMaskDiff(base, pickBackground(source, base, 0, 0, 5, false))
    expect([...global.data]).toEqual([0, 0, 255, 255, 255, 0])
  })

  it('creates sparse soft brush diffs and supports apply and undo', () => {
    const base = createForegroundMask(7, 7, 8)
    const diff = paintMask(base, 3.5, 3.5, 'erase', 5, 0)
    expect(diff.changes.length).toBeGreaterThan(1)
    expect(diff.changes.length).toBeLessThan(49)
    const edited = applyMaskDiff(base, diff)
    expect(edited.data[3 * 7 + 3]).toBe(0)
    expect(edited.data[1 * 7 + 3]).toBeGreaterThan(0)
    expect(edited.revision).toBe(9)
    expect([...undoMaskDiff(edited, diff).data]).toEqual([...base.data])
  })

  it('interpolates a stroke without gaps and clips it to mask bounds', () => {
    const base = createForegroundMask(8, 2)
    const diff = paintMaskStroke(
      base,
      [
        { x: -2, y: 1 },
        { x: 10, y: 1 },
      ],
      'erase',
      2,
      1,
    )
    const edited = applyMaskDiff(base, diff)
    expect([...edited.data.slice(8)]).toEqual(new Array(8).fill(0))
  })

  it('thresholds, expands, contracts and feathers mask edges', () => {
    expect([...thresholdMask(mask(3, 1, [126, 128, 255]), 50).data]).toEqual([0, 255, 255])
    const dot = mask(
      5,
      5,
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    )
    const expanded = expandMask(dot, 1)
    expect(expanded.data.filter((value) => value === 255)).toHaveLength(5)
    expect(expandMask(expanded, -1).data[12]).toBe(255)
    const feathered = featherMask(dot, 1)
    expect(feathered.data[12]).toBeGreaterThan(0)
    expect(feathered.data[12]).toBeLessThan(255)
  })

  it('runs edge processing in threshold, expansion, feather order', () => {
    const source = mask(3, 1, [0, 130, 0])
    const result = processMask(source, {
      maskThreshold: 50,
      edgeExpansion: 1,
      edgeFeather: 0,
    })
    expect([...result.data]).toEqual([255, 255, 255])
  })

  it('defringes only semi-transparent mask edges from opaque foreground neighbours', () => {
    const source = image(3, 1, [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255])
    const edgeMask = mask(3, 1, [255, 128, 0])
    const result = defringeImage(source, edgeMask, 1)
    expect([...result]).toEqual([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255])
  })

  it('exposes the agreed photo-friendly defaults', () => {
    expect(DEFAULT_BACKGROUND_SETTINGS).toMatchObject({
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
    })
  })

  it('rejects mismatched masks and malformed solid colors', () => {
    const source = image(1, 1, [0, 0, 0, 255])
    expect(() =>
      composePreparedImage(source, createForegroundMask(2, 1), { output: 'transparent' }),
    ).toThrow()
    expect(() =>
      composePreparedImage(source, createForegroundMask(1, 1), {
        output: 'solid',
        solidColor: 'nope',
      }),
    ).toThrow()
  })
})
