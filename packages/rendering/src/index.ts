import type { Pattern } from '@bead/pattern-core'

export type PreviewMode = '2d' | '3d'
export type IroningLevel = 'unironed' | 'light' | 'standard'

export type PatternPreview = {
  patternId: Pattern['id']
  mode: PreviewMode
  ironingLevel: IroningLevel
  material: 'plastic'
}

export function createPreview(pattern: Pattern, mode: PreviewMode = '2d'): PatternPreview {
  return {
    patternId: pattern.id,
    mode,
    ironingLevel: pattern.ironingLevel === 0 ? 'unironed' : 'standard',
    material: 'plastic',
  }
}

export type PatternViewport = {
  x: number
  y: number
  scale: number
}

export type ViewportSize = {
  width: number
  height: number
}

export function createFitViewport(
  pattern: Pick<Pattern, 'width' | 'height'>,
  viewport: ViewportSize,
  padding = 0.88,
): PatternViewport {
  const scale = Math.max(
    0.05,
    Math.min(
      (viewport.width * padding) / pattern.width,
      (viewport.height * padding) / pattern.height,
    ),
  )
  return {
    scale,
    x: (viewport.width - pattern.width * scale) / 2,
    y: (viewport.height - pattern.height * scale) / 2,
  }
}

export function screenPointToCell(
  point: { x: number; y: number },
  viewport: PatternViewport,
  pattern: Pick<Pattern, 'width' | 'height'>,
): number | null {
  const x = Math.floor((point.x - viewport.x) / viewport.scale)
  const y = Math.floor((point.y - viewport.y) / viewport.scale)
  if (x < 0 || x >= pattern.width || y < 0 || y >= pattern.height) return null
  return y * pattern.width + x
}

export function zoomViewportAtPoint(
  viewport: PatternViewport,
  point: { x: number; y: number },
  scale: number,
): PatternViewport {
  const nextScale = Math.max(0.05, Math.min(scale, 64))
  const worldX = (point.x - viewport.x) / viewport.scale
  const worldY = (point.y - viewport.y) / viewport.scale
  return {
    scale: nextScale,
    x: point.x - worldX * nextScale,
    y: point.y - worldY * nextScale,
  }
}

export function getPatternCellDiff(previous: Pattern | null, next: Pattern): number[] | null {
  if (
    !previous ||
    previous.width !== next.width ||
    previous.height !== next.height ||
    previous.paletteId !== next.paletteId
  ) {
    return null
  }
  const changed: number[] = []
  for (let index = 0; index < next.cells.length; index += 1) {
    if (previous.cells[index] !== next.cells[index]) changed.push(index)
  }
  return changed
}
