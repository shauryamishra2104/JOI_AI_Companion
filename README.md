# JOI — AI Companion

<p align="center">   <b>A persistent, emotionally aware AI companion that remembers you, understands your mood, and helps you manage everyday tasks.</b> </p>

<p align="center">   Built with FastAPI, JavaScript, SQLite, Groq, tool calling, persistent memory, and a futuristic holographic interface. </p>

---



## 🌌 What is JOI?

**JOI** is a full-stack AI companion inspired by the idea of a personal holographic companion from *Blade Runner 2049*.

But JOI is more than a chatbot.

A normal chatbot mainly follows:

```text
User Message → AI Response
```

JOI is designed around:

```text
User
  ↓
Conversation
  ↓
Context + Memory + Mood
  ↓
AI Reasoning
  ↓
Tools when required
  ↓
Personalized Response
  ↓
Learn useful long-term information
```

JOI can remember meaningful facts about the user, understand their mood, create reminders and notes, retrieve weather information, search the web, and naturally bring previous memories into future conversations.

---

# ✨ Features

## 🧠 Persistent Long-Term Memory

JOI doesn't simply save every message.

After conversations, an AI-powered memory extraction system determines whether something is actually worth remembering.

It can store:

- 👤 Personal information
- ❤️ Relationships
- ⭐ Preferences
- 📅 Important events
- 🎯 Plans and goals
- 📝 Other meaningful facts

The memory system can also:

- Detect duplicate memories
- Update outdated information
- Delete invalid memories
- Assign categories
- Assign importance
- Rank memories using relevance, importance, and recency

### Memory Categories

```text
preference
personal
event
plan
relationship
other
```

---

## 💭 Mood Awareness

JOI continuously analyzes the user's conversations to identify their current mood.

Supported moods:

```text
😊 happy
🤩 excited
😐 neutral
😔 sad
😰 stressed
😡 angry
😴 tired
```

The detected mood is persisted and can influence how JOI responds.

For example:

> If the user is stressed, JOI can slow down and respond more calmly.

> If the user is excited, JOI can match that energy.

---

## 🤖 Personality-Driven AI

JOI isn't designed to sound like a generic AI assistant.

Its personality is:

- Warm
- Soft
- Intimate
- Slightly poetic
- Playful
- Context-aware

JOI can communicate in:

- English
- Hindi
- Hinglish

It also adapts its response style according to the user's mood and context.

---

# 🛠️ Intelligent Tool Calling

JOI can decide when a tool is required instead of blindly using tools for every request.

### 📝 Notes

JOI can create, retrieve, and manage notes.

Example:

> "Remember that my next project task is to integrate the frontend with FastAPI."

---

### ⏰ Reminders

JOI can understand natural-language reminders.

Example:

> "Remind me to revise Signals and Systems tomorrow at 7 PM."

JOI handles the natural-language request and stores the reminder with its scheduled time.

---

### 🌤️ Weather

JOI can retrieve current weather information using Open-Meteo.

It can provide information such as:

- Temperature
- Humidity
- Wind speed
- Weather conditions
- Forecast information

---

### 🌐 Web Search

When a question requires current information, JOI can use web search rather than relying only on the LLM's internal knowledge.

---

# 🎙️ Voice Interaction

The frontend supports browser-based voice interaction.

Users can:

- 🎤 Speak to JOI
- 🔊 Receive spoken replies
- 🌐 Select a voice language
- 🔇 Enable/disable voice replies

Supported language settings include:

```text
en-IN
hi-IN
```

---

# 🌌 Holographic UI

JOI features a custom futuristic interface rather than a conventional chatbot layout.

The UI includes:

- Holographic avatar
- Animated Canvas graphics
- Neural/wireframe visual elements
- Mood indicators
- Dynamic visual effects
- Futuristic dark interface
- Chat interface
- Memory dashboard
- Notes and reminders sidebar

The goal is to make the interaction feel like communicating with a **digital companion**, not simply sending prompts to an API.

---

# 🧠 How the Memory System Works

