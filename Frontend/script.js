(() => {
  "use strict";

  const CATEGORIES = ["preference", "personal", "event", "plan", "relationship", "other"];
  const MOODS = ["happy", "excited", "neutral", "sad", "stressed", "angry", "tired"];
  const DUE_POLL_MS = 15000;

  const MOOD_RGB = {
    neutral: [0, 200, 255],
    happy: [16, 232, 165],
    excited: [251, 191, 36],
    sad: [77, 136, 255],
    stressed: [255, 143, 51],
    angry: [255, 75, 92],
    tired: [157, 123, 255],
  };

  const state = {
    apiBase: resolveApiBase(),
    mood: "neutral",
    isLoading: false,
    isSpeaking: false,
    isListening: false,
    voiceReplies: localStorage.getItem("joi_voice_replies") === "true",
    voiceLang: localStorage.getItem("joi_voice_lang") === "hi-IN" ? "hi-IN" : "en-IN",
    searchQuery: "",
    activeCategory: "all",
    memories: [],
    editingMemoryId: null,
    isPollingDue: false,
    recognition: null,
    micBaseText: "",
    voices: [],
    serverDownShown: false,
  };

  const dom = {
    voiceLang: document.getElementById("voiceLang"),
    voiceRepliesToggle: document.getElementById("voiceRepliesToggle"),

    holoCanvas: document.getElementById("holoCanvas"),
    moodLabel: document.getElementById("moodLabel"),
    remindersList: document.getElementById("remindersList"),
    notesList: document.getElementById("notesList"),

    chatMessages: document.getElementById("chatMessages"),
    chatForm: document.getElementById("chatForm"),
    chatInput: document.getElementById("chatInput"),
    micBtn: document.getElementById("micBtn"),
    micBtnLabel: document.getElementById("micBtnLabel"),
    sendBtn: document.getElementById("sendBtn"),

    memoryCount: document.getElementById("memoryCount"),
    memorySearch: document.getElementById("memorySearch"),
    categoryChips: document.getElementById("categoryChips"),
    memoryList: document.getElementById("memoryList"),
    addMemoryForm: document.getElementById("addMemoryForm"),
    addMemoryInput: document.getElementById("addMemoryInput"),
    addMemoryCategory: document.getElementById("addMemoryCategory"),
    addMemoryImportance: document.getElementById("addMemoryImportance"),
  };

  // =========================================================
  // API Helper (JSON + Content-Type: application/json)
  // =========================================================
  function resolveApiBase() {
    const params = new URLSearchParams(window.location.search);
    const queryApi = params.get("api");
    if (queryApi) {
      return queryApi.trim().replace(/\/+$/, "");
    }
    if (typeof window.JOI_API_BASE === "string" && window.JOI_API_BASE.trim()) {
      return window.JOI_API_BASE.trim().replace(/\/+$/, "");
    }
    return window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";
  }

  async function apiFetch(path, options = {}) {
    const { method = "GET", body } = options;
    const headers = { Accept: "application/json" };
    const config = { method, headers };

    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
      config.body = typeof body === "string" ? body : JSON.stringify(body);
    } else if (method === "POST" || method === "PUT" || method === "PATCH") {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(`${state.apiBase}${path}`, config);

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const text = await res.text();
        if (text) {
          try {
            const parsed = JSON.parse(text);
            msg = parsed.detail || parsed.error || parsed.message || msg;
          } catch {
            msg = text;
          }
        }
      } catch {
        // Ignore read error
      }
      throw new Error(msg);
    }

    if (res.status === 204) return null;
    const raw = await res.text();
    return raw ? JSON.parse(raw) : null;
  }

  function formatDateTime(value) {
    if (!value) return "";
    const date = new Date(typeof value === "number" && value < 1e12 ? value * 1000 : value);
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  // =========================================================
  // Mood
  // =========================================================
  function setMood(mood) {
    const normalized = typeof mood === "string" ? mood.trim().toLowerCase() : "";
    const valid = MOODS.includes(normalized) ? normalized : "neutral";
    state.mood = valid;
    document.documentElement.dataset.mood = valid;
    dom.moodLabel.textContent = valid;
  }

  // =========================================================
  // Chat (Steps 1, 2, 4, 7a)
  // =========================================================
  function scrollChatToBottom() {
    dom.chatMessages.scrollTop = dom.chatMessages.scrollHeight;
  }

  function formatMemoryLabel(mem) {
    if (!mem || typeof mem !== "object") return "";
    const op = String(mem.op || "add").toLowerCase();
    const text = mem.content != null && mem.content !== "" ? String(mem.content) : `#${mem.id ?? ""}`;
    if (op === "delete") return `forgotten: ${text}`;
    if (op === "update") return `remembered (updated): ${text}`;
    return `remembered: ${text}`;
  }

  function appendMessage({ role, content, tools = [], memory = [] }) {
    const normalizedRole = role === "user" ? "user" : "assistant";
    const row = document.createElement("div");
    row.className = `msg-row ${normalizedRole}`;

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";
    bubble.textContent = content ?? "";
    row.appendChild(bubble);

    const hasTools = Array.isArray(tools) && tools.length > 0;
    const hasMemory = Array.isArray(memory) && memory.length > 0;

    if (normalizedRole === "assistant" && (hasTools || hasMemory)) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";

      if (hasTools) {
        tools.forEach((toolName) => {
          if (!toolName) return;
          const tag = document.createElement("span");
          tag.className = "meta-tag tool";
          tag.textContent = `used ${toolName}`;
          meta.appendChild(tag);
        });
      }

      if (hasMemory) {
        memory.forEach((memItem) => {
          const label = formatMemoryLabel(memItem);
          if (!label) return;
          const isDel = String(memItem?.op || "").toLowerCase() === "delete";
          const tag = document.createElement("span");
          tag.className = `meta-tag ${isDel ? "memory-delete" : "memory"}`;
          tag.textContent = label;
          meta.appendChild(tag);
        });
      }

      if (meta.childElementCount > 0) {
        row.appendChild(meta);
      }
    }

    dom.chatMessages.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  function appendLoadingBubble() {
    const row = document.createElement("div");
    row.className = "msg-row assistant loading";

    const bubble = document.createElement("div");
    bubble.className = "msg-bubble";
    bubble.textContent = "...";

    row.appendChild(bubble);
    dom.chatMessages.appendChild(row);
    scrollChatToBottom();
    return row;
  }

  async function sendChatMessage(rawText) {
    const message = rawText.trim();
    if (!message || state.isLoading) return;

    if (state.isListening && state.recognition) {
      state.micBaseText = "";
      try {
        state.recognition.abort();
      } catch {
        // Ignore abort error
      }
      resetMicUI();
    }

    state.isLoading = true;
    dom.sendBtn.disabled = true;

    appendMessage({ role: "user", content: message });
    dom.chatInput.value = "";

    const loadingRow = appendLoadingBubble();

    try {
      const data = await apiFetch("/api/chat", {
        method: "POST",
        body: { message },
      });

      loadingRow.remove();

      const reply = data && typeof data.reply === "string" ? data.reply : "";
      const tools = Array.isArray(data?.tools) ? data.tools : [];
      const memory = Array.isArray(data?.memory) ? data.memory : [];

      if (data?.mood) {
        setMood(data.mood);
      }

      appendMessage({
        role: "assistant",
        content: reply,
        tools,
        memory,
      });

      if (state.voiceReplies && reply) {
        speakText(reply);
      }

      if (memory.length > 0 || tools.length > 0) {
        loadMemories();
        loadSide();
      }
    } catch (err) {
      loadingRow.remove();
      const msg =
        err instanceof TypeError
          ? "Backend server is not reachable."
          : `Error: ${err.message}`;
      appendMessage({ role: "assistant", content: msg });
    } finally {
      state.isLoading = false;
      dom.sendBtn.disabled = false;
      dom.chatInput.focus();
    }
  }

  async function syncInitialSession() {
    dom.chatMessages.innerHTML = "";
    try {
      const data = await apiFetch("/api/history");
      if (data?.mood) {
        setMood(data.mood);
      }
      state.serverDownShown = false;
      return true;
    } catch {
      if (!state.serverDownShown) {
        state.serverDownShown = true;
        appendMessage({
          role: "assistant",
          content: "Backend server is not reachable.",
        });
      }
      return false;
    }
  }

  async function callGreetOnce() {
    try {
      const data = await apiFetch("/api/greet", { method: "POST" });
      if (data && typeof data.reply === "string" && data.reply.trim() !== "") {
        appendMessage({ role: "assistant", content: data.reply });
        if (state.voiceReplies) {
          speakText(data.reply);
        }
      }
    } catch {
      // Optional startup greeting
    }
  }

  async function pollDue() {
    if (state.isPollingDue) return;
    state.isPollingDue = true;
    try {
      const items = await apiFetch("/api/due");
      if (Array.isArray(items) && items.length > 0) {
        let added = false;
        items.forEach((text) => {
          if (typeof text === "string" && text.trim() !== "") {
            added = true;
            appendMessage({ role: "assistant", content: text });
            if (state.voiceReplies) {
              speakText(text);
            }
          }
        });
        if (added) {
          loadSide();
        }
      }
    } catch {
      // Silent poll
    } finally {
      state.isPollingDue = false;
    }
  }

  // =========================================================
  // Memory Dashboard (Steps 3 & 5)
  // =========================================================
  async function loadMemories() {
    const params = new URLSearchParams();
    params.set("q", state.searchQuery);
    params.set("category", state.activeCategory);

    try {
      const items = await apiFetch(`/api/memories?${params.toString()}`);
      state.memories = Array.isArray(items) ? items : [];
      renderMemories();
    } catch {
      state.memories = [];
      renderMemories();
    }
  }

  function createCategorySelect(selected) {
    const select = document.createElement("select");
    select.className = "memory-cat-select";
    select.setAttribute("aria-label", "Category");
    const active = CATEGORIES.includes(selected) ? selected : "other";
    CATEGORIES.forEach((cat) => {
      const opt = document.createElement("option");
      opt.value = cat;
      opt.textContent = cat;
      if (cat === active) opt.selected = true;
      select.appendChild(opt);
    });
    return select;
  }

  function renderMemories() {
    dom.memoryCount.textContent = String(state.memories.length);
    dom.memoryList.innerHTML = "";

    if (state.memories.length === 0) {
      const empty = document.createElement("div");
      empty.className = "memory-empty";
      empty.textContent =
        state.searchQuery || state.activeCategory !== "all" ? "No matching memories." : "No memories yet.";
      dom.memoryList.appendChild(empty);
      return;
    }

    state.memories.forEach((mem) => {
      const card = document.createElement("div");
      card.className = "memory-card";
      card.dataset.id = String(mem.id);

      if (state.editingMemoryId === mem.id) {
        const box = document.createElement("div");
        box.className = "memory-edit-box";

        const input = document.createElement("input");
        input.type = "text";
        input.className = "memory-edit-input";
        input.value = mem.content || "";

        const row = document.createElement("div");
        row.className = "memory-edit-row";

        const catSelect = createCategorySelect(mem.category);

        const impInput = document.createElement("input");
        impInput.type = "number";
        impInput.className = "memory-imp-input";
        impInput.min = "1";
        impInput.max = String(Math.max(5, Number(mem.importance) || 5));
        impInput.step = "1";
        impInput.value = mem.importance ?? 3;

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "mem-btn";
        saveBtn.textContent = "Save";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "mem-btn";
        cancelBtn.textContent = "Cancel";

        const commit = async () => {
          const nextText = input.value.trim();
          if (!nextText) return;
          const nextImp = Number(impInput.value);
          await updateMemory(mem.id, {
            content: nextText,
            category: catSelect.value,
            importance: Number.isFinite(nextImp) ? nextImp : mem.importance,
          });
        };

        saveBtn.addEventListener("click", commit);
        cancelBtn.addEventListener("click", () => {
          state.editingMemoryId = null;
          renderMemories();
        });
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          } else if (e.key === "Escape") {
            state.editingMemoryId = null;
            renderMemories();
          }
        });

        row.append(catSelect, impInput, saveBtn, cancelBtn);
        box.append(input, row);
        card.appendChild(box);
        window.requestAnimationFrame(() => input.focus());
      } else {
        const text = document.createElement("p");
        text.className = "memory-card-text";
        text.textContent = mem.content || "";
        text.addEventListener("dblclick", () => {
          state.editingMemoryId = mem.id;
          renderMemories();
        });

        const footer = document.createElement("div");
        footer.className = "memory-card-footer";

        const meta = document.createElement("div");
        meta.className = "memory-card-meta";

        const catSelect = createCategorySelect(mem.category);
        catSelect.addEventListener("change", () => {
          updateMemory(mem.id, { category: catSelect.value });
        });

        const imp = document.createElement("span");
        imp.className = "memory-imp";
        imp.textContent = `imp ${mem.importance ?? "-"}`;

        meta.append(catSelect, imp);

        const actions = document.createElement("div");
        actions.className = "memory-card-actions";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "mem-btn";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => {
          state.editingMemoryId = mem.id;
          renderMemories();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "mem-btn delete";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", () => deleteMemory(mem.id));

        actions.append(editBtn, delBtn);
        footer.append(meta, actions);
        card.append(text, footer);

        const ts = mem.updated || mem.created;
        if (ts) {
          const dateEl = document.createElement("div");
          dateEl.className = "memory-date";
          dateEl.textContent = formatDateTime(ts);
          card.appendChild(dateEl);
        }
      }

      dom.memoryList.appendChild(card);
    });
  }

  async function addMemory(content, category, importance) {
    try {
      await apiFetch("/api/memories", {
        method: "POST",
        body: {
          content,
          category: CATEGORIES.includes(category) ? category : "other",
          importance: Number(importance) || 3,
        },
      });
      await loadMemories();
      return true;
    } catch {
      return false;
    }
  }

  async function updateMemory(id, payload) {
    try {
      await apiFetch(`/api/memories/${encodeURIComponent(id)}`, {
        method: "PUT",
        body: payload,
      });
      if (state.editingMemoryId === id) {
        state.editingMemoryId = null;
      }
      await loadMemories();
      return true;
    } catch {
      return false;
    }
  }

  async function deleteMemory(id) {
    try {
      await apiFetch(`/api/memories/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (state.editingMemoryId === id) {
        state.editingMemoryId = null;
      }
      await loadMemories();
      await loadSide();  
    } catch {
      // Ignore if backend unavailable
    }
  }

  // =========================================================
  // Side Panel: Reminders & Notes (Step 6)
  // =========================================================
  async function loadSide() {
    try {
      const data = await apiFetch("/api/side");
      const reminders = Array.isArray(data?.reminders) ? data.reminders : [];
      const notes = Array.isArray(data?.notes) ? data.notes : [];
      renderReminders(reminders);
      renderNotes(notes);
    } catch {
      renderReminders([]);
      renderNotes([]);
    }
  }

  function renderReminders(reminders) {
    dom.remindersList.innerHTML = "";
    if (reminders.length === 0) {
      const li = document.createElement("li");
      li.className = "side-empty";
      li.textContent = "None yet";
      dom.remindersList.appendChild(li);
      return;
    }

    reminders.forEach((rem) => {
      const li = document.createElement("li");
      li.className = "side-item";
      li.textContent = rem?.text ?? "";

      if (rem?.due) {
        const due = document.createElement("span");
        due.className = "side-item-due";
        due.textContent = typeof rem.due === "number" ? formatDateTime(rem.due) : String(rem.due);
        li.appendChild(due);
      }

      dom.remindersList.appendChild(li);
    });
  }

  function renderNotes(notes) {
    dom.notesList.innerHTML = "";
    if (notes.length === 0) {
      const li = document.createElement("li");
      li.className = "side-empty";
      li.textContent = "None yet";
      dom.notesList.appendChild(li);
      return;
    }

    notes.forEach((note) => {
      const li = document.createElement("li");
      li.className = "side-item";
      if (note?.id !== undefined) li.dataset.id = String(note.id);
      li.textContent = note?.text ?? "";
      dom.notesList.appendChild(li);
    });
  }

  // =========================================================
  // Voice (Step 8c: SpeechRecognition + speechSynthesis, hi-IN/en-IN)
  // =========================================================
  function resetMicUI() {
    state.isListening = false;
    dom.micBtn.classList.remove("listening");
    dom.micBtn.setAttribute("aria-pressed", "false");
    if (dom.micBtnLabel) dom.micBtnLabel.textContent = "Mic";
    dom.chatInput.placeholder = "Message JOI...";
  }

  function initVoice() {
    dom.voiceLang.value = state.voiceLang;
    dom.voiceRepliesToggle.checked = state.voiceReplies;

    if ("speechSynthesis" in window) {
      const refreshVoices = () => {
        state.voices = window.speechSynthesis.getVoices() || [];
      };
      refreshVoices();
      window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      dom.micBtn.title = "Speech recognition requires Chrome or Edge over localhost/HTTPS";
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.lang = state.voiceLang;

    recognition.onstart = () => {
      state.isListening = true;
      dom.micBtn.classList.add("listening");
      dom.micBtn.setAttribute("aria-pressed", "true");
      if (dom.micBtnLabel) dom.micBtnLabel.textContent = "Listening";
      dom.chatInput.placeholder = "Listening... speak now";
    };

    recognition.onresult = (event) => {
      let finalPart = "";
      let interimPart = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalPart += transcript;
        } else {
          interimPart += transcript;
        }
      }
      const spoken = `${finalPart} ${interimPart}`.replace(/\s+/g, " ").trim();
      dom.chatInput.value = state.micBaseText
        ? (spoken ? `${state.micBaseText} ${spoken}` : state.micBaseText)
        : spoken;
    };

    recognition.onend = () => {
      resetMicUI();
      dom.chatInput.focus();
    };

    recognition.onerror = (event) => {
      resetMicUI();
      const err = event?.error;
      if (err === "not-allowed" || err === "service-not-allowed") {
        appendMessage({
          role: "assistant",
          content: "Microphone permission denied. Please allow mic access in your browser.",
        });
      } else if (err === "audio-capture") {
        appendMessage({
          role: "assistant",
          content: "No microphone detected on this device.",
        });
      } else if (err === "network") {
        appendMessage({
          role: "assistant",
          content: "Speech recognition network error. Check your internet connection.",
        });
      }
    };

    state.recognition = recognition;
  }

  function toggleMic() {
    if (!state.recognition) {
      appendMessage({
        role: "assistant",
        content: "Voice input is not supported in this browser. Use Chrome or Edge on localhost/HTTPS.",
      });
      return;
    }
    if (state.isListening) {
      state.recognition.stop();
      return;
    }
    stopSpeaking();
    state.micBaseText = dom.chatInput.value.trim();
    state.recognition.lang = state.voiceLang;
    try {
      state.recognition.start();
    } catch {
      resetMicUI();
    }
  }

  function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;

    window.speechSynthesis.cancel();
    const targetLang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : state.voiceLang;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = targetLang;

    if (!state.voices.length) {
      state.voices = window.speechSynthesis.getVoices() || [];
    }
    const langLower = targetLang.toLowerCase();
    const langBase = langLower.split("-")[0];
    const matched =
      state.voices.find((v) => v.lang.toLowerCase() === langLower) ||
      state.voices.find((v) => v.lang.toLowerCase().startsWith(langBase));
    if (matched) utterance.voice = matched;

    utterance.onstart = () => {
      state.isSpeaking = true;
    };
    utterance.onend = () => {
      state.isSpeaking = false;
    };
    utterance.onerror = () => {
      state.isSpeaking = false;
    };

    window.speechSynthesis.speak(utterance);
  }

  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    state.isSpeaking = false;
  }

  // =========================================================
  // Canvas Hologram Avatar (Step 8d — Volumetric 3D Point-Cloud & HUD)
  // =========================================================
  function startHologram() {
    const canvas = dom.holoCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = 224;
    const h = 244;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);

    const cx = w / 2;
    const cy = 96;
    const baseY = 220;
    const focal = 260;

    // Deterministic PRNG for stable, flicker-free point-cloud & mesh
    let seed = 9187;
    function rand() {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    }

    function gaussian(val, center, width) {
      const d = (val - center) / width;
      return Math.exp(-(d * d));
    }

    function buildHeadPoint(theta, phi) {
      const y0 = Math.sin(phi);
      const r0 = Math.cos(phi);
      const jawTaper = y0 > 0 ? 1 - 0.3 * Math.pow(y0, 1.38) : 1 + 0.03 * (1 - y0 * y0);

      let x = 28.5 * r0 * jawTaper * Math.sin(theta);
      const y = 38.5 * y0;
      let z = 30.5 * r0 * (y0 > 0 ? 1 - 0.14 * y0 : 1) * Math.cos(theta);

      const front = Math.max(0, Math.cos(theta));
      const fx = x / 28.5;
      const fy = y / 38.5;

      let socketShade = 0;
      let featureGlow = 0;
      let isMouth = false;

      if (front > 0.04) {
        const brow = 2.6 * gaussian(fy, -0.2, 0.085) * gaussian(fx, 0, 0.54);
        const eyeL = gaussian(fx, -0.34, 0.15) * gaussian(fy, -0.055, 0.095);
        const eyeR = gaussian(fx, 0.34, 0.15) * gaussian(fy, -0.055, 0.095);
        const sockets = eyeL + eyeR;

        const cheekL = gaussian(fx, -0.43, 0.21) * gaussian(fy, 0.15, 0.16);
        const cheekR = gaussian(fx, 0.43, 0.21) * gaussian(fy, 0.15, 0.16);
        const cheeks = 2.6 * (cheekL + cheekR);

        const nose = 6.2 * gaussian(fx, 0, 0.105) * gaussian(fy, 0.12, 0.16);
        const upperLip = 2.5 * gaussian(fx, 0, 0.22) * gaussian(fy, 0.39, 0.04);
        const mouthGap = gaussian(fx, 0, 0.21) * gaussian(fy, 0.445, 0.024);
        const lowerLip = 2.4 * gaussian(fx, 0, 0.19) * gaussian(fy, 0.495, 0.044);
        const chin = 2.2 * gaussian(fx, 0, 0.24) * gaussian(fy, 0.77, 0.12);

        z += front * (brow - 4.4 * sockets + cheeks + nose + upperLip - 1.9 * mouthGap + lowerLip + chin);
        socketShade = sockets * front;
        featureGlow = front * (
          0.34 * (nose / 6.2) +
          0.32 * ((upperLip + lowerLip) / 2.5) +
          0.22 * (cheekL + cheekR) +
          0.18 * (brow / 2.6) +
          0.14 * (chin / 2.2)
        );
        isMouth = fy > 0.38 && fy < 0.55 && Math.abs(fx) < 0.33;
      }

      // Subtle ear contours
      if (Math.abs(fx) > 0.84 && fy > -0.18 && fy < 0.24) {
        const earBoost = gaussian(Math.abs(fx), 0.94, 0.085) * gaussian(fy, 0.03, 0.15);
        x += Math.sign(x) * 2.6 * earBoost;
      }

      const nx = Math.sin(theta) * r0;
      const nz = Math.cos(theta) * r0;
      const rim = Math.pow(1 - Math.abs(nz), 1.85);

      return {
        x,
        y,
        z,
        nx,
        nz,
        rim,
        socketShade,
        featureGlow,
        isMouth,
        fy,
        twinkle: rand() * Math.PI * 2,
      };
    }

    // 1. High-density fine holographic point cloud (~1950 micro-dots)
    const headPoints = [];
    for (let i = 0; i < 1950; i += 1) {
      const u = rand() * 2 - 1;
      const phi = Math.asin(Math.max(-0.985, Math.min(0.985, u)));
      const frontBias = rand() < 0.76 ? (rand() * 2 - 1) * Math.PI * 0.56 : (rand() * 2 - 1) * Math.PI;
      const pt = buildHeadPoint(frontBias, phi);
      pt.size = 0.36 + rand() * 0.44;
      headPoints.push(pt);
    }

    // 2. Smooth neck & clavicle point-cloud (~260 micro-dots)
    const neckPoints = [];
    for (let i = 0; i < 260; i += 1) {
      const t = rand();
      const theta = (rand() * 2 - 1) * Math.PI * 0.7;
      const rad = 13.5 + 18 * Math.pow(t, 2.2);
      const y = 34 + t * 34;
      neckPoints.push({
        x: Math.sin(theta) * rad,
        y,
        z: Math.cos(theta) * (rad * 0.82) - 3,
        nz: Math.cos(theta),
        fade: Math.pow(1 - t, 1.45),
        size: 0.36 + rand() * 0.42,
        twinkle: rand() * Math.PI * 2,
      });
    }

    // 3. Organic cranial wireframe constellation strictly above brows
    const crownCols = 6;
    const crownRows = 3;
    const crownVerts = [];
    const crownLinks = [];
    for (let row = 0; row < crownRows; row += 1) {
      const phi = -1.24 + row * 0.25;
      for (let col = 0; col < crownCols; col += 1) {
        const jitterT = (rand() - 0.5) * 0.12;
        const theta = -0.95 + (col / (crownCols - 1)) * 1.9 + jitterT;
        const pt = buildHeadPoint(theta, phi);
        crownVerts.push({ x: pt.x * 1.01, y: pt.y * 1.01, z: pt.z * 1.01 });
        const idx = row * crownCols + col;
        if (col + 1 < crownCols) crownLinks.push([idx, idx + 1]);
        if (row + 1 < crownRows) {
          crownLinks.push([idx, idx + crownCols]);
          if (col + 1 < crownCols && row % 2 === 0) {
            crownLinks.push([idx, idx + crownCols + 1]);
          } else if (col > 0 && row % 2 === 1) {
            crownLinks.push([idx, idx + crownCols - 1]);
          }
        }
      }
    }

    // 4. Halo constellation threads around head & clean right-side mini neural mesh
    const haloNodes = Array.from({ length: 22 }, (_, i) => {
      const a = (Math.PI * 2 * i) / 22 + rand() * 0.22;
      const dist = 47 + rand() * 14;
      return { x: Math.cos(a) * dist, y: Math.sin(a) * dist, phase: rand() * Math.PI * 2 };
    });

    const miniNodes = [
      [172, 152], [184, 146], [198, 150], [210, 145],
      [176, 164], [190, 160], [204, 163], [214, 158],
      [182, 174], [197, 172],
    ];
    const miniLinks = [
      [0, 1], [1, 2], [2, 3], [0, 4], [1, 4], [1, 5],
      [2, 5], [2, 6], [3, 6], [3, 7], [4, 5], [5, 6],
      [6, 7], [4, 8], [5, 8], [5, 9], [6, 9], [8, 9],
    ];

    function project3D(px, py, pz, cosYaw, sinYaw, cosPitch, sinPitch, centerX, centerY) {
      const x1 = px * cosYaw + pz * sinYaw;
      const z1 = -px * sinYaw + pz * cosYaw;
      const y2 = py * cosPitch - z1 * sinPitch;
      const z2 = py * sinPitch + z1 * cosPitch;
      const scale = focal / (focal - z2);
      return {
        sx: centerX + x1 * scale,
        sy: centerY + y2 * scale,
        z: z2,
        scale,
      };
    }

    let rgb = [...MOOD_RGB.neutral];
    let last = performance.now();
    let phase = 0;

    function render(now) {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;

      const target = MOOD_RGB[state.mood] || MOOD_RGB.neutral;
      for (let i = 0; i < 3; i += 1) {
        rgb[i] += (target[i] - rgb[i]) * Math.min(1, dt * 6);
      }
      const r = Math.round(rgb[0]);
      const g = Math.round(rgb[1]);
      const b = Math.round(rgb[2]);
      const hr = Math.min(255, r + 135);
      const hg = Math.min(255, g + 95);
      const hb = Math.min(255, b + 55);

      const rate = state.isLoading ? 2.2 : state.isSpeaking ? 1.65 : 1.0;
      phase += dt * rate;

      ctx.clearRect(0, 0, w, h);

      const yaw = Math.sin(phase * 0.5) * 0.14;
      const pitch = Math.cos(phase * 0.38) * 0.04;
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const floatY = Math.sin(phase * 1.4) * 1.5;
      const headCy = cy - 4 + floatY;

      // 1. Feathered volumetric ambient light rising from emitter (no sharp cone edges)
      const pulse = 1 + Math.sin(phase * 2.1) * (state.isSpeaking ? 0.12 : 0.04);
      const plume = ctx.createRadialGradient(cx, baseY - 12, 4, cx, cy + 28, 128);
      plume.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.28)`);
      plume.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, 0.1)`);
      plume.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = plume;
      ctx.fillRect(0, 0, w, h);

      const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, 94 * pulse);
      aura.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.36)`);
      aura.addColorStop(0.48, `rgba(${r}, ${g}, ${b}, 0.12)`);
      aura.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, 96, 0, Math.PI * 2);
      ctx.fill();

      // 2. Perspective Emitter Base Platform
      [74, 54, 36, 20, 9].forEach((rad, idx) => {
        ctx.save();
        ctx.translate(cx, baseY);
        ctx.scale(1, 0.2);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${0.18 + idx * 0.16})`;
        ctx.lineWidth = idx >= 3 ? 1.8 : 1.0;
        if (idx === 1) ctx.setLineDash([14, 7, 4, 7]);
        if (idx === 2) ctx.setLineDash([22, 10]);
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });

      const emitterGlow = ctx.createRadialGradient(cx, baseY, 0, cx, baseY, 28);
      emitterGlow.addColorStop(0, `rgba(242, 253, 255, 0.96)`);
      emitterGlow.addColorStop(0.28, `rgba(${hr}, ${hg}, ${hb}, 0.72)`);
      emitterGlow.addColorStop(0.65, `rgba(${r}, ${g}, ${b}, 0.22)`);
      emitterGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = emitterGlow;
      ctx.beginPath();
      ctx.arc(cx, baseY, 28, 0, Math.PI * 2);
      ctx.fill();

      // 3. Delicate Side Micro-HUD Widgets
      ctx.save();
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.28)`;
      ctx.lineWidth = 0.8;
      // Top-left mini target reticle + trace
      ctx.beginPath();
      ctx.arc(22, 34, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(22, 34, 7.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(7, 34);
      ctx.lineTo(37, 34);
      ctx.moveTo(22, 19);
      ctx.lineTo(22, 49);
      ctx.stroke();
      ctx.fillStyle = `rgba(${hr}, ${hg}, ${hb}, 0.82)`;
      ctx.beginPath();
      ctx.arc(22, 34, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(35, 39);
      ctx.lineTo(48, 49);
      ctx.lineTo(58, 49);
      ctx.stroke();

      // Right mini reticle + trace
      ctx.beginPath();
      ctx.arc(200, 112, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(200, 112, 6.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(174, 106);
      ctx.lineTo(185, 106);
      ctx.lineTo(189, 112);
      ctx.stroke();

      // Bottom-left stacked dual telemetry waveform boxes
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.2)`;
      ctx.strokeRect(7, 138, 42, 16);
      ctx.strokeRect(7, 158, 42, 16);

      const waveAmp = state.isSpeaking ? 4.4 : state.isLoading ? 3.2 : 2.1;
      ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, 0.62)`;
      ctx.beginPath();
      for (let x = 0; x <= 38; x += 2) {
        const wy = 146 + Math.sin(x * 0.34 + phase * 4.5) * waveAmp * Math.sin((x / 38) * Math.PI);
        if (x === 0) ctx.moveTo(9 + x, wy);
        else ctx.lineTo(9 + x, wy);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.45)`;
      ctx.beginPath();
      for (let x = 0; x <= 38; x += 3) {
        const wy = 166 + Math.cos(x * 0.45 - phase * 3.1) * (waveAmp * 0.72);
        if (x === 0) ctx.moveTo(9 + x, wy);
        else ctx.lineTo(9 + x, wy);
      }
      ctx.stroke();

      // Bottom-right clean triangulated neural cluster
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.24)`;
      miniLinks.forEach(([aIdx, bIdx]) => {
        const a = miniNodes[aIdx];
        const bNode = miniNodes[bIdx];
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(bNode[0], bNode[1]);
        ctx.stroke();
      });
      miniNodes.forEach(([nx, ny], idx) => {
        const na = 0.35 + 0.4 * Math.sin(phase * 2.4 + idx);
        ctx.fillStyle = `rgba(${hr}, ${hg}, ${hb}, ${na})`;
        ctx.beginPath();
        ctx.arc(nx, ny, 1.05, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();

      // 4. Main Concentric HUD Reticle Rings
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.24)`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(cx, cy, 84, 0, Math.PI * 2);
      ctx.stroke();

      // Top vertical crosshair needle
      ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, 0.88)`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 88);
      ctx.lineTo(cx, cy - 55);
      ctx.stroke();

      // Precision radial tick ring (84 fine ticks)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-phase * 0.14);
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.45)`;
      for (let i = 0; i < 84; i += 1) {
        const a = (Math.PI * 2 * i) / 84;
        const innerR = i % 7 === 0 ? 60.5 : 63;
        ctx.lineWidth = i % 7 === 0 ? 1.15 : 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
        ctx.lineTo(Math.cos(a) * 66.5, Math.sin(a) * 66.5);
        ctx.stroke();
      }
      ctx.restore();

      // Glowing asymmetric cyan HUD arcs
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(phase * 0.36);
      ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.92)`;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, 0.95)`;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 74, -Math.PI * 0.78, -Math.PI * 0.24);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 74, Math.PI * 0.08, Math.PI * 0.45);
      ctx.stroke();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.56)`;
      ctx.beginPath();
      ctx.arc(0, 0, 79, Math.PI * 0.56, Math.PI * 1.1);
      ctx.stroke();
      ctx.restore();

      // Listening ripple wave
      if (state.isListening) {
        const ripple = (phase * 0.85) % 1;
        ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, ${(1 - ripple) * 0.85})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, 46 + ripple * 42, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Halo neural network threads behind head
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.16)`;
      ctx.lineWidth = 0.7;
      for (let i = 0; i < haloNodes.length; i += 1) {
        const n1 = haloNodes[i];
        const n2 = haloNodes[(i + 1) % haloNodes.length];
        ctx.beginPath();
        ctx.moveTo(cx + n1.x, cy + n1.y);
        ctx.lineTo(cx + n2.x, cy + n2.y);
        ctx.stroke();
        const na = 0.32 + 0.35 * Math.sin(phase * 2.1 + n1.phase);
        ctx.fillStyle = `rgba(${hr}, ${hg}, ${hb}, ${na})`;
        ctx.beginPath();
        ctx.arc(cx + n1.x, cy + n1.y, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Soft Volumetric Interior Face Glow (gives cohesive translucent 3D volume)
      const faceCenter = project3D(0, 4, 18, cosYaw, sinYaw, cosPitch, sinPitch, cx, headCy);
      const faceGlow = ctx.createRadialGradient(
        faceCenter.sx,
        faceCenter.sy,
        3,
        faceCenter.sx,
        faceCenter.sy + 4,
        40
      );
      faceGlow.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, 0.24)`);
      faceGlow.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.11)`);
      faceGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = faceGlow;
      ctx.beginPath();
      ctx.ellipse(faceCenter.sx, faceCenter.sy, 30, 40, 0, 0, Math.PI * 2);
      ctx.fill();

      // 6. Neck & Clavicle Point Cloud
      neckPoints.forEach((p) => {
        const proj = project3D(p.x, p.y, p.z, cosYaw, sinYaw, cosPitch, sinPitch, cx, headCy);
        if (proj.z < -12) return;
        const tw = 0.78 + 0.22 * Math.sin(phase * 2.3 + p.twinkle);
        const alpha = p.fade * (0.34 + 0.54 * Math.max(0, p.nz)) * tw;
        ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, p.size * proj.scale, 0, Math.PI * 2);
        ctx.fill();
      });

      // 7. High-Density 3D Sculpted Head Point Cloud
      const speakWave = state.isSpeaking ? Math.abs(Math.sin(phase * 11)) * 2.8 : 0;

      headPoints.forEach((p) => {
        let py = p.y;
        let pz = p.z;
        if (p.isMouth && speakWave > 0.1 && p.fy > 0.445) {
          py += speakWave;
          pz += speakWave * 0.35;
        }

        const proj = project3D(p.x, py, pz, cosYaw, sinYaw, cosPitch, sinPitch, cx, headCy);
        const facing = Math.max(0, (proj.z + 28) / 64);
        const tw = 0.82 + 0.18 * Math.sin(phase * 2.6 + p.twinkle);
        const socketDim = 1 - Math.min(0.88, p.socketShade * 0.92);
        const lum = Math.min(1, (0.2 + 0.46 * facing + 0.62 * p.rim + 0.68 * p.featureGlow) * socketDim * tw);

        if (lum < 0.05) return;

        const mix = Math.min(1, p.featureGlow * 0.95 + p.rim * 0.58);
        const pr = Math.round(r + (hr - r) * mix);
        const pg = Math.round(g + (hg - g) * mix);
        const pb = Math.round(b + (hb - b) * mix);

        ctx.fillStyle = `rgba(${pr}, ${pg}, ${pb}, ${lum.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(proj.sx, proj.sy, p.size * proj.scale, 0, Math.PI * 2);
        ctx.fill();
      });

      // 8. 3D Cranial Neural Wireframe Constellation (upper forehead/crown only)
      const projectedCrown = crownVerts.map((v) =>
        project3D(v.x, v.y, v.z, cosYaw, sinYaw, cosPitch, sinPitch, cx, headCy)
      );

      ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, 0.42)`;
      ctx.lineWidth = 0.72;
      crownLinks.forEach(([aIdx, bIdx]) => {
        const a = projectedCrown[aIdx];
        const bPt = projectedCrown[bIdx];
        if (a.z < -4 || bPt.z < -4) return;
        ctx.beginPath();
        ctx.moveTo(a.sx, a.sy);
        ctx.lineTo(bPt.sx, bPt.sy);
        ctx.stroke();
      });

      projectedCrown.forEach((v, idx) => {
        if (v.z < -4) return;
        const na = 0.58 + 0.38 * Math.sin(phase * 2.4 + idx);
        ctx.fillStyle = `rgba(228, 251, 255, ${na})`;
        ctx.beginPath();
        ctx.arc(v.sx, v.sy, 1.15 * v.scale, 0, Math.PI * 2);
        ctx.fill();
      });

      // 9. Soft Feathered Almond Lid Highlights (replaces flat cartoon ellipses)
      const blink = Math.sin(phase * 0.85) > 0.965 ? 0.2 : 1;
      [-9.8, 9.8].forEach((ex) => {
        const eyeP = project3D(ex, -2.1, 26.8, cosYaw, sinYaw, cosPitch, sinPitch, cx, headCy);
        ctx.save();
        ctx.translate(eyeP.sx, eyeP.sy);
        ctx.scale(1, blink);
        const eyeGlow = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 5.2);
        eyeGlow.addColorStop(0, `rgba(220, 249, 255, 0.42)`);
        eyeGlow.addColorStop(0.65, `rgba(${hr}, ${hg}, ${hb}, 0.24)`);
        eyeGlow.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = eyeGlow;
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(${hr}, ${hg}, ${hb}, 0.62)`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(-4.4, 0.2);
        ctx.quadraticCurveTo(0, -2.1, 4.4, 0.2);
        ctx.stroke();
        ctx.restore();
      });

      // 10. Subtle Volumetric Loading Scan Sweep
      if (state.isLoading) {
        const scanY = headCy - 42 + ((phase * 56) % 98);
        const beam = ctx.createLinearGradient(0, scanY - 6, 0, scanY + 6);
        beam.addColorStop(0, `rgba(${hr}, ${hg}, ${hb}, 0)`);
        beam.addColorStop(0.5, `rgba(232, 253, 255, 0.62)`);
        beam.addColorStop(1, `rgba(${hr}, ${hg}, ${hb}, 0)`);
        ctx.fillStyle = beam;
        ctx.fillRect(cx - 34, scanY - 6, 68, 12);
      }

      window.requestAnimationFrame(render);
    }

    window.requestAnimationFrame(render);
  }

  // =========================================================
  // Events & Init
  // =========================================================
  function wireEvents() {
    dom.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      sendChatMessage(dom.chatInput.value);
    });

    dom.micBtn.addEventListener("click", toggleMic);

    dom.voiceLang.addEventListener("change", () => {
      state.voiceLang = dom.voiceLang.value;
      localStorage.setItem("joi_voice_lang", state.voiceLang);
      if (state.recognition) {
        state.recognition.lang = state.voiceLang;
      }
    });

    dom.voiceRepliesToggle.addEventListener("change", () => {
      state.voiceReplies = dom.voiceRepliesToggle.checked;
      localStorage.setItem("joi_voice_replies", String(state.voiceReplies));
      if (!state.voiceReplies) {
        stopSpeaking();
      }
    });

    let searchTimer = null;
    dom.memorySearch.addEventListener("input", () => {
      state.searchQuery = dom.memorySearch.value.trim();
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(loadMemories, 250);
    });

    dom.categoryChips.addEventListener("click", (e) => {
      const chip = e.target.closest(".chip");
      if (!chip) return;
      state.activeCategory = chip.dataset.category || "all";
      dom.categoryChips.querySelectorAll(".chip").forEach((c) => {
        c.classList.toggle("active", c === chip);
      });
      loadMemories();
    });

    dom.addMemoryForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = dom.addMemoryInput.value.trim();
      if (!text) return;
      const category = dom.addMemoryCategory.value;
      const importance = dom.addMemoryImportance.value;
      const saved = await addMemory(text, category, importance);
      if (saved) {
        dom.addMemoryInput.value = "";
      }
    });
  }

  async function init() {
    state.searchQuery = "";
    state.activeCategory = "all";
    dom.memorySearch.value = "";
    dom.chatInput.value = "";
    dom.addMemoryInput.value = "";

    setMood("neutral");
    wireEvents();
    initVoice();
    startHologram();

    const ok = await syncInitialSession();
    await Promise.all([loadMemories(), loadSide()]);
    if (ok) {
      await callGreetOnce();
    }
    window.setInterval(pollDue, DUE_POLL_MS);
  }

  document.addEventListener("DOMContentLoaded", init);
})();
