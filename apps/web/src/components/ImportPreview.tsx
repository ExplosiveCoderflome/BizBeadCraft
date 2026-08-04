import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { getPaletteColor } from '@bead/palette'
import { getCoverCropRect, type CropTransform, type Pattern } from '@bead/pattern-core'
import type { BackgroundMask, MaskPoint, MaskTool } from '../lib/backgroundMask'
import type { PreparedImage } from '../lib/imageConversion'
import type { BackgroundView } from '../state/conversion'

type Point = { x: number; y: number }

function imageDataForPrepared(image: PreparedImage): ImageData {
  return new ImageData(new Uint8ClampedArray(image.data), image.width, image.height)
}

export function BackgroundMaskPreview({
  image,
  mask,
  onPick,
  onStroke,
  processedImage,
  tool,
  view,
}: {
  image: PreparedImage
  mask: BackgroundMask
  onPick: (point: MaskPoint) => void
  onStroke: (points: readonly MaskPoint[], tool: 'keep' | 'erase') => void
  processedImage: PreparedImage
  tool: MaskTool
  view: BackgroundView
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })
  const [viewport, setViewport] = useState({ zoom: 1, x: 0, y: 0 })
  const strokeRef = useRef<MaskPoint[]>([])
  const lastPointerRef = useRef<Point | null>(null)
  const pointersRef = useRef(new Map<number, Point>())
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) =>
      setCanvasSize({ width: entry.contentRect.width, height: entry.contentRect.height }),
    )
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  const layout = useCallback(() => {
    const scale =
      Math.min(canvasSize.width / image.width, canvasSize.height / image.height) * viewport.zoom
    const width = image.width * scale
    const height = image.height * scale
    return {
      scale,
      x: (canvasSize.width - width) / 2 + viewport.x,
      y: (canvasSize.height - height) / 2 + viewport.y,
      width,
      height,
    }
  }, [canvasSize.height, canvasSize.width, image.height, image.width, viewport])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || canvasSize.width <= 0 || canvasSize.height <= 0) return
    const resolution = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(canvasSize.width * resolution))
    canvas.height = Math.max(1, Math.round(canvasSize.height * resolution))
    const context = canvas.getContext('2d')
    if (!context) return
    context.setTransform(resolution, 0, 0, resolution, 0, 0)
    context.clearRect(0, 0, canvasSize.width, canvasSize.height)
    const source = document.createElement('canvas')
    source.width = image.width
    source.height = image.height
    const sourceContext = source.getContext('2d')
    if (!sourceContext) return
    const pixels =
      view === 'result' ? imageDataForPrepared(processedImage) : imageDataForPrepared(image)
    if (view === 'overlay') {
      for (let index = 0; index < mask.data.length; index += 1) {
        const removed = 1 - mask.data[index] / 255
        if (removed <= 0) continue
        const offset = index * 4
        pixels.data[offset] = Math.round(
          pixels.data[offset] * (1 - removed * 0.52) + 25 * removed * 0.52,
        )
        pixels.data[offset + 1] = Math.round(
          pixels.data[offset + 1] * (1 - removed * 0.52) + 176 * removed * 0.52,
        )
        pixels.data[offset + 2] = Math.round(
          pixels.data[offset + 2] * (1 - removed * 0.52) + 150 * removed * 0.52,
        )
      }
    }
    sourceContext.putImageData(pixels, 0, 0)
    const target = layout()
    context.imageSmoothingEnabled = true
    context.drawImage(source, target.x, target.y, target.width, target.height)
  }, [canvasSize, image, layout, mask, processedImage, view])

  const pointFor = (event: ReactPointerEvent<HTMLCanvasElement>): MaskPoint | null => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const target = layout()
    const x = (event.clientX - bounds.left - target.x) / target.scale
    const y = (event.clientY - bounds.top - target.y) / target.scale
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return null
    return { x, y }
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId)
    lastPointerRef.current = { x: event.clientX, y: event.clientY }
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()]
      pinchRef.current = { distance: distance(first, second), zoom: viewport.zoom }
      strokeRef.current = []
      return
    }
    const point = pointFor(event)
    if (tool === 'background-picker') {
      if (point) onPick(point)
      return
    }
    if ((tool === 'keep' || tool === 'erase') && point) strokeRef.current = [point]
  }
  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointersRef.current.size === 2 && pinchRef.current) {
      const [first, second] = [...pointersRef.current.values()]
      const ratio = distance(first, second) / Math.max(1, pinchRef.current.distance)
      setViewport((current) => ({
        ...current,
        zoom: Math.max(0.5, Math.min(8, pinchRef.current!.zoom * ratio)),
      }))
      return
    }
    if (tool === 'pan' && lastPointerRef.current) {
      const previous = lastPointerRef.current
      setViewport((current) => ({
        ...current,
        x: current.x + event.clientX - previous.x,
        y: current.y + event.clientY - previous.y,
      }))
      lastPointerRef.current = { x: event.clientX, y: event.clientY }
      return
    }
    const point = pointFor(event)
    if (point && (tool === 'keep' || tool === 'erase')) strokeRef.current.push(point)
  }
  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if ((tool === 'keep' || tool === 'erase') && strokeRef.current.length > 0) {
      onStroke(strokeRef.current, tool)
    }
    strokeRef.current = []
    pointersRef.current.delete(event.pointerId)
    pinchRef.current = null
    lastPointerRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <canvas
      aria-label="背景遮罩编辑画布"
      className="background-mask-canvas"
      data-mask-tool={tool}
      onPointerCancel={handlePointerUp}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={(event) => {
        event.preventDefault()
        setViewport((current) => ({
          ...current,
          zoom: Math.max(0.5, Math.min(8, current.zoom * Math.exp(-event.deltaY * 0.0015))),
        }))
      }}
      ref={canvasRef}
    />
  )
}

