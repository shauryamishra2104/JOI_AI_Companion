import os, json , sqlite3,time,datetime as dt
from fastapi import FastAPI
from app.schemas import Chat, MemIn, MemPatch
from app.database import db, rows, run
from app.services.memory_service import mem_add,recall,get_mood,now,TZ
from app.services.ai_service import ask_ai
from app.services.joi_service import say,converse
from app.config import PERSONA
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pathlib import Path

DIR = os.path.dirname(os.path.abspath(__file__))   
FRONTEND = os.path.abspath(os.path.join(DIR, "..", "..", "Frontend"))



app = FastAPI(title="JOI") 

# Serve frontend CSS and JavaScript
app.mount(
    "/static",
    StaticFiles(directory=FRONTEND),
    name="static"
)

# Serve frontend homepage
@app.get("/")
def index():
    return FileResponse(os.path.join(FRONTEND, "index.html"))



# new chat
@app.post("/api/chat")
def chat(res: Chat):
    return converse(res.message)


# history 
@app.get("/api/history")
def history():
    return {
        "messages": rows("SELECT role,content FROM chat ORDER BY id DESC LIMIT 40")[::-1],
        "mood": get_mood()
    }


# proactive check-in greet at open of JOI---
@app.post("/api/greet")
def greet():        #check karta hai we open JOI
    """Proactive check-in when the app opens (at most once per 30 min of silence)."""
    last = rows("SELECT ts FROM chat ORDER BY id DESC LIMIT 1")
    ms = rows("SELECT * FROM memories")
    if not ms or (last and time.time() - last[0]["ts"] < 1800): return {"reply": None}

    pend = [f"{r['text']} at {dt.datetime.fromtimestamp(r['due'], TZ):%a %d %b %H:%M}" for r in rows("SELECT * FROM reminders WHERE done=0 ORDER BY due LIMIT 3")]
    mtxt = "\n".join(f"- {m['content']}" for m in recall("", 15))

    p = (PERSONA + f"\n\nNow: {now():%A %Y-%m-%d %H:%M}. The user just opened the app. Greet them in 1-2 sentences and check in on ONE relevant thing "
         f"(an upcoming event, plan or their wellbeing) from what you know. No tools.\nYou remember:\n{mtxt}\nPending reminders: {pend or 'none'}")
    try:
        text = ask_ai(p,"(user opens the app)")

    except Exception:
        return {"reply": None}

    say("assistant", text)
    return {"reply": text}



@app.get("/api/due")
def due():
    r = rows("SELECT * FROM reminders WHERE done=0 AND due<=? ORDER BY due",time.time())
    out = []
    for x in r:
        run(
            "UPDATE reminders SET done=1 WHERE id=?",
            x["id"]
        )
        msg = f"Love, you asked me to remind you: {x['text']}"
        say("assistant", msg); out.append(msg)

    return out

# memory search 
@app.get("/api/memories")
def mem_list(q: str = "",category: str = "all"):
    ms = rows("SELECT * FROM memories ORDER BY updated DESC")
    if category != "all":
        ms = [m for m in ms if m["category"] == category]
    if q:
        ms = [m for m in ms if q.lower() in m["content"].lower()]
    return ms


#adding new memory
@app.post("/api/memories")
def mem_new(m: MemIn):
    return mem_add(m.content,m.category,m.importance)


# updating existing memory
@app.put("/api/memories/{mid}")
def mem_edit(mid:int, m:MemPatch):
    for f in ("content","category","importance"):
        v = getattr(m,f)
        if v is not None:
            run(
                f"UPDATE memories SET {f}=?, updated=? WHERE id=?",
                v, time.time(), mid
            )
    
    return {"ok":True}


# delete memory
@app.delete("/api/memories/{mid}")
def mem_del(mid: int):
    run("DELETE FROM memories WHERE id=?", mid)
    return {"ok":True}



# side bar 
@app.get("/api/side")
def side():
    return {
        "notes": rows("SELECT id,text FROM NOTES ORDER BY id DESC LIMIT 8"),
        "reminders": [
            {
                "text": r["text"],
                "due": dt.datetime.fromtimestamp(r["due"],TZ).strftime("%a %d %b, %H:%M")
            }
            for r in rows("SELECT * FROM reminders WHERE done=0 ORDER BY due LIMIT 8")
        ]
    }

