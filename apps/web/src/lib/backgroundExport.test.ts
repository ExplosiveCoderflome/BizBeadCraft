import { describe, expect, it } from 'vitest'
import {
  MAX_BACKGROUND_EXPORT_PIXELS,
  MAX_BACKGROUND_EXPORT_SIDE,
  backgroundExportFileName,
  constrainExportDimensions,
} from './backgroundExport'

describe('background PNG export helpers', () => {
  it('uses the requested no-background file name', () => {
    expect(backgroundExportFileName('portrait.final.JPG')).toBe('portrait.final-no-bg.png')
    expect(backgroundExportFileName('.png')).toBe('image-no-bg.png')
  })

  it('keeps normal images at their original dimensions', () => {
    expect(constrainExportDimensions(6000, 4000)).toEqual({
      width: 6000,
      height: 4000,
      downscaled: false,
    })
  })

  it('limits very large exports to forty million pixels while preserving ratio', () => {
    const result = constrainExportDimensions(10_000, 8_000)
    expect(result.downscaled).toBe(true)
    expect(result.width * result.height).toBeLessThanOrEqual(MAX_BACKGROUND_EXPORT_PIXELS)
    expect(result.width / result.height).toBeCloseTo(10 / 8, 3)
  })

  it('also respects the browser-safe maximum canvas side', () => {
    const result = constrainExportDimensions(50_000, 100)
    expect(result.width).toBe(MAX_BACKGROUND_EXPORT_SIDE)
    expect(result.height).toBe(32)
    expect(result.downscaled).toBe(true)
  })
})
