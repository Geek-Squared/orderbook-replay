export type Level = [string, string] // [price, qty]
export type Book = { bids: Record<string, string>; asks: Record<string, string> }
export type Row = [string, string] // [price, qty], in display order
export type ConnectionStatus = "connecting" | "live" | "reconnecting"
export type CumRow = [string, number]
export type Scales = {
  x: (price: number) => number
  y: (cum: number) => number
  minPrice: number
  maxPrice: number
  maxCum: number
}


// Messages from the server, told apart by `type`.
export type SnapshotMessage = { type: "snapshot"; lastUpdateId: number; bids: Level[]; asks: Level[] }
export type UpdateMessage = { type: "update"; E: number; U: number; u: number; b: Level[]; a: Level[] }
export type BookMessage = SnapshotMessage | UpdateMessage