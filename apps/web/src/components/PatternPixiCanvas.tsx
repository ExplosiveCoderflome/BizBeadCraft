import { Application, useApplication } from '@pixi/react'
import { getPaletteColor } from '@bead/palette'
import {
  createFitViewport,
  getPatternCellDiff,
  screenPointToCell,
  zoomViewportAtPoint,
  type PatternViewport,
} from '@bead/rendering'
import {
  EMPTY_CELL,
  findContiguousRegion,
  getRelativePatternCoordinate,
  type Pattern,
} from '@bead/pattern-core'
import { Container, Graphics, Sprite, Texture } from 'pixi.js'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/useI18n'
import { useWorkspaceStore } from '../state/workbench'

type Point = { x: number; y: number }

type PixiScene = {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  grid: Graphics
  hover: Graphics
  selection: Graphics
  startMarker: Graphics
  sprite: Sprite
  texture: Texture
  world: Container
}

const maxIncrementalCells = 1024

function canUseWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas')
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'))
  } catch {
    return false
  }
}

function canvasPoint(event: PointerEvent | WheelEvent, canvas: HTMLCanvasElement): Point {
  const bounds = canvas.getBoundingClientRect()
  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top,
  }
}

function drawCell(context: CanvasRenderingContext2D, pattern: Pattern, index: number): void {
  const color = getPaletteColor(pattern.cells[index])
  const x = index % pattern.width
  const y = Math.floor(index / pattern.width)
  if (!color) {
    context.clearRect(x, y, 1, 1)
    return
  }
  context.fillStyle = color.hex
  context.fillRect(x, y, 1, 1)
}

function drawPattern(context: CanvasRenderingContext2D, pattern: Pattern): void {
  context.clearRect(0, 0, pattern.width, pattern.height)
  for (let index = 0; index < pattern.cells.length; index += 1) drawCell(context, pattern, index)
}

function updateOverlay(
  scene: PixiScene,
  pattern: Pattern,
  viewport: PatternViewport,
  selectedCellIndex: number | null,
  hoverCellIndex: number | null,
): void {
  scene.world.position.set(viewport.x, viewport.y)
  scene.world.scale.set(viewport.scale)

  scene.grid.clear()
  if (viewport.scale >= 6) {
    const stroke = { color: 0x84918a, width: 1 / viewport.scale, alpha: 0.45 }
    for (let x = 0; x <= pattern.width; x += 1) {
      scene.grid.moveTo(x, 0).lineTo(x, pattern.height).stroke(stroke)
    }
    for (let y = 0; y <= pattern.height; y += 1) {
      scene.grid.moveTo(0, y).lineTo(pattern.width, y).stroke(stroke)
    }
  }

  scene.selection.clear()
  if (selectedCellIndex !== null) {
    const x = selectedCellIndex % pattern.width
    const y = Math.floor(selectedCellIndex / pattern.width)
    scene.selection.rect(x, y, 1, 1).stroke({ color: 0x197f73, width: 2 / viewport.scale })
  }

  scene.startMarker.clear()
  if (pattern.startPoint) {
    const x = pattern.startPoint.index % pattern.width
    const y = Math.floor(pattern.startPoint.index / pattern.width)
    scene.startMarker
      .circle(x + 0.5, y + 0.5, 0.38)
      .fill({ color: 0x0b8f80, alpha: 0.92 })
      .stroke({ color: 0xffffff, width: 2 / viewport.scale })
    scene.startMarker
      .moveTo(x + 0.5, y + 0.08)
      .lineTo(x + 0.5, y + 0.92)
      .moveTo(x + 0.08, y + 0.5)
      .lineTo(x + 0.92, y + 0.5)
      .stroke({ color: 0xffffff, width: 1.5 / viewport.scale, alpha: 0.9 })
  }

  scene.hover.clear()
  if (hoverCellIndex !== null && hoverCellIndex !== selectedCellIndex) {
    const x = hoverCellIndex % pattern.width
    const y = Math.floor(hoverCellIndex / pattern.width)
    scene.hover.rect(x, y, 1, 1).stroke({ color: 0x35413d, width: 1 / viewport.scale, alpha: 0.7 })
  }
}

