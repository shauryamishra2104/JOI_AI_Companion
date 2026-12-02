import os, time,re,json,datetime as dt
from zoneinfo import ZoneInfo
from app.database import run,rows
from app.services.ai_service import ask_ai 

TZ = ZoneInfo(os.getenv("TZ_NAME", "Asia/Kolkata"))
CATS = ["preference", "personal", "event", "plan", "relationship", "other"]

def now(): 
    return dt.datetime.now(TZ)

# find similar word and return set
def tok(s):
    return set(re.findall(r"\w+", s.lower()))

# calculating similarity between a ,b expressions
def sim(a, b):
    A, B = tok(a), tok(b)
    return len(A & B) / max(1, len(A | B))     # (intersection/union)

def get_mood():
    r = rows("SELECT v FROM state WHERE k='mood'")
    return r[0]["v"] if r else "neutral"


# add/update memories
def mem_add(content,category="other",importance=3):
    category = category if category in CATS else "other"
    for m in rows("SELECT * FROM memories"):
        if sim(m["content"],content) > 0.8:
            run("UPDATE memories SET content=?,updated=? WHERE id=?", content, time.time(), m["id"])
            return {"op": "update", "id": m["id"], "content": content}
    
    t = time.time()
    i = run("INSERT INTO memories(content,category,importance,created,updated) VALUES(?,?,?,?,?)",
            content,category,int(importance),t,t)   #initially both time equal
    return {"op":"add","id": i,"content": content}


# we ask query this fxn helps to get top k matched memories
def recall(query, k=30):
    # Relevance = keyword overlap + importance + recency

    ms = rows("SELECT * FROM memories")
    q = tok(query)
    def calculate_score(m):
        common_words = q & tok(m["content"])
        keyword_score = len(common_words) * 2
        importance_score = m["importance"]
        recency_score = m["updated"] / time.time()
        return keyword_score + importance_score + recency_score

    # Step 4: Sort memories by score (highest first)
    ms.sort(key=calculate_score, reverse=True)
    return ms[:k]


EXTRACT = """You are the memory manager of a companion AI. Given existing memories and the latest exchange, output JSON:
    {"mood": one of ["happy","excited","neutral","sad","stressed","angry","tired"], "ops": [...]}
    Each op is one of:
    {"op":"add","content":"..","category":"..","importance":1-5}
    {"op":"update","id":N,"content":"..","category":"..","importance":N}
    {"op":"delete","id":N}
    Rules:
    store only durable, meaningful facts about the USER (preferences, personal details, relationships, events with dates, ongoing plans and goals). 
    Ignore small talk, questions, and anything only the assistant said.
    Write each memory in English as a short third-person sentence ("User ..."), converting relative dates to absolute dates using today's date, even if the user wrote Hindi or Hinglish.
    If new info contradicts or supersedes an existing memory, use update (or delete if no longer true) instead of add. Never duplicate an existing memory. Categories: preference, personal, event, plan, relationship, other. 
    If nothing is worth storing return {"mood":"neutral","ops":[]}. JSON only.
"""

# Understand conversation and extract memories/mood and also add using mem_add
def learn(user,reply):
    ms = rows("SELECT id,content,category,importance FROM memories")
    by_id = {m["id"]: m for m in ms}    #dict
    # prompt = today's date + existing memories wih id + latest conversation
    prompt = (f"Today: {now():%Y-%m-%d (%A)} \n Existing memories:\n" 
              + "\n".join(f"{m['id']}: {m['content']}" for m in ms)
              + f"\n\nUser said: {user}\nAssistant replied: {reply}")
 
    try:
        r = ask_ai(EXTRACT,prompt,temperature=0,response_format={"type": "json_object"})
        d = json.loads(r)     #json ==> python dict
    except Exception:
        return get_mood(),[]
    
    #processing memory operations
    changes = []
    for o in d.get("ops",[]):
        try:
            op, old = o.get("op"), by_id.get(o.get("id"))
            if op == "add" and o.get("content"):
                changes.append(mem_add(o["content"], o.get("category", "other"), o.get("importance", 3)))
            elif op == "update" and old and o.get("content"):
                cat = o.get("category") if o.get("category") in CATS else old["category"]
                run("UPDATE memories SET content=?,category=?,importance=?,updated=? WHERE id=?",
                    o["content"], cat, int(o.get("importance", old["importance"])), time.time(), old["id"])
                changes.append({"op": "update", "id": old["id"], "content": o["content"]})
            elif op == "delete" and old:
                run("DELETE FROM memories WHERE id=?", old["id"])
                changes.append({"op": "delete", "id": old["id"], "content": old["content"]})
        except Exception:
            pass
    mood = d.get("mood", "neutral")
    run("INSERT OR REPLACE INTO state(k,v) VALUES('mood',?)", mood)
    return mood, changes