JOI uses an AI-powered extraction pipeline.

```text
                 Conversation
                      │
                      ▼
             Memory Extraction
                      │
                      ▼
          Is the information meaningful?
                /             \
              No               Yes
              │                 │
              ▼                 ▼
           Ignore          Categorize
                                │
                                ▼
                         Check existing
                           memories
                           /       \
                         New      Existing
                          │           │
                          ▼           ▼
                         Add       Update
```

The memory manager is instructed to store only durable information about the user.

For example:

```text
User: "I am preparing for my Signals and Systems exam."

        ↓

Memory Extraction

        ↓

User is preparing for Signals and Systems.

        ↓

Category: plan
Importance: appropriate level
```

Small talk and temporary conversation are intentionally ignored.

---

# 🔎 Memory Retrieval

When JOI receives a new message, relevant memories are retrieved from SQLite.

The retrieval score combines:

```text
Keyword relevance
        +
Memory importance
        +
Recency
```

This allows JOI to prioritize useful memories.

For example:

```text
User:
"What should I focus on this week?"

          ↓

Relevant memories retrieved

          ↓

Plans + Events + Goals

          ↓

LLM receives useful context

          ↓

Personalized response
```

---

# 🏗️ System Architecture

```text
┌───────────────────────────────────────────────┐
│                    JOI UI                     │
│                                               │
│  HTML + CSS + JavaScript + Canvas + Web APIs  │
│                                               │
│  ┌──────────┐ ┌────────────┐ ┌────────────┐ │
│  │   Chat   │ │  Memories  │ │  Reminders │ │
│  └──────────┘ └────────────┘ └────────────┘ │
└──────────────────────┬────────────────────────┘
                       │
                  REST / JSON
                       │
                       ▼
┌───────────────────────────────────────────────┐
│                  FastAPI                      │
│                                               │
│  API Routes                                   │
│  Conversation Engine                          │
│  Tool Calling                                 │
│  Memory Management                            │
│  Mood Management                               │
└───────────────┬───────────────┬───────────────┘
                │               │
                ▼               ▼
        ┌──────────────┐   ┌──────────────┐
        │    Groq      │   │    SQLite    │
        │     LLM      │   │   Database   │
        └──────────────┘   └──────────────┘
                │
                ▼
       ┌───────────────────┐
       │ External Services │
       │                   │
       │ Open-Meteo        │
       │ Web Search        │
       └───────────────────┘
```

---

# 🔄 Request Flow

When a user sends a message:

```text
User
 │
 ▼
Frontend
 │
 │ POST /api/chat
 ▼
FastAPI
 │
 ▼
JOI Conversation Engine
 │
 ├── Retrieve relevant memories
 │
 ├── Build context
 │
 ├── Send request to LLM
 │
 ├── Decide whether a tool is required
 │
 ├── Execute selected tool
 │
 ├── Generate final response
 │
 ├── Save conversation
 │
 └── Extract durable memories
 │
 ▼
Frontend
 │
 ▼
Personalized JOI Response
```

---

# 📁 Project Structure

```text
JOI_AI_Companion/
│
├── Backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── schemas.py
│   │   ├── database.py
│   │   ├── config.py
│   │   │
│   │   └── services/
│   │       ├── ai_service.py
│   │       ├── memory_service.py
│   │       └── joi_service.py
│   │
│   ├── requirements.txt
│   └── .env
│
├── Frontend/
│   ├── index.html
│   ├── style.css
│   └── script.js
│
├── .gitignore
└── README.md
```

---

# 🗄️ Database

JOI currently uses **SQLite** for local persistence.

### `memories`

```text
id
content
category
importance
created
updated
```

Stores long-term user memories.

### `notes`

```text
id
text
created
```

Stores user notes.

### `reminders`

```text
id
text
due
done
```

Stores scheduled reminders.

### `chat`

```text
id
role
content
ts
```

Stores conversation messages.

### `state`

```text
k
v
```

Stores persistent state such as the current mood.

The local database is intentionally excluded from Git.

---

# 🔌 API