function applyEdit(pattern: Pattern, index: number): void {
  const state = useWorkspaceStore.getState()
  state.setSelectedCellIndex(index)
  if (state.editMode === 'pan') return
  if (state.editMode === 'start') {
    if (pattern.cells[index] === EMPTY_CELL) {
      state.setStartPointHint('制作起点必须选择已有豆子的格子')
      return
    }
    state.applyCommand({
      type: 'set-start-point',
      startPoint: {
        index,
        horizontalDirection: pattern.startPoint?.horizontalDirection ?? 'right',
        verticalDirection: pattern.startPoint?.verticalDirection ?? 'down',
      },
    })
    state.setStartPointHint(
      `已设置第 ${Math.floor(index / pattern.width) + 1} 行，第 ${(index % pattern.width) + 1} 列为制作起点`,
    )
    return
  }
  if (state.editMode === 'fill') {
    state.applyCommand({
      type: 'fill-region',
      indices: findContiguousRegion(pattern, index),
      colorId: state.selectedColorId,
    })
    return
  }
  state.applyCommand({
    type: 'set-cell',
    index,
    colorId: state.editMode === 'erase' ? EMPTY_CELL : state.selectedColorId,
  })
}

function PixiPatternScene({
  pattern,
  viewport,
  hoverCellIndex,
  onCanvasReady,
  onPatternRendered,
}: {
  pattern: Pattern
  viewport: PatternViewport
  hoverCellIndex: number | null
  onCanvasReady: (canvas: HTMLCanvasElement) => void
  onPatternRendered: (patternId: string) => void
}) {
  const { app, isInitialised } = useApplication()
  const sceneRef = useRef<PixiScene | null>(null)
  const previousPatternRef = useRef<Pattern | null>(null)
  const patternRef = useRef(pattern)
  const selectedCellIndex = useWorkspaceStore((state) => state.selectedCellIndex)

  useLayoutEffect(() => {
    patternRef.current = pattern
  }, [pattern])

  useLayoutEffect(() => {
    if (!isInitialised) return
    const initialPattern = patternRef.current
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { alpha: true })
    if (!context) return
    context.imageSmoothingEnabled = false
    canvas.width = initialPattern.width
    canvas.height = initialPattern.height
    drawPattern(context, initialPattern)
    const texture = Texture.from(canvas, true)
    texture.source.scaleMode = 'nearest'
    const sprite = new Sprite(texture)
    const grid = new Graphics()
    const selection = new Graphics()
    const startMarker = new Graphics()
    const hover = new Graphics()
    const world = new Container()
    world.addChild(sprite, grid, hover, selection, startMarker)
    app.stage.addChild(world)
    sceneRef.current = {
      canvas,
      context,
      grid,
      hover,
      selection,
      startMarker,
      sprite,
      texture,
      world,
    }
    previousPatternRef.current = initialPattern
    onCanvasReady(app.canvas as HTMLCanvasElement)
    onPatternRendered(initialPattern.id)

    return () => {
      app.stage.removeChild(world)
      world.destroy({ children: true })
      texture.destroy(true)
      sceneRef.current = null
      previousPatternRef.current = null
    }
  }, [
    app,
    isInitialised,
    onCanvasReady,
    onPatternRendered,
    pattern.height,
    pattern.id,
    pattern.width,
  ])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    const changed = getPatternCellDiff(previousPatternRef.current, pattern)
    const requiresFullRedraw = changed === null || changed.length > maxIncrementalCells
    if (requiresFullRedraw) {
      if (scene.canvas.width !== pattern.width || scene.canvas.height !== pattern.height) {
        scene.canvas.width = pattern.width
        scene.canvas.height = pattern.height
        scene.context.imageSmoothingEnabled = false
      }
      drawPattern(scene.context, pattern)
    } else {
      changed.forEach((index) => drawCell(scene.context, pattern, index))
    }
    scene.texture.source.update()
    previousPatternRef.current = pattern
    onPatternRendered(pattern.id)
  }, [onPatternRendered, pattern])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    updateOverlay(scene, pattern, viewport, selectedCellIndex, hoverCellIndex)
  }, [hoverCellIndex, pattern, selectedCellIndex, viewport])

  return null
}

function PatternCanvasFallback({ pattern }: { pattern: Pattern }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { t } = useI18n()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const size = Math.min(canvas.clientWidth, canvas.clientHeight) * 0.88
    const scale = size / Math.max(pattern.width, pattern.height)
    const x = (canvas.clientWidth - pattern.width * scale) / 2
    const y = (canvas.clientHeight - pattern.height * scale) / 2
    context.clearRect(0, 0, canvas.width, canvas.height)
    context.save()
    context.translate(x, y)
    context.scale(scale, scale)
    drawPattern(context, pattern)
    if (pattern.startPoint) {
      const markerX = (pattern.startPoint.index % pattern.width) + 0.5
      const markerY = Math.floor(pattern.startPoint.index / pattern.width) + 0.5
      context.beginPath()
      context.arc(markerX, markerY, 0.38, 0, Math.PI * 2)
      context.fillStyle = '#0b8f80'
      context.fill()
      context.strokeStyle = '#ffffff'
      context.lineWidth = Math.max(0.08, 2 / scale)
      context.stroke()
    }
    context.restore()
  }, [pattern])

  return (
    <canvas
      aria-label={t('workspace.patternCanvas')}
      className="pattern-fallback-canvas"
      data-pattern-renderer="canvas-fallback"
      height={700}
      ref={canvasRef}
      width={900}
    />
  )
}

