import { useEffect, useRef, type PointerEvent } from 'react'
import { CANVAS_SIZE, ERASER, firstPoints, INKS, PAPER, PEN_WIDTHS, pointCount, type Stroke } from './drawRules'

// The paper for Draw & Guess: DrawPad to draw on, DrawReplay to watch a
// finished drawing appear the way it was made. Both use the same square of
// CANVAS_SIZE units, scaled by CSS, so a drawing looks alike on every phone.

const CANVAS_CLASS = 'block w-full aspect-square rounded-2xl'
// Points closer than this to the last one add nothing you can see.
const MIN_STEP = 5

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Draws one stroke from point index `from` on. A single point is a dot.
function paintStroke(ctx: CanvasRenderingContext2D, stroke: Stroke, from = 0) {
  const { points } = stroke
  ctx.strokeStyle = stroke.ink === ERASER ? PAPER : INKS[stroke.ink].color
  ctx.lineWidth = PEN_WIDTHS[stroke.width]
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(points[from * 2], points[from * 2 + 1])
  if (points.length / 2 - from === 1) ctx.lineTo(points[from * 2], points[from * 2 + 1])
  for (let i = from + 1; i < points.length / 2; i++) ctx.lineTo(points[i * 2], points[i * 2 + 1])
  ctx.stroke()
}

function paint(canvas: HTMLCanvasElement | null, strokes: Stroke[]) {
  const ctx = canvas?.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
  for (const stroke of strokes) paintStroke(ctx, stroke)
}

interface PadProps {
  strokes: Stroke[]
  ink: number
  width: number
  // How many more points fit in this drawing.
  room: number
  onStroke: (stroke: Stroke) => void
}

export function DrawPad({ strokes, ink, width, room, onStroke }: PadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The stroke being drawn, and the finger drawing it: a second finger or a
  // resting palm is ignored.
  const liveRef = useRef<{ id: number; stroke: Stroke } | null>(null)

  useEffect(() => { paint(canvasRef.current, strokes) }, [strokes])

  const spot = (canvas: HTMLCanvasElement, event: { clientX: number; clientY: number }): [number, number] => {
    const box = canvas.getBoundingClientRect()
    const unit = (at: number, size: number) => Math.round(Math.min(1, Math.max(0, at / size)) * CANVAS_SIZE)
    return [unit(event.clientX - box.left, box.width), unit(event.clientY - box.top, box.height)]
  }

  const start = (event: PointerEvent<HTMLCanvasElement>) => {
    if (liveRef.current || event.button !== 0 || room < 1) return
    const canvas = event.currentTarget
    canvas.setPointerCapture(event.pointerId)
    const stroke: Stroke = { ink, width, points: spot(canvas, event) }
    liveRef.current = { id: event.pointerId, stroke }
    const ctx = canvas.getContext('2d')
    if (ctx) paintStroke(ctx, stroke)
  }

  const move = (event: PointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current
    if (!live || live.id !== event.pointerId) return
    const canvas = event.currentTarget
    const { points } = live.stroke
    const from = points.length / 2 - 1
    // The browser bundles fast moves; the points in between keep curves round.
    const bundled = event.nativeEvent.getCoalescedEvents?.() ?? []
    for (const each of bundled.length > 0 ? bundled : [event.nativeEvent]) {
      const [x, y] = spot(canvas, each)
      if (points.length / 2 >= room) break
      if (Math.hypot(x - points[points.length - 2], y - points[points.length - 1]) >= MIN_STEP) points.push(x, y)
    }
    const ctx = canvas.getContext('2d')
    if (ctx && points.length / 2 - 1 > from) paintStroke(ctx, live.stroke, from)
  }

  const end = (event: PointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current
    if (!live || live.id !== event.pointerId) return
    liveRef.current = null
    onStroke(live.stroke)
  }

  return (
    <canvas
      ref={canvasRef}
      width={CANVAS_SIZE}
      height={CANVAS_SIZE}
      role="img"
      aria-label="Your drawing"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className={`${CANVAS_CLASS} touch-none select-none cursor-crosshair`}
    />
  )
}

// Watches the drawing appear stroke by stroke, in two to eight seconds. A
// new `run` plays it again; run 0 shows it finished right away.
export function DrawReplay({ strokes, run, label }: { strokes: Stroke[]; run: number; label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The row is fetched again now and then: the same drawing must not restart.
  const drawing = JSON.stringify(strokes)

  useEffect(() => {
    const shown: Stroke[] = JSON.parse(drawing)
    const total = pointCount(shown)
    if (run === 0 || reducedMotion()) {
      paint(canvasRef.current, shown)
      return
    }
    const duration = Math.min(8000, Math.max(2000, total * 12))
    const startedAt = performance.now()
    let frame = 0
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, (now - startedAt) / duration))
      paint(canvasRef.current, firstPoints(shown, total * part))
      if (part < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => { cancelAnimationFrame(frame) }
  }, [drawing, run])

  return <canvas ref={canvasRef} width={CANVAS_SIZE} height={CANVAS_SIZE} role="img" aria-label={label} className={CANVAS_CLASS} />
}
