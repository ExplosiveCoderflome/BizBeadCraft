import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ConversionOptions } from '../lib/imageConversion'
import { signatureFor, useConversionStore } from './conversion'

const baseOptions: ConversionOptions = {
  width: 64,
  height: 64,
  palette: [{ id: 1, hex: '#000000' }],
  paletteVersion: 'basic-v1',
  sampling: 'area-average',
  colorMetric: 'oklab',
  dithering: 'none',
  ditherStrength: 35,
  cleanup: 'none',
  cleanupSize: 3,
  mergeSimilarColors: false,
  mergeThreshold: 0.03,
  fit: 'cover',
  crop: { focusX: 0.5, focusY: 0.5, zoom: 1 },
  maxColors: 18,
}

afterEach(() => {
  vi.useRealTimers()
  useConversionStore.setState({
    sampling: 'area-average',
    colorMetric: 'oklab',
    ditherMode: 'none',
    ditherStrength: 35,
    cleanupMode: 'none',
    cleanupSize: 3,
    mergeSimilarColors: false,
    mergeThreshold: 0.03,
    dithering: false,
  })
})

describe('conversion algorithm state', () => {
  it('uses the photo-first defaults', () => {
    const state = useConversionStore.getState()
    expect({
      sampling: state.sampling,
      colorMetric: state.colorMetric,
      ditherMode: state.ditherMode,
      ditherStrength: state.ditherStrength,
      cleanupMode: state.cleanupMode,
      mergeSimilarColors: state.mergeSimilarColors,
      mergeThreshold: state.mergeThreshold,
    }).toEqual({
      sampling: 'area-average',
      colorMetric: 'oklab',
      ditherMode: 'none',
      ditherStrength: 35,
      cleanupMode: 'none',
      mergeSimilarColors: false,
      mergeThreshold: 0.03,
    })
  })

  it('includes every result-affecting algorithm option and palette version in the signature', () => {
    const signatures = [
      baseOptions,
      { ...baseOptions, paletteVersion: 'basic-v2' },
      { ...baseOptions, sampling: 'nearest' as const },
      { ...baseOptions, colorMetric: 'ciede2000' as const },
      { ...baseOptions, dithering: 'atkinson' as const },
      { ...baseOptions, ditherStrength: 70 },
      { ...baseOptions, cleanup: 'isolated' as const },
      { ...baseOptions, cleanupSize: 5 },
      { ...baseOptions, mergeSimilarColors: true },
      { ...baseOptions, mergeThreshold: 0.06 },
    ].map(signatureFor)
    expect(new Set(signatures).size).toBe(signatures.length)
  })

  it('invalidates a preview when the background source revision or preprocessing changes', () => {
    const background = {
      sourceRevision: 3,
      model: 'general-balanced' as const,
      output: 'transparent' as const,
      solidColor: '#ffffff',
      maskThreshold: 50,
      edgeFeather: 1,
      edgeExpansion: 0,
      defringe: 1,
      modelVersion: 'onnx-community/ormbg-ONNX@main',
    }
    const signatures = [
      signatureFor(baseOptions, background),
      signatureFor(baseOptions, { ...background, sourceRevision: 4 }),
      signatureFor(baseOptions, { ...background, output: 'solid' }),
      signatureFor(baseOptions, { ...background, solidColor: '#f1ead9' }),
      signatureFor(baseOptions, { ...background, edgeFeather: 3 }),
      signatureFor(baseOptions, { ...background, modelVersion: 'ormbg@v2' }),
    ]
    expect(new Set(signatures).size).toBe(signatures.length)
  })

  it('updates advanced settings and keeps the legacy dithering flag synchronized', () => {
    vi.useFakeTimers()
    const state = useConversionStore.getState()
    state.setSampling('nearest')
    state.setColorMetric('ciede2000')
    state.setDitherMode('atkinson')
    state.setDitherStrength(60)
    state.setCleanupMode('small-regions')
    state.setCleanupSize(5)
    state.setMergeSimilarColors(true)
    state.setMergeThreshold(0.05)
    vi.runAllTimers()
    expect(useConversionStore.getState()).toMatchObject({
      sampling: 'nearest',
      colorMetric: 'ciede2000',
      ditherMode: 'atkinson',
      ditherStrength: 60,
      cleanupMode: 'small-regions',
      cleanupSize: 5,
      mergeSimilarColors: true,
      mergeThreshold: 0.05,
      dithering: true,
    })
  })

  it('keeps the original pixels immutable and revisions mask edits through undo and redo', () => {
    vi.useFakeTimers()
    const original = {
      width: 2,
      height: 1,
      originalWidth: 2,
      originalHeight: 1,
      data: new Uint8ClampedArray([255, 0, 0, 255, 0, 0, 255, 255]),
    }
    useConversionStore.setState({
      originalPreparedImage: original,
      preparedImage: original,
      sourceRevision: 10,
      brushSize: 2,
      brushHardness: 1,
    })
    const state = useConversionStore.getState()
    state.setAiMask({ width: 2, height: 1, data: new Uint8ClampedArray([255, 255]), revision: 1 })
    const afterAi = useConversionStore.getState().sourceRevision
    useConversionStore.getState().applyMaskStroke([{ x: 0.5, y: 0.5 }], 'erase')
    expect(useConversionStore.getState().backgroundMask?.data[0]).toBe(0)
    expect(useConversionStore.getState().sourceRevision).toBeGreaterThan(afterAi)
    expect(original.data[3]).toBe(255)
    useConversionStore.getState().undoMask()
    expect(useConversionStore.getState().backgroundMask?.data[0]).toBe(255)
    useConversionStore.getState().redoMask()
    expect(useConversionStore.getState().backgroundMask?.data[0]).toBe(0)
    vi.runAllTimers()
  })
})