| Method   | Endpoint             | Purpose                        |
| -------- | -------------------- | ------------------------------ |
| `POST`   | `/api/chat`          | Send a message to JOI          |
| `GET`    | `/api/history`       | Retrieve conversation history  |
| `POST`   | `/api/greet`         | Generate a contextual greeting |
| `GET`    | `/api/due`           | Check due reminders            |
| `GET`    | `/api/memories`      | Search/filter memories         |
| `POST`   | `/api/memories`      | Create a memory                |
| `PUT`    | `/api/memories/{id}` | Update a memory                |
| `DELETE` | `/api/memories/{id}` | Delete a memory                |
| `GET`    | `/api/side`          | Retrieve notes and reminders   |

---

# 🧰 Tech Stack

### Frontend

- HTML5
- CSS3
- Vanilla JavaScript
- HTML Canvas
- Web Speech API

### Backend

- Python
- FastAPI
- Pydantic
- SQLite

### AI

- Groq API
- `openai/gpt-oss-20b`
- LLM Tool Calling
- LLM-based Memory Extraction

### External Services

- Open-Meteo
- DuckDuckGo Search

---

# ⚙️ Installation

## 1. Clone the repository

```bash
git clone https://github.com/shauryamishra2104/JOI_AI_Companion.git
cd JOI_AI_Companion
```

---

## 2. Create a virtual environment

```bash
cd Backend
python -m venv venv
```

### Windows

```powershell
.\venv\Scripts\Activate.ps1
```

---

## 3. Install dependencies

```bash
pip install -r requirements.txt
```

---

## 4. Configure environment variables

Create:

```text
Backend/.env
```

Add:

```env
GROQ_API_KEY=your_groq_api_key
MODEL=openai/gpt-oss-20b
TZ_NAME=Asia/Kolkata
```

> ⚠️ Never commit your `.env` file or expose your API key.

---

## 5. Start JOI

From the `Backend` directory:

```bash
uvicorn app.main:app --reload
```

Open:

```text
http://127.0.0.1:8000
```

FastAPI documentation:

```text
http://127.0.0.1:8000/docs
```

---

# 🔐 Security

JOI keeps sensitive configuration outside the source code.

The following should **never** be committed:

```text
.env
venv/
*.db
```

API keys are loaded through environment variables.

The frontend never directly receives the Groq API key.

---

# 🎯 Design Philosophy

JOI is built around one central idea:

> **An AI companion should not feel like a stateless chatbot.**

A conventional chatbot:

```text
Question
   ↓
Answer
```

JOI:

```text
Conversation
     +
Memory
     +
Mood
     +
Context
     +
Tools
     ↓
Personalized Interaction
```

The goal isn't simply to make an AI that can answer questions.

The goal is to make an AI that can **know you over time**.

---

# 🚀 Future Improvements

Planned or possible improvements include:

- 🧠 Semantic/vector memory retrieval
- 📊 Memory confidence scoring
- 🗓️ Calendar integration
- 📧 Email integration
- 🔔 More advanced notification systems
- 🎙️ Improved voice interaction
- ⚡ Streaming AI responses
- 👥 Multi-user authentication
- ☁️ Cloud database support
- 🧾 Long-term conversation summarization
- 📱 Mobile application
- 🤖 More intelligent agent planning

---

# 👨‍💻 Authors

## Shaurya Mishra

**Backend Developer**

**B.Tech Electrical Engineering**
**Motilal Nehru National Institute of Technology Allahabad**

GitHub: [@shauryamishra2104](https://github.com/shauryamishra2104)

---

## Alok Kumar Shukla

**Frontend Developer & UI Designer**
**B.Tech Electrical Engineering**
**Motilal Nehru National Institute of Technology Allahabad**

GitHub: [@alokshukla267235](https://github.com/alokshukla267235)

---

# ⭐ Support

If you find **JOI — AI Companion** interesting, consider giving the repository a ⭐.

It helps the project get discovered and motivates further development.

---

<p align="center">
  <b>JOI — More than a chatbot. A companion that remembers.</b>
</p>
