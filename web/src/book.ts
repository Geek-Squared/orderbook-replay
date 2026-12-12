import type { Level, Row, Scales, CumRow } from "./types"

const TOP_LEVELS = 10
const SPAN = 0.003

export function fillSide(side: Record<string, string>, levels: Level[]) {
  for (const [price, qty] of levels) {
    side[price] = qty
  }
}

export function applySide(side: Record<string, string>, levels: Level[]) {
  for (const [price, qty] of levels) {
    if (Number(qty) === 0) {
      delete side[price]
    } else {
      side[price] = qty
    }
  }
}

export function topLevels(
  side: Record<string, string>,
  direction: "desc" | "asc",
  count = TOP_LEVELS
): Row[] {
  const sign = direction === "desc" ? -1 : 1
  return Object.entries(side)
    .sort((x, y) => sign * (Number(x[0]) - Number(y[0])))
    .slice(0, count)
}

export function cumulative(rows: Row[]): [string, number][] {
  let runningTotal = 0
  const cumulativeTotal: [string, number] [] = []

  for (const [price, qty] of rows) {
    runningTotal += Number(qty)
    cumulativeTotal.push([price, runningTotal])
  }

  return cumulativeTotal;
}

export function makeScales(
  bids: CumRow[],
  asks: CumRow[],
  width: number,
  height: number
): Scales | null {
  if (bids.length === 0 || asks.length === 0) return null

  const bestBid = Number(bids[0][0])
  const bestAsk = Number(asks[0][0])
  const mid = (bestBid + bestAsk) / 2

  const minPrice = mid * (1 - SPAN)
  const maxPrice = mid * (1 + SPAN)
  // Only levels inside the visible price range count toward the vertical scale,
  // so a big wall off-screen doesn't flatten the chart.
  const visibleBids = bids.filter(([p]) => Number(p) >= minPrice)
  const visibleAsks = asks.filter(([p]) => Number(p) <= maxPrice)
  const maxBidCum = visibleBids.length > 0 ? visibleBids[visibleBids.length - 1][1] : 0
  const maxAskCum = visibleAsks.length > 0 ? visibleAsks[visibleAsks.length - 1][1] : 0
  const maxCum = Math.max(maxBidCum, maxAskCum)
  if (maxCum === 0) return null

  return {
    x: (price) => ((price - minPrice) / (maxPrice - minPrice)) * width,
    y: (cum) => height - (cum / maxCum) * height,
    minPrice,
    maxPrice,
    maxCum,
  }
}