function distance(left: Point, right: Point): number {
  return Math.hypot(left.x - right.x, left.y - right.y)
}

export function CropPreview({
  crop,
  fit,
  height,
  onCropChange,
  showGuides,
  sourceImage,
  sourceHeight,
  sourceUrl,
  sourceWidth,
  width,
}: {
  crop: CropTransform
  fit: 'cover' | 'contain'
  height: number
  onCropChange: (crop: CropTransform) => void
  showGuides: boolean
  sourceImage?: PreparedImage
  sourceHeight: number
  sourceUrl: string
  sourceWidth: number
  width: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<CanvasImageSource | null>(null)
  const pointersRef = useRef(new Map<number, Point>())
  const gestureRef = useRef<{ distance: number; zoom: number } | null>(null)
  const lastPointRef = useRef<Point | null>(null)
  const [revision, setRevision] = useState(0)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (sourceImage) {
      const source = document.createElement('canvas')
      source.width = sourceImage.width
      source.height = sourceImage.height
      source.getContext('2d')?.putImageData(imageDataForPrepared(sourceImage), 0, 0)
      imageRef.current = source
      return () => {
        imageRef.current = null
      }
    }
    const image = new Image()
    image.onload = () => {
      imageRef.current = image
      setRevision((value) => value + 1)
    }
    image.src = sourceUrl
    return () => {
      imageRef.current = null
    }
  }, [sourceImage, sourceUrl])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const observer = new ResizeObserver(([entry]) => {
      setCanvasSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (!canvas || !image || canvasSize.width <= 0 || canvasSize.height <= 0) return
    const resolution = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(canvasSize.width * resolution))
    canvas.height = Math.max(1, Math.round(canvasSize.height * resolution))
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, canvas.width, canvas.height)
    if (fit === 'cover') {
      const rect = getCoverCropRect(sourceWidth, sourceHeight, width, height, crop)
      context.drawImage(
        image,
        rect.x * sourceWidth,
        rect.y * sourceHeight,
        rect.width * sourceWidth,
        rect.height * sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      )
    } else {
      const sourceAspect = sourceWidth / sourceHeight
      const targetAspect = width / height
      let drawWidth = canvas.width
      let drawHeight = canvas.height
      if (sourceAspect > targetAspect) drawHeight = drawWidth / sourceAspect
      else drawWidth = drawHeight * sourceAspect
      context.drawImage(
        image,
        (canvas.width - drawWidth) / 2,
        (canvas.height - drawHeight) / 2,
        drawWidth,
        drawHeight,
      )
    }
    if (showGuides) {
      context.save()
      context.strokeStyle = 'rgba(255, 255, 255, 0.82)'
      context.lineWidth = Math.max(1, resolution)
      context.setLineDash([5 * resolution, 4 * resolution])
      for (const fraction of [1 / 3, 1 / 2, 2 / 3]) {
        context.beginPath()
        context.moveTo(canvas.width * fraction, 0)
        context.lineTo(canvas.width * fraction, canvas.height)
        context.stroke()
        context.beginPath()
        context.moveTo(0, canvas.height * fraction)
        context.lineTo(canvas.width, canvas.height * fraction)
        context.stroke()
      }
      context.restore()
    }
  }, [
    canvasSize,
    crop,
    fit,
    height,
    revision,
    showGuides,
    sourceHeight,
    sourceImage,
    sourceWidth,
    width,
  ])

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  const handlePointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (fit !== 'cover') return
    const point = pointFromEvent(event)
    pointersRef.current.set(event.pointerId, point)
    lastPointRef.current = point
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()]
      gestureRef.current = { distance: distance(first, second), zoom: crop.zoom }
    }
  }

  const handlePointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (fit !== 'cover' || !pointersRef.current.has(event.pointerId)) return
    const point = pointFromEvent(event)
    pointersRef.current.set(event.pointerId, point)
    if (pointersRef.current.size === 2 && gestureRef.current) {
      const [first, second] = [...pointersRef.current.values()]
      const nextDistance = distance(first, second)
      onCropChange({
        ...crop,
        zoom: Math.max(
          1,
          Math.min(6, gestureRef.current.zoom * (nextDistance / gestureRef.current.distance)),
        ),
      })
      return
    }
    const previous = lastPointRef.current
    if (!previous) return
    const rect = getCoverCropRect(sourceWidth, sourceHeight, width, height, crop)
    onCropChange({
      ...crop,
      focusX: Math.max(
        0,
        Math.min(
          1,
          crop.focusX - ((point.x - previous.x) / event.currentTarget.clientWidth) * rect.width,
        ),
      ),
      focusY: Math.max(
        0,
        Math.min(
          1,
          crop.focusY - ((point.y - previous.y) / event.currentTarget.clientHeight) * rect.height,
        ),
      ),
    })
    lastPointRef.current = point
  }

  const handlePointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(event.pointerId)
    gestureRef.current = null
    lastPointRef.current = pointersRef.current.values().next().value ?? null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <canvas
      aria-label="原图构图预览"
      className="import-crop-canvas"
      data-composition-guides={showGuides ? 'visible' : 'hidden'}
      data-interactive={fit === 'cover'}
      onPointerCancel={handlePointerUp}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onWheel={(event) => {
        if (fit !== 'cover') return
        event.preventDefault()
        onCropChange({
          ...crop,
          zoom: Math.max(1, Math.min(6, crop.zoom * Math.exp(-event.deltaY * 0.0015))),
        })
      }}
      ref={canvasRef}
    />
  )
}

export function PixelPreview({
  pattern,
  showGrid,
}: {
  pattern: Pattern | null
  showGrid: boolean
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !pattern) return
    canvas.width = pattern.width
    canvas.height = pattern.height
    const context = canvas.getContext('2d')
    if (!context) return
    context.clearRect(0, 0, pattern.width, pattern.height)
    for (let index = 0; index < pattern.cells.length; index += 1) {
      const color = getPaletteColor(pattern.cells[index])
      if (!color) continue
      context.fillStyle = color.hex
      context.fillRect(index % pattern.width, Math.floor(index / pattern.width), 1, 1)
    }
  }, [pattern])
  return (
    <div className="import-pixel-preview">
      <canvas
        aria-label="实时像素预览"
        className="import-pixel-canvas"
        data-pixel-grid={showGrid ? 'visible' : 'hidden'}
        ref={canvasRef}
      />
      {showGrid && pattern ? (
        <span
          aria-hidden="true"
          className="import-pixel-grid"
          data-pixel-grid="visible"
          style={{
            backgroundSize: `${100 / pattern.width}% ${100 / pattern.height}%`,
          }}
        />
      ) : null}
    </div>
  )
}