export function PatternPixiCanvas({ pattern }: { pattern: Pattern }) {
  const { t } = useI18n()
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pointerStateRef = useRef<{
    activeId: number | null
    lastPoint: Point | null
    moved: boolean
    panning: boolean
    pointers: Map<number, Point>
    gesture: { center: Point; distance: number; viewport: PatternViewport } | null
  }>({
    activeId: null,
    lastPoint: null,
    moved: false,
    panning: false,
    pointers: new Map(),
    gesture: null,
  })
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hoverCellIndex, setHoverCellIndex] = useState<number | null>(null)
  const [webglAvailable] = useState(canUseWebGl)
  const [canvasReady, setCanvasReady] = useState(0)
  const [renderedPatternId, setRenderedPatternId] = useState<string | null>(null)
  const viewport = useWorkspaceStore((state) => state.viewport)
  const setViewport = useWorkspaceStore((state) => state.setViewport)
  const selectedCellIndex = useWorkspaceStore((state) => state.selectedCellIndex)
  const setSelectedCellIndex = useWorkspaceStore((state) => state.setSelectedCellIndex)
  const editMode = useWorkspaceStore((state) => state.editMode)
  const activeViewport = viewport ?? createFitViewport(pattern, size)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (size.width > 0 && size.height > 0 && viewport === null) {
      setViewport(createFitViewport(pattern, size))
    }
  }, [pattern, setViewport, size, viewport])

  const updateViewport = useCallback(
    (nextViewport: PatternViewport) => {
      setViewport(nextViewport)
    },
    [setViewport],
  )

  const handleCanvasReady = useCallback(
    (canvas: HTMLCanvasElement) => {
      canvasRef.current = canvas
      canvas.setAttribute('aria-label', t('workspace.patternCanvas'))
      canvas.tabIndex = 0
      setCanvasReady((value) => value + 1)
    },
    [t],
  )
  const handlePatternRendered = useCallback((patternId: string) => {
    setRenderedPatternId(patternId)
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const setHover = (point: Point) =>
      setHoverCellIndex(screenPointToCell(point, activeViewport, pattern))
    const distance = (left: Point, right: Point) => Math.hypot(left.x - right.x, left.y - right.y)
    const center = (left: Point, right: Point): Point => ({
      x: (left.x + right.x) / 2,
      y: (left.y + right.y) / 2,
    })
    const onPointerDown = (event: PointerEvent) => {
      const point = canvasPoint(event, canvas)
      const pointerState = pointerStateRef.current
      pointerState.pointers.set(event.pointerId, point)
      pointerState.activeId = event.pointerId
      pointerState.lastPoint = point
      pointerState.moved = false
      pointerState.panning = editMode === 'pan' || event.button === 1
      canvas.setPointerCapture(event.pointerId)
      if (pointerState.pointers.size === 2) {
        const [first, second] = [...pointerState.pointers.values()]
        pointerState.gesture = {
          center: center(first, second),
          distance: distance(first, second),
          viewport: activeViewport,
        }
      }
      setHover(point)
    }
    const onPointerMove = (event: PointerEvent) => {
      const pointerState = pointerStateRef.current
      if (!pointerState.pointers.has(event.pointerId)) return
      const point = canvasPoint(event, canvas)
      pointerState.pointers.set(event.pointerId, point)
      if (pointerState.pointers.size === 2 && pointerState.gesture) {
        const [first, second] = [...pointerState.pointers.values()]
        const nextDistance = distance(first, second)
        const scale =
          pointerState.gesture.viewport.scale * (nextDistance / pointerState.gesture.distance)
        updateViewport(
          zoomViewportAtPoint(pointerState.gesture.viewport, pointerState.gesture.center, scale),
        )
        pointerState.moved = true
        return
      }
      const lastPoint = pointerState.lastPoint
      if (!lastPoint) return
      const movedDistance = distance(lastPoint, point)
      if (movedDistance > 2) pointerState.moved = true
      if (pointerState.panning) {
        updateViewport({
          ...activeViewport,
          x: activeViewport.x + point.x - lastPoint.x,
          y: activeViewport.y + point.y - lastPoint.y,
        })
      }
      pointerState.lastPoint = point
      setHover(point)
    }
    const onPointerUp = (event: PointerEvent) => {
      const pointerState = pointerStateRef.current
      const usedGesture = pointerState.pointers.size > 1 || pointerState.gesture !== null
      const point = canvasPoint(event, canvas)
      pointerState.pointers.delete(event.pointerId)
      pointerState.gesture = pointerState.pointers.size < 2 ? null : pointerState.gesture
      if (!pointerState.moved && !usedGesture && editMode !== 'pan') {
        const cellIndex = screenPointToCell(point, activeViewport, pattern)
        if (cellIndex !== null) applyEdit(pattern, cellIndex)
      }
      pointerState.activeId = null
      pointerState.lastPoint = null
      pointerState.panning = false
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    }
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const point = canvasPoint(event, canvas)
      updateViewport(
        zoomViewportAtPoint(
          activeViewport,
          point,
          activeViewport.scale * Math.exp(-event.deltaY * 0.0015),
        ),
      )
    }
    const onKeyDown = (event: KeyboardEvent) => {
      const current = selectedCellIndex ?? 0
      const x = current % pattern.width
      const y = Math.floor(current / pattern.width)
      const move = (nextX: number, nextY: number) => {
        event.preventDefault()
        setSelectedCellIndex(
          Math.max(0, Math.min(pattern.width - 1, nextX)) +
            Math.max(0, Math.min(pattern.height - 1, nextY)) * pattern.width,
        )
      }
      if (event.key === 'ArrowLeft') move(x - 1, y)
      else if (event.key === 'ArrowRight') move(x + 1, y)
      else if (event.key === 'ArrowUp') move(x, y - 1)
      else if (event.key === 'ArrowDown') move(x, y + 1)
      else if ((event.key === 'Enter' || event.key === ' ') && selectedCellIndex !== null) {
        event.preventDefault()
        applyEdit(pattern, selectedCellIndex)
      }
    }
    const onContextMenu = (event: MouseEvent) => event.preventDefault()
    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    canvas.addEventListener('keydown', onKeyDown)
    canvas.addEventListener('contextmenu', onContextMenu)
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('wheel', onWheel)
      canvas.removeEventListener('keydown', onKeyDown)
      canvas.removeEventListener('contextmenu', onContextMenu)
    }
  }, [
    activeViewport,
    canvasReady,
    editMode,
    pattern,
    selectedCellIndex,
    setSelectedCellIndex,
    updateViewport,
  ])

  const selectedColor =
    selectedCellIndex === null ? null : getPaletteColor(pattern.cells[selectedCellIndex])
  const liveStatus =
    selectedCellIndex === null
      ? t('workspace.canvasKeyboardHint')
      : t('workspace.canvasCellStatus', {
          row: Math.floor(selectedCellIndex / pattern.width) + 1,
          column: (selectedCellIndex % pattern.width) + 1,
          color: selectedColor?.displayName ?? t('workspace.emptyCell'),
        })
  const relativeCoordinate =
    selectedCellIndex === null ? null : getRelativePatternCoordinate(pattern, selectedCellIndex)
  const announcedStatus = relativeCoordinate
    ? `${liveStatus}，相对制作起点坐标：第 ${relativeCoordinate.row} 行，第 ${relativeCoordinate.column} 列`
    : liveStatus

  if (!webglAvailable) return <PatternCanvasFallback pattern={pattern} />

  return (
    <div
      aria-label={t('workspace.patternCanvas')}
      className="pattern-pixi-host"
      data-cell-count={pattern.cells.length}
      data-pattern-renderer="pixi"
      data-start-point={pattern.startPoint?.index ?? ''}
      data-texture-ready={renderedPatternId === pattern.id ? 'true' : 'false'}
      data-rendering-stats={`${pattern.width}x${pattern.height}:1-texture`}
      data-viewport-scale={activeViewport.scale.toFixed(4)}
      ref={hostRef}
      role="application"
    >
      <Application
        antialias={false}
        autoDensity
        backgroundAlpha={0}
        preference="webgl"
        resolution={Math.min(window.devicePixelRatio || 1, 2)}
        resizeTo={hostRef}
      >
        <PixiPatternScene
          hoverCellIndex={hoverCellIndex}
          onCanvasReady={handleCanvasReady}
          onPatternRendered={handlePatternRendered}
          pattern={pattern}
          viewport={activeViewport}
        />
      </Application>
      {renderedPatternId !== pattern.id ? (
        <div className="pattern-rendering-status" role="status">
          {t('workspace.renderingPattern')}
        </div>
      ) : null}
      <span aria-live="polite" className="visually-hidden">
        {announcedStatus}
      </span>
    </div>
  )
}
