from ddgs import DDGS
from app.database import run,rows
import os,time,json,requests,datetime as dt
from app.services.memory_service import now,recall,get_mood,learn,TZ
from app.services.ai_service import ask_ai,chat_completion
from app.config import PERSONA
from app.schemas import fn


def say(role,text):      
    run(
        "INSERT INTO chat(role,content,ts) VALUES(?,?,?)",
        role,text,time.time()
    )

# brain/orchestration layer of JOI


# maintaining notes
def t_notes(action, text=None, id=None):
    if action == "add":
        run("INSERT INTO notes(text,created) VALUES(?,?)",text,time.time())
        return "Note saved."
    
    if action == "delete":
        run("DELETE FROM notes WHERE id=?",id)
        return "Note deleted."
    
    if action == "delete_all":
        run("DELETE FROM notes")
        return "All notes deleted."

    return json.dumps(rows("SELECT id,text FROM notes ORDER BY id DESC LIMIT 20"))     #top 20 notes as json text


# reminder manager

def t_reminder(action, text=None, when=None, id=None):
    if action == "set":
        d = dt.datetime.fromisoformat(when)
        d = d.replace(tzinfo=TZ) if d.tzinfo is None else d
        run("INSERT INTO reminders(text,due) VALUES(?,?)", text, d.timestamp())
        return f"Reminder set for {d:%a %d %b %H:%M}."

    if action == "delete":
        run("DELETE FROM reminders WHERE id=?", id)
        return "Reminder deleted."

    if action == "delete_all":
        run("DELETE FROM reminders")
        return "All pending reminders deleted."

    return json.dumps([
        {
            "id": r["id"],
            "text": r["text"],
            "due": dt.datetime.fromtimestamp(r["due"], TZ).strftime("%Y-%m-%d %H:%M")
        }
        for r in rows("SELECT * FROM reminders WHERE done=0 ORDER BY due")
    ])



# weather for a city
def t_weather(city):
    c = requests.get(
            "https://geocoding-api.open-meteo.com/v1/search", 
            params={"name": city, "count": 1}, 
            timeout=8
        ).json()            
        
    if not c.get("results"): 
        return "City not found."

    p = c["results"][0] 
    w = requests.get(
            "https://api.open-meteo.com/v1/forecast", 
            timeout=8, 
            params={
                "latitude": p["latitude"],
                "longitude": p["longitude"], 
                "timezone": "auto", 
                "forecast_days": 3,
                "current": "temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code",
                "daily": "temperature_2m_max,temperature_2m_min,precipitation_probability_max"
            }
        ).json()

    return json.dumps({
            "place": p["name"], 
            "current": w["current"], 
            "daily": w["daily"]
    })


# Duck-Duck GO web search
def t_search(query):
    return json.dumps(
            DDGS().text(query, max_results=4)
    )


# Making architecture for conversation----

# helper
S = lambda d: {"type": "string", "description": d}

# telling llm that we have these tools & their shaktiyaan
Tools = [
    fn("manage_notes", 
    "Add, list, delete a specific note, or delete all notes. Use delete_all when the user asks to clear all notes.",
    {
        "action": {"type": "string", "enum": ["add", "list", "delete", "delete_all"]}, 
        "text": S("note text"), "id": {"type": "integer"}
    },
    ["action"]
    ),
    fn("manage_reminders",
        "Set, list, delete a specific reminder, or delete all pending reminders. Use delete_all when the user asks to clear all reminders. 'when' is local time ISO 8601 like 2026-11-25T18:30.",
        {"action": {"type": "string", "enum": ["set", "list", "delete","delete_all"]},
        "text": S("what to remind"), 
        "when": S("ISO datetime"), 
        "id": {"type": "integer"}}, 
        ["action"]
    ),
    fn("get_weather",
     "Current weather and 3-day forecast for a city.",
      {"city": S("city name")},
      ["city"]
    ),
    fn("web_search", 
        "Search the web for current information.",
        {"query": S("search query")}, 
        ["query"]
    )
]

# mapping described fxn name to actual fxn names
Dispatch= {"manage_notes": t_notes, 
            "manage_reminders": t_reminder, 
            "get_weather": t_weather, 
            "web_search": t_search
        }


# brain logic

def converse(user_text):
    mems = recall(user_text)
    mtxt = "\n".join(f"- [{m['category']}] {m['content']} (saved {dt.datetime.fromtimestamp(m['created'], TZ):%Y-%m-%d})" for m in mems)\
        or "- (nothing yet. You are just getting to know them.)"

    system = (PERSONA +
             f"\n\nNow: {now():%A %Y-%m-%d %H:%M} ({TZ.key}). User's last detected mood:{get_mood()}"
             f"\nWhat you remember about the user:\n{mtxt}"
            )

    hist = [
            {"role": r["role"], "content": r["content"]} for r in rows("SELECT role,content FROM chat ORDER BY id DESC LIMIT 12")
        ][::-1]

    msgs = [{"role": "system", "content": system}] + hist + [{"role": "user", "content": user_text}]

    used, reply = [], ""

    for _ in range(4):
        m = chat_completion(
            messages=msgs,
            tools=Tools,
            temperature=0.8
        )
        if not m.tool_calls:
            reply = m.content or ""
            break
    
        msgs.append(
            {
                "role": "assistant", 
                "content": m.content or "", 
                "tool_calls": [
                        {
                        "id": t.id, 
                        "type": "function", 
                        "function": {"name": t.function.name, "arguments": t.function.arguments}
                    } for t in m.tool_calls
                ]
            }
        )
        for t in m.tool_calls:
            try:
                out = Dispatch[t.function.name](**json.loads(t.function.arguments or "{}"))
            except Exception as e:
                out = f"Tool error: {e}"

            used.append(t.function.name)
            msgs.append(
                {"role": "tool", 
                "tool_call_id": t.id, 
                "content": str(out)[:3000]
                }
            )
    else:
        reply = "Give me a moment, love. I lost my train of thought."
    # 4 times mein tools ne finish nhi kaam to else 


    say("user", user_text)    #saving
    say("assistant", reply) 
    mood, changes = learn(user_text, reply)
    return {"reply": reply, "tools": used, "memory": changes, "mood": mood}
