import asyncio
import aiohttp
import json
from websockets.asyncio.client import connect

URL = "wss://stream.binance.com:9443/ws/eurusdt@depth@100ms"
SNAPSHOT_URL = "https://api.binance.com/api/v3/depth?symbol=EURUSDT&limit=1000"

# {1.086: 511600}
bids = {}
asks = {}

async def snapshot():
    async with aiohttp.ClientSession() as session:
        async with session.get(SNAPSHOT_URL) as response:
            res = await response.json()
            
            for bid in res["bids"]:
                bids[bid[0]] = bid[1]
                
            for ask in res["asks"]:
                asks[ask[0]] = ask[1]
                
            last_id = res["lastUpdateId"]
            
        return bids, asks, last_id

async def stream():
    async with connect(URL) as websocket:
        bids, asks, last_id = await snapshot()
        synced = False
        async for message in websocket:
            data = json.loads(message)
            if data["u"] <= last_id:
                continue
            if not synced:
                if data["U"] > last_id + 1:
                    raise RuntimeError("missed update, reconnect")
                synced = True
            handle_message(data, bids, asks, last_id)
            best_bid = max(bids, key=float)
            best_ask = min(asks, key=float)
            print(f"bid {best_bid} @ {bids[best_bid]} | ask {best_ask} @ {asks[best_ask]}")

def apply_side(book_side, levels):
    
    for price, qty in levels:
        if float(qty) == 0:
            book_side.pop(price, None)
        else:
            book_side[price] = qty
            
def handle_message(msg, bids, asks, last_update_id):
    if msg["u"] <= last_update_id:
        return
    
    apply_side(bids, msg["b"])
    apply_side(asks, msg["a"])

async def main():
    await stream()

if __name__ == "__main__":
    asyncio.run(main())