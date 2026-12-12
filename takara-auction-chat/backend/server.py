from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from collections import defaultdict
import time

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

rooms: dict[str, list[dict]] = defaultdict(list)
room_activity: dict[str, float] = {}
last_post_time: dict[str, float] = {}

class ChatMessage(BaseModel):
    id: str = Field(default="", max_length=40)
    user: str = Field(..., min_length=1, max_length=32)
    text: str = Field(..., min_length=1, max_length=160)
    type: str = Field(default="chat", pattern="^(chat|bluff|system)$")
    color: str = Field(default="#60a5fa", max_length=20)

def cleanup_old_rooms():
    now = time.time()
    expired = [rid for rid, ts in room_activity.items() if now - ts > 7200]
    for rid in expired:
        rooms.pop(rid, None)
        room_activity.pop(rid, None)

@app.get("/")
def health_check():
    return {"status": "online", "active_rooms": len(rooms)}

@app.get("/messages/{auction_id}")
def get_messages(auction_id: str, since: int = 0):
    msgs = rooms[auction_id]
    return {"messages": msgs[since:], "total": len(msgs)}

@app.post("/messages/{auction_id}")
def post_message(auction_id: str, msg: ChatMessage):
    now = time.time()
    if now - last_post_time.get(msg.user, 0) < 1.5:
        raise HTTPException(status_code=429, detail="Slow down!")

    last_post_time[msg.user] = now
    room_activity[auction_id] = now
    cleanup_old_rooms()

    rooms[auction_id].append(msg.model_dump())
    return {"ok": True}

