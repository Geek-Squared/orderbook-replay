import asyncio
import json
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from feed import binance

# MODE=live (default) streams Binance; MODE=replay replays a recorded JSONL file per client.
MODE = os.getenv("MODE", "live").lower()
REPLAY_PATH = os.getenv("REPLAY_PATH", "data/eurusdt.jsonl")
SPEED = float(os.getenv("SPEED", "1.0"))  # replay speed multiplier
QUEUE_SIZE = 1000  # per-client backlog before we treat the client as too slow
RECONNECT_DELAY = 2  # seconds to wait before restarting the Binance feed


class Hub:
    """Live mode: the shared book plus one outgoing queue per connected client."""

    def __init__(self):
        self.book = binance.MirrorBook()
        self.clients = {}  # queue -> websocket

    def snapshot_message(self):
        # Same shape as the snapshot line in the JSONL, best prices first.
        bids = sorted(self.book.bids.items(), reverse=True)
        asks = sorted(self.book.asks.items())
        return {
            "type": "snapshot",
            "lastUpdateId": self.book.last_update_id,
            "bids": [[str(price), str(qty)] for price, qty in bids],
            "asks": [[str(price), str(qty)] for price, qty in asks],
        }

    async def broadcast(self, update):
        # Called by the feed after each applied update. Never waits on a client.
        slow = []
        for queue in self.clients:
            try:
                queue.put_nowait(update)
            except asyncio.QueueFull:
                slow.append(queue)  # slow consumer: drop it instead of blocking the feed
        for queue in slow:
            websocket = self.clients.pop(queue)
            asyncio.create_task(close_quietly(websocket))


hub = Hub()


async def close_quietly(websocket):
    try:
        await websocket.close(code=1013)  # 1013 = try again later
    except Exception:
        pass


async def writer(websocket, queue):
    # Sends whatever is on this client's queue, in order.
    while True:
        message = await queue.get()
        await websocket.send_json(message)


async def run_live():
    while True:
        try:
            await binance.stream(hub.book, on_update=hub.broadcast)
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # e.g. RuntimeError("missed update, reconnect") or network errors
            print(f"live feed stopped: {exc!r}; restarting in {RECONNECT_DELAY}s")
            await asyncio.sleep(RECONNECT_DELAY)


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(run_live()) if MODE == "live" else None
    yield
    if task is not None:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


app = FastAPI(lifespan=lifespan)


@app.get("/health")
async def health():
    return {"status": "ok"}


def read_replay(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


async def replay(websocket):
    # Per client: send the recorded snapshot, then each update at recorded pace / SPEED.
    lines = read_replay(REPLAY_PATH)
    prev_e = None
    for line in lines:
        if line["type"] == "snapshot":
            prev_e = None  # a new recording session starts here: send it straight away
        else:
            if prev_e is not None:
                delay = (line["E"] - prev_e) / 1000 / SPEED
                if delay > 0:
                    await asyncio.sleep(delay)
            prev_e = line["E"]
        await websocket.send_json(line)


@app.websocket("/ws")
async def ws_endpoint(websocket: WebSocket):
    await websocket.accept()

    if MODE == "replay":
        try:
            await replay(websocket)
        except WebSocketDisconnect:
            pass
        return

    # Live: snapshot goes on the queue first, then the client is registered.
    # There is no await in between, so no broadcast can slip in ahead of the snapshot.
    queue = asyncio.Queue(maxsize=QUEUE_SIZE)
    queue.put_nowait(hub.snapshot_message())
    hub.clients[queue] = websocket
    send_task = asyncio.create_task(writer(websocket, queue))
    try:
        while True:
            await websocket.receive_text()  # we ignore what clients send; this detects disconnects
    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.pop(queue, None)
        send_task.cancel()