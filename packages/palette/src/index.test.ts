import { describe, expect, it } from 'vitest'
import { basicPalette, getPaletteColor } from './index'

describe('basic palette', () => {
  it('contains stable display colors', () => {
    expect(basicPalette).toHaveLength(48)
    expect(getPaletteColor(1)?.brandCode).toBe('B01')
    expect(getPaletteColor(48)?.displayName).toBe('象牙白')
    expect(getPaletteColor(999)).toBeUndefined()
  })
})
