import { memo, useRef, useState, type PointerEvent, type ReactNode, type WheelEvent } from 'react'

const clamp = (value: number) => Math.max(0.5, Math.min(3, value))

/** Fit diagrams to the chat bubble while keeping pan and zoom available for dense graphs. */
export const DiagramViewport = memo(function DiagramViewport({ children }: { children: ReactNode }) {
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    drag.current = { x: event.clientX - offset.x, y: event.clientY - offset.y }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y })
  }
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return
    event.preventDefault()
    setZoom(value => clamp(value * (event.deltaY < 0 ? 1.1 : 0.9)))
  }
  const reset = () => { setZoom(1); setOffset({ x: 0, y: 0 }) }

  return <div className="md-diagram-viewport" onWheel={onWheel}>
    <div className="md-diagram-toolbar" role="group" aria-label="图表缩放">
      <button type="button" aria-label="缩小图表" title="缩小" onClick={() => setZoom(value => clamp(value - 0.2))}>−</button>
      <button type="button" aria-label="重置图表大小和位置" title="重置" onClick={reset}>{Math.round(zoom * 100)}%</button>
      <button type="button" aria-label="放大图表" title="放大" onClick={() => setZoom(value => clamp(value + 0.2))}>＋</button>
      <span>按住拖动 · Ctrl/⌘ + 滚轮缩放</span>
    </div>
    <div
      className="md-diagram-canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={() => { drag.current = null }}
      onPointerCancel={() => { drag.current = null }}
      onLostPointerCapture={() => { drag.current = null }}
      style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
    >{children}</div>
  </div>
})
