import { cumulative, topLevels, makeScales } from "../book"
import type { CumRow, Scales, Book } from "../types"

function drawSide(
  ctx: CanvasRenderingContext2D,
  levels: CumRow[],
  s: Scales,
  height: number,
  color: string
) {
  if (levels.length === 0) return

  ctx.beginPath()
  ctx.moveTo(s.x(Number(levels[0][0])), height)

  let prevY = height
  for (const [price, cum] of levels) {
    const x = s.x(Number(price))
    const y = s.y(cum)
    ctx.lineTo(x, prevY)
    ctx.lineTo(x, y)
    prevY = y
  }

  ctx.lineTo(s.x(Number(levels[levels.length - 1][0])), height)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
}

export function render(
  ctx: CanvasRenderingContext2D,
  book: Book,
  width: number,
  height: number
) {
  const bids = cumulative(topLevels(book.bids, "desc", 100))
  const asks = cumulative(topLevels(book.asks, "asc", 100))

  const s = makeScales(bids, asks, width, height)
  ctx.clearRect(0, 0, width, height)
  if (!s) return

  drawSide(ctx, bids, s, height, "rgba(99,153,34,0.35)")
  drawSide(ctx, asks, s, height, "rgba(226,75,74,0.35)")
}