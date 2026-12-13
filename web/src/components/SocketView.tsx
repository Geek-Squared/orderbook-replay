import { useState, useEffect, useRef } from 'react'
import { applySide, fillSide, topLevels } from '../book'
import { parseBookMessage } from '../parse'
import type { Book, ConnectionStatus } from '../types'
import BookRow from './BookRow'
import { StatusText, StatusValue, Tables } from './SocketView.styles'
import DepthChart from './DepthChart'

const URL = import.meta.env.VITE_WS_URL || "ws://127.0.0.1:8001/ws"

const RECONNECT_BASE_MS = 1000
const RECONNECT_MAX_MS = 10000

function SocketView() {
  const [book, setBook] = useState<Book>({ bids: {}, asks: {} })
  const [status, setStatus] = useState<ConnectionStatus>("connecting")

  // The live book. Messages edit this directly; React state only gets a copy once per frame.
  const bookRef = useRef<Book>({ bids: {}, asks: {} })
  const frameRef = useRef<number | null>(null)
  // Bumped every time a message changes the book, so the depth chart knows when to redraw.
  const versionRef = useRef(0)

  useEffect(() => {
    let closedByUs = false // true once this effect is cleaned up
    let socket: WebSocket | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null
    let attempt = 0 // failed reconnects in a row, for the backoff

    function schedulePublish() {
      if (frameRef.current !== null) return // a frame is already booked
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null
        const current = bookRef.current
        // New objects, so React sees a change.
        setBook({ bids: { ...current.bids }, asks: { ...current.asks } })
      })
    }

    function connect(isReconnect: boolean) {
      setStatus(isReconnect ? "reconnecting" : "connecting")
      const ws = new WebSocket(URL)
      socket = ws

      ws.addEventListener("open", () => {
        if (closedByUs || socket !== ws) return
        attempt = 0
        setStatus("live")
      })

      ws.addEventListener("message", (event) => {
        if (closedByUs || socket !== ws) return // ignore anything from an old connection
        const msg = parseBookMessage(event.data)
        if (msg === null) return

        if (msg.type === "snapshot") {
          // A snapshot is the whole book: throw away everything from before.
          const fresh: Book = { bids: {}, asks: {} }
          fillSide(fresh.bids, msg.bids)
          fillSide(fresh.asks, msg.asks)
          bookRef.current = fresh
          versionRef.current += 1
        } else {
          applySide(bookRef.current.bids, msg.b)
          applySide(bookRef.current.asks, msg.a)
          versionRef.current += 1
        }
        schedulePublish()
      })

      ws.addEventListener("close", () => {
        if (closedByUs || socket !== ws) return // we closed it ourselves (unmount)
        socket = null
        const delay = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS)
        attempt += 1
        setStatus("reconnecting")
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null
          if (!closedByUs) connect(true)
        }, delay)
      })
    }

    connect(false)

    return () => {
      closedByUs = true
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer)
        reconnectTimer = null
      }
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
      socket?.close()
    }
  }, [])

  const bids = topLevels(book.bids, "desc")
  const asks = topLevels(book.asks, "asc")

  return (
    <div>
      <StatusText>
        Connection:{" "}
        <StatusValue $status={status}>{status}</StatusValue>
      </StatusText>
      <Tables>
        <table>
          <tbody>
            {bids.map(([price, qty]) => (
              <BookRow key={price} price={price} qty={qty} side="bid" />
            ))}
          </tbody>
        </table>
        <table>
          <tbody>
            {asks.map(([price, qty]) => (
              <BookRow key={price} price={price} qty={qty} side="ask" />
            ))}
          </tbody>
        </table>
      </Tables>
      <DepthChart bookRef={bookRef} versionRef={versionRef} />
    </div>
  )
}

export default SocketView