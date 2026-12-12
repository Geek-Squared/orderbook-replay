import asyncio
import aiohttp
import json
import os
from websockets.asyncio.client import connect
URL = "wss://stream.binance.com:9443/ws/eurusdt@depth@100ms"
SNAPSHOT_URL = "https://api.binance.com/api/v3/depth?symbol=EURUSDT&limit=1000"
RECORD_PATH = "data/eurusdt.jsonl"

class MirrorBook:
    def __init__(self):
        # {1.086: 511600.0}
        self.bids = {}
        self.asks = {}
        self.last_update_id = 0

async def snapshot(book):
    async with aiohttp.ClientSession() as session:
        async with session.get(SNAPSHOT_URL) as response:
            res = await response.json()
            apply_side(book.bids, res["bids"])
            apply_side(book.asks, res["asks"])
            book.last_update_id = res["lastUpdateId"]
            return res

def record(f, line):
    f.write(json.dumps(line) + "\n")
    f.flush()

async def stream(book=None, on_update=None):
    if book is None:
        book = MirrorBook()
    os.makedirs("data", exist_ok=True)
    with open(RECORD_PATH, "a") as f:
        async with connect(URL) as websocket:
            res = await snapshot(book)
            record(f, {"type": "snapshot", "lastUpdateId": res["lastUpdateId"],
                       "bids": res["bids"], "asks": res["asks"]})
            synced = False
            async for message in websocket:
                data = json.loads(message)
                if data["u"] <= book.last_update_id:
                    continue
                if not synced:
                    if data["U"] > book.last_update_id + 1:
                        raise RuntimeError("missed update, reconnect")
                    synced = True
                handle_message(data, book)
                update = {"type": "update", "E": data["E"], "U": data["U"],
                          "u": data["u"], "b": data["b"], "a": data["a"]}
                record(f, update)
                if on_update is not None:
                    await on_update(update)
                best_bid = max(book.bids)
                best_ask = min(book.asks)
                print(f"bid {best_bid} @ {book.bids[best_bid]} | ask {best_ask} @ {book.asks[best_ask]}")

def apply_side(book_side, levels):
    for price, qty in levels:
        price, qty = float(price), float(qty)
        if qty == 0.0:
            book_side.pop(price, None)
        else:
            book_side[price] = qty

def handle_message(msg, book):
    if msg["u"] <= book.last_update_id:
        return
    apply_side(book.bids, msg["b"])
    apply_side(book.asks, msg["a"])
    book.last_update_id = msg["u"]

async def main():
    await stream()

if __name__ == "__main__":
    asyncio.run(main())