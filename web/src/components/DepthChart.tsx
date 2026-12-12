import { useEffect, useRef, memo } from "react"
import type { Book } from "../types"
import { render } from "./draw"
import { Canvas } from "./DepthChart.styles"

function DepthChart({
  bookRef,
  versionRef,
}: {
  bookRef: React.RefObject<Book>
  versionRef: React.RefObject<number>
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sizeRef = useRef({ width: 0, height: 0 })
  // Last book version we drew. -1 means "redraw on the next frame".
  const lastVersionRef = useRef(-1)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const measure = () => {
      const dpr = window.devicePixelRatio || 1
      const { width, height } = canvas.getBoundingClientRect()
      if (width === sizeRef.current.width && height === sizeRef.current.height) return

      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      // setTransform replaces the old scale, so resizing never stacks scales.
      canvas.getContext("2d")?.setTransform(dpr, 0, 0, dpr, 0, 0)

      sizeRef.current = { width, height }
      lastVersionRef.current = -1 // the canvas was cleared, so redraw
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d")
    if (!ctx) return

    let frame: number
    const loop = () => {
      // Only redraw when a new message changed the book (or the canvas was resized).
      if (versionRef.current !== lastVersionRef.current) {
        const { width, height } = sizeRef.current
        render(ctx, bookRef.current, width, height)
        lastVersionRef.current = versionRef.current
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)

    return () => cancelAnimationFrame(frame)
  }, [bookRef, versionRef])

  return <Canvas ref={canvasRef} />
}

export default memo(DepthChart)
