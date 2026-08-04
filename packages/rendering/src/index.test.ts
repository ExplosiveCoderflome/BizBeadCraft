import { describe, expect, it } from 'vitest'
import { createMockPattern } from '@bead/pattern-core'
import {
  createFitViewport,
  createPreview,
  getPatternCellDiff,
  screenPointToCell,
  zoomViewportAtPoint,
} from './index'

describe('preview contract', () => {
  it('derives an M0 preview from the pattern identity', () => {
    const pattern = createMockPattern()
    expect(createPreview(pattern, '3d')).toEqual({
      patternId: pattern.id,
      mode: '3d',
      ironingLevel: 'unironed',
      material: 'plastic',
    })
  })

  it('maps screen positions and zoom anchors to the pattern grid', () => {
    const pattern = { width: 256, height: 256 }
    const viewport = createFitViewport(pattern, { width: 800, height: 600 })
    const centerCell = screenPointToCell({ x: 400, y: 300 }, viewport, pattern)
    expect(centerCell).toBe(128 * 256 + 128)
    expect(screenPointToCell({ x: -1, y: -1 }, viewport, pattern)).toBeNull()
    const zoomed = zoomViewportAtPoint(viewport, { x: 400, y: 300 }, viewport.scale * 2)
    expect(screenPointToCell({ x: 400, y: 300 }, zoomed, pattern)).toBe(centerCell)
  })

  it('finds changed cells without treating a dimension change as incremental', () => {
    const previous = createMockPattern()
    const next = { ...previous, cells: new Uint16Array(previous.cells) }
    next.cells[3] = 6
    expect(getPatternCellDiff(previous, next)).toEqual([3])
    expect(getPatternCellDiff(previous, { ...next, width: 25 })).toBeNull()
  })
})
