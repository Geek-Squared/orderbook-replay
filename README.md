# orderbook-replay

A live mirror of the Binance **EUR/USDT** level-2 order book, a deterministic recorder and replay of that book, and a React + TypeScript viewer that shows the top of book and a cumulative depth chart.

**Live Demo:** [orderbook-replay.vercel.app](https://orderbook-replay.vercel.app)

![Order book replay demo](docs/demo.gif)

- **Feed** (`feed/binance.py`): syncs a REST depth snapshot with the `eurusdt@depth@100ms` diff stream into an in-memory `MirrorBook`, and records every snapshot and applied update to JSONL.
- **Server** (`server/app.py`): a FastAPI WebSocket server at `/ws`. In `live` mode it fans the feed out to every connected client; in `replay` mode it plays a recorded JSONL file back to each client at the recorded pace.
- **Viewer** (`web/`): React 19 + TypeScript (Vite) with styled-components. It shows a connection status line, a 10-level bid/ask ladder, and a Canvas depth chart.

## Architecture

```mermaid
flowchart LR
    REST["Binance REST<br/>depth snapshot (limit 1000)"] --> MB
    WS["Binance WS<br/>eurusdt@depth@100ms"] --> MB["MirrorBook<br/>(bids, asks, last_update_id)"]
    MB -- "snapshot + applied updates" --> JSONL[("data/eurusdt.jsonl")]
    MB -- "on_update" --> HUB["FastAPI Hub<br/>one bounded asyncio.Queue per client"]
    HUB -- "snapshot, then updates" --> UI
    JSONL -- "MODE=replay, paced by E / SPEED" --> UI["React + TypeScript viewer"]
    UI --> LADDER["HTML ladder<br/>top 10 bids / asks"]
    UI --> CANVAS["Canvas depth chart<br/>cumulative, mid-centered"]
```

```
Binance REST snapshot ─┐
                       ├─> MirrorBook ─┬─> data/eurusdt.jsonl ──(replay)──┐
Binance WS diffs ──────┘               │                                 │
                                       └─> FastAPI Hub (per-client queues) ─┴─> React/TS viewer ─┬─> ladder
                                                                                                 └─> Canvas depth chart
```

## Design decisions and trade-offs

### Snapshot and diff synchronisation (feed)

The feed opens the diff stream first, then fetches the REST snapshot, following Binance's documented procedure:

1. Events whose final update ID `u` is `<= lastUpdateId` from the snapshot are older than the snapshot and are dropped.
2. The first event that is applied must overlap the snapshot: if its first update ID `U` is `> lastUpdateId + 1`, updates were missed between the snapshot and the stream. The feed raises `RuntimeError("missed update, reconnect")`, and in live mode the server restarts the feed after `RECONNECT_DELAY` (2 s) with a fresh snapshot.
3. Each applied level is written as an absolute quantity. A quantity of `0` deletes the price level.

Prices are stored as `float` keys. For EUR/USDT tick sizes this is fine in practice, but a production feed would key levels by integer ticks or `Decimal` to avoid floating-point key drift.

### Per-client bounded queues (server, live mode)

- Each client gets its own `asyncio.Queue(maxsize=1000)`. A dedicated writer task drains that queue to the socket, so a slow client only backs up its own queue.
- On connect, the current snapshot is put on the client's queue and the client is registered with the hub, with **no `await` between the two steps**. Because the event loop cannot switch tasks in between, no broadcast can be queued ahead of the snapshot.
- `broadcast` uses `put_nowait` and never waits on a client. If a client's queue is full, that client is removed from the hub and its socket is closed with code **1013 (Try Again Later)**. One slow consumer is dropped rather than applying backpressure to the feed or to other clients.
- Trade-off: an evicted client loses its stream and has to reconnect, which is the intended outcome. It reconnects and receives a fresh snapshot.

### Deterministic JSONL replay (server, replay mode)

- The recorder writes one JSON object per line: the snapshot (`type: "snapshot"`) and each applied update (`type: "update"` with `E`, `U`, `u`, `b`, `a`). Each line is flushed as it is written.
- Replay sends each client the same sequence in the same order. The delay between consecutive updates is `(E - prev_E) / 1000 / SPEED`, using the exchange event timestamps `E`, so the recording plays back at its original pace, or faster or slower with `SPEED`.
- A recording file can contain several sessions, because the recorder appends. Each `snapshot` line marks a new session: it is sent immediately and resets the timing, so replay never waits out the gap between two recording sessions.
- The whole file is read into memory before replay starts. That is simple and fine for short recordings, but long recordings would need streaming reads.

### Rendering architecture (viewer)

- **Mutable book, one React commit per frame.** Incoming messages update a `bookRef` directly. A single `requestAnimationFrame` callback then copies the book into React state, so a burst of messages within one frame results in one render.
- **Validated messages.** `parseBookMessage` checks the shape of each frame and returns `null` for anything malformed, so bad input is ignored rather than corrupting the book.
- **Ladder.** The top 10 bids and asks are rendered as HTML table rows. Each `BookRow` is wrapped in `React.memo` and keyed by price, so only rows whose price or quantity changed re-render.
- **Depth chart.** A `memo`ised `<canvas>` receives `bookRef`, so it draws without causing React renders. It computes cumulative depth for up to 100 levels per side and centres the x-axis on the mid price with a fixed span of +/-0.3%, so distant outlier levels don't squash the visible range. The backing store is scaled by `devicePixelRatio` for sharp lines on high-DPI screens.
- **Reconnects.** If the socket closes, the viewer reconnects with exponential backoff (1 s doubling up to 10 s) and shows `connecting`, `live` or `reconnecting`. Every new connection starts with a server snapshot, and a snapshot **replaces** the local book instead of merging into it, so levels left over from before a disconnect cannot linger. Messages from an old socket are ignored.

## Running locally

Requirements: Python 3.12+, Node.js 20+. Run the Python commands from the repository root so `feed` and `server` import correctly. `data/` is gitignored, so record your own session before using replay mode.

### 1. Python environment

PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

bash (macOS/Linux):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Record a session (optional, needed for replay)

```bash
python -m feed.binance
```

This prints the best bid and ask and appends snapshots and updates to `data/eurusdt.jsonl`. Stop it with Ctrl+C. Live mode of the server also records while it runs.

### 3. Start the server on port 8001

Live (default):

```bash
uvicorn server.app:app --port 8001
```

Replay, PowerShell:

```powershell
$env:MODE = "replay"
$env:SPEED = "2"        # optional, default 1.0
$env:REPLAY_PATH = "data/eurusdt.jsonl"   # optional, this is the default
uvicorn server.app:app --port 8001
```

Replay, bash:

```bash
MODE=replay SPEED=2 uvicorn server.app:app --port 8001
```

### 4. Start the viewer

```bash
cd web
npm install
npm run dev
```

Open the URL Vite prints (usually http://localhost:5173) and click **Show Info**. The viewer connects to `ws://127.0.0.1:8001/ws`.

Other scripts in `web/`: `npm run build` (type-check and production build) and `npm run lint`.

## Configuration

| Variable | Default | Used by | Meaning |
| --- | --- | --- | --- |
| `MODE` | `live` | server | `live` streams Binance; `replay` plays back a JSONL recording |
| `REPLAY_PATH` | `data/eurusdt.jsonl` | server (replay) | Recording to replay |
| `SPEED` | `1.0` | server (replay) | Replay speed multiplier |

## Repository layout

```
feed/binance.py          MirrorBook, snapshot + diff sync, JSONL recorder
server/app.py            FastAPI WebSocket server: live hub and per-client replay
web/src/book.ts          Book helpers: apply updates, top levels, cumulative depth, chart scales
web/src/parse.ts         Runtime validation of server messages
web/src/components/      SocketView (socket, ladder, reconnects), BookRow, DepthChart, draw
data/eurusdt.jsonl       Recordings (created at runtime, gitignored)
```
