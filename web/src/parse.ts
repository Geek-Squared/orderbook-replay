import type { BookMessage, Level } from "./types"

function isLevelList(value: unknown): value is Level[] {
  return (
    Array.isArray(value) &&
    value.every(
      (level) =>
        Array.isArray(level) &&
        level.length >= 2 &&
        typeof level[0] === "string" &&
        typeof level[1] === "string",
    )
  )
}

// Turns a raw WebSocket text frame into a typed message, or null if it isn't one.
export function parseBookMessage(raw: unknown): BookMessage | null {
  if (typeof raw !== "string") return null
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof data !== "object" || data === null) return null
  const msg = data as Record<string, unknown>

  if (msg.type === "snapshot" && isLevelList(msg.bids) && isLevelList(msg.asks)) {
    return {
      type: "snapshot",
      lastUpdateId: Number(msg.lastUpdateId),
      bids: msg.bids,
      asks: msg.asks,
    }
  }
  if (msg.type === "update" && isLevelList(msg.b) && isLevelList(msg.a)) {
    return {
      type: "update",
      E: Number(msg.E),
      U: Number(msg.U),
      u: Number(msg.u),
      b: msg.b,
      a: msg.a,
    }
  }
  return null
}