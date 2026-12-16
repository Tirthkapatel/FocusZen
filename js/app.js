"use strict";
/* FocusZen — Pomodoro timer with tasks, stats and a distraction counter.
   All data lives in localStorage; nothing leaves the browser. */

const STORE_KEY = "focuszen-v2";
const MODES = { focus: "Focus", short: "Short break", long: "Long break" };
const CIRCUMFERENCE = 2 * Math.PI * 108;

const defaultState = () => ({
  theme: "dark",
  settings: { focus: 25, short: 5, long: 15, cycle: 4, goal: 6, sound: true, autoBreak: false, notify: false },
  tasks: [], currentTaskId: null,
  sessions: [], // {date:"YYYY-MM-DD", minutes, distractions}
  distractionLog: [], // {date, time, reason}
});

function loadState() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return { ...base, ...parsed, settings: { ...base.settings, ...(parsed.settings || {}) } };
  } catch { return defaultState(); }
}

const state = loadState();
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch {} };

const timer = {
  mode: "focus", remaining: state.settings.focus * 60, total: state.settings.focus * 60,
  running: false, intervalId: null, endAt: null, distractions: 0, cycleDone: 0,
};

const $ = (id) => document.getElementById(id);
const els = {
  time: $("time-display"), modeLabel: $("mode-label"), ring: $("ring-progress"),
  start: $("start-btn"), reset: $("reset-btn"), skip: $("skip-btn"),
  dots: $("session-dots"), currentTask: $("current-task"),
  distractionCount: $("distraction-count"), toast: $("toast"),
};

const todayKey = (d = new Date()) => d.toISOString().slice(0, 10);
const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function toast(msg) {
  els.toast.textContent = msg; els.toast.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

function renderTimer() {
  els.time.textContent = fmt(Math.max(0, timer.remaining));
  els.modeLabel.textContent = MODES[timer.mode];
  document.title = `${fmt(Math.max(0, timer.remaining))} · ${MODES[timer.mode]} — FocusZen`;
  const frac = timer.total ? timer.remaining / timer.total : 0;
  els.ring.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - frac));
  els.start.textContent = timer.running ? "Pause" : (timer.remaining < timer.total ? "Resume" : "Start");
  const cycle = state.settings.cycle;
  els.dots.textContent = "●".repeat(timer.cycleDone) + "○".repeat(Math.max(0, cycle - timer.cycleDone));
  els.distractionCount.textContent = String(timer.distractions);
  document.querySelectorAll(".mode-tab").forEach((tab) => {
    const active = tab.dataset.mode === timer.mode;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  $("break-card").hidden = timer.mode === "focus";
  const task = state.tasks.find((t) => t.id === state.currentTaskId);
  els.currentTask.textContent = task ? `Focusing on: ${task.name}` : "No task selected — add one on the right.";
}

function setMode(mode, autoStart = false) {
  stopTicking();
  timer.mode = mode;
  timer.total = timer.remaining = state.settings[mode] * 60;
  if (mode === "focus") timer.distractions = 0;
  renderTimer();
  if (autoStart) startTimer();
}

function stopTicking() {
  timer.running = false;
  if (timer.intervalId) clearInterval(timer.intervalId);
  timer.intervalId = null;
}

function tick() {
  timer.remaining = Math.round((timer.endAt - Date.now()) / 1000);
  if (timer.remaining <= 0) { timer.remaining = 0; renderTimer(); completeSession(); return; }
  renderTimer();
}

function startTimer() {
  if (timer.running) { stopTicking(); renderTimer(); return; }
  timer.running = true;
  timer.endAt = Date.now() + timer.remaining * 1000;
  timer.intervalId = setInterval(tick, 250);
  renderTimer();
}

function beep() {
  if (!state.settings.sound) return;
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1174].forEach((freq, i) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = freq; osc.type = "sine";
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.22 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.22 + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.22); osc.stop(ctx.currentTime + i * 0.22 + 0.22);
    });
  } catch {}
}

function notify(title, body) {
  if (state.settings.notify && "Notification" in window && Notification.permission === "granted") {
    try { new Notification(title, { body }); } catch {}
  }
}

function completeSession() {
  stopTicking(); beep();
  if (timer.mode === "focus") {
    state.sessions.push({ date: todayKey(), minutes: state.settings.focus, distractions: timer.distractions });
    $("break-card").hidden = timer.mode === "focus";
  const task = state.tasks.find((t) => t.id === state.currentTaskId);
    if (task) task.pomodoros = (task.pomodoros || 0) + 1;
    timer.cycleDone += 1;
    save(); renderStats(); renderTasks();
    const longDue = timer.cycleDone >= state.settings.cycle;
    if (longDue) timer.cycleDone = 0;
    toast("Focus session complete. Time for a break.");
    notify("FocusZen", "Focus session complete. Time for a break.");
    setMode(longDue ? "long" : "short", state.settings.autoBreak);
  } else {
    toast("Break over. Back to focus.");
    notify("FocusZen", "Break over. Back to focus.");
    setMode("focus", false);
  }
}

/* ---------- Tasks ---------- */
function renderTasks() {
  const list = $("task-list");
  list.innerHTML = "";
  $("task-empty").hidden = state.tasks.length > 0;
  const done = state.tasks.filter((t) => t.done).length;
  $("task-summary").textContent = state.tasks.length ? `${done}/${state.tasks.length} done` : "";
  for (const task of state.tasks) {
    const li = document.createElement("li");
    li.className = "task" + (task.done ? " is-done" : "") + (task.id === state.currentTaskId ? " is-current" : "");
    const name = document.createElement("button");
    name.type = "button"; name.className = "task-name"; name.textContent = task.name;
    name.title = "Select as current task";
    name.addEventListener("click", () => { state.currentTaskId = task.id; save(); renderTasks(); renderTimer(); });
    const meta = document.createElement("span");
    meta.className = "task-meta"; meta.textContent = `${task.pomodoros || 0} 🍅`;
    const toggle = document.createElement("button");
    toggle.type = "button"; toggle.className = "task-action"; toggle.textContent = task.done ? "↩" : "✓";
    toggle.setAttribute("aria-label", task.done ? "Mark not done" : "Mark done");
    toggle.addEventListener("click", () => { task.done = !task.done; save(); renderTasks(); });
    const del = document.createElement("button");
    del.type = "button"; del.className = "task-action"; del.textContent = "✕";
    del.setAttribute("aria-label", "Delete task");
    del.addEventListener("click", () => {
      state.tasks = state.tasks.filter((t) => t.id !== task.id);
      if (state.currentTaskId === task.id) state.currentTaskId = null;
      save(); renderTasks(); renderTimer();
    });
    li.append(name, meta, toggle, del);
    list.appendChild(li);
  }
}

$("task-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("task-input"), error = $("task-error");
  const name = input.value.trim();
  if (!name) { error.textContent = "Write a task first."; error.hidden = false; input.focus(); return; }
  error.hidden = true;
  const task = { id: Date.now().toString(36), name, done: false, pomodoros: 0 };
  state.tasks.push(task);
  if (!state.currentTaskId) state.currentTaskId = task.id;
  input.value = ""; save(); renderTasks(); renderTimer();
});

/* ---------- Stats ---------- */
function renderStats() {
  const today = state.sessions.filter((s) => s.date === todayKey());
  const minutes = today.reduce((a, s) => a + s.minutes, 0);
  const distractions = today.reduce((a, s) => a + (s.distractions || 0), 0);
  $("stat-sessions").textContent = String(today.length);
  $("stat-minutes").textContent = minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
  $("stat-score").textContent = today.length ? `${Math.max(0, 100 - distractions * 10)}` : "—";

  // Streak: consecutive days (ending today or yesterday) with a session.
  const days = new Set(state.sessions.map((s) => s.date));
  let streak = 0; const cursor = new Date();
  if (!days.has(todayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (days.has(todayKey(cursor))) { streak += 1; cursor.setDate(cursor.getDate() - 1); }
  $("streak-pill").textContent = `${streak} day streak`;

  const goal = state.settings.goal || 6;
  $("goal-text").textContent = `${today.length} / ${goal} sessions`;
  $("goal-fill").style.width = `${Math.min(100, (today.length / goal) * 100)}%`;

  const history = $("history-list"); history.innerHTML = "";
  const recent = [...state.sessions].slice(-5).reverse();
  $("history-empty").hidden = recent.length > 0;
  for (const s of recent) {
    const li = document.createElement("li");
    li.innerHTML = `<span>${s.date}</span><span>${s.minutes}m focus · ${s.distractions || 0} distractions</span>`;
    history.appendChild(li);
  }
  const dlog = $("distraction-list"); dlog.innerHTML = "";
  const todayLog = (state.distractionLog || []).filter((d) => d.date === todayKey()).slice(-5).reverse();
  $("distraction-empty").hidden = todayLog.length > 0;
  for (const d of todayLog) {
    const li = document.createElement("li");
    li.innerHTML = `<span>${d.reason}</span><span class="muted">${d.time}</span>`;
    dlog.appendChild(li);
  }

  const chart = $("week-chart"); chart.innerHTML = "";
  const last7 = [...Array(7)].map((_, i) => {
    const d = new Date(); d.setDate(d.getDate() - (6 - i));
    const key = todayKey(d);
    return { label: "SMTWTFS"[d.getDay()], minutes: state.sessions.filter((s) => s.date === key).reduce((a, s) => a + s.minutes, 0) };
  });
  const max = Math.max(25, ...last7.map((d) => d.minutes));
  for (const day of last7) {
    const wrap = document.createElement("div"); wrap.className = "week-day";
    wrap.title = `${day.minutes} focused minutes`;
    const bar = document.createElement("div"); bar.className = "week-bar";
    bar.style.height = `${Math.max(4, (day.minutes / max) * 64)}px`;
    const label = document.createElement("span"); label.textContent = day.label;
    wrap.append(bar, label); chart.appendChild(wrap);
  }
}

/* ---------- Settings ---------- */
function bindSettings() {
  const map = [["set-focus", "focus"], ["set-short", "short"], ["set-long", "long"], ["set-cycle", "cycle"], ["set-goal", "goal"]];
  for (const [id, key] of map) {
    const input = $(id); input.value = state.settings[key];
    input.addEventListener("change", () => {
      const value = parseInt(input.value, 10);
      const error = $("settings-error");
      if (!Number.isFinite(value) || value < Number(input.min) || value > Number(input.max)) {
        error.textContent = `Enter a value between ${input.min} and ${input.max}.`;
        error.hidden = false; input.value = state.settings[key]; return;
      }
      error.hidden = true; state.settings[key] = value; save();
      if (!timer.running) setMode(timer.mode);
      renderTimer();
    });
  }
  const toggles = [["set-sound", "sound"], ["set-auto-break", "autoBreak"], ["set-notify", "notify"]];
  for (const [id, key] of toggles) {
    const input = $(id); input.checked = Boolean(state.settings[key]);
    input.addEventListener("change", async () => {
      if (key === "notify" && input.checked && "Notification" in window && Notification.permission === "default") {
        const result = await Notification.requestPermission();
        if (result !== "granted") { input.checked = false; toast("Notifications were blocked by the browser."); return; }
      }
      state.settings[key] = input.checked; save();
    });
  }
}

/* ---------- Wiring ---------- */
document.querySelectorAll(".mode-tab").forEach((tab) =>
  tab.addEventListener("click", () => setMode(tab.dataset.mode)));
els.start.addEventListener("click", startTimer);
els.reset.addEventListener("click", () => setMode(timer.mode));
els.skip.addEventListener("click", () => { stopTicking(); completeSessionSkip(); });
function completeSessionSkip() {
  if (timer.mode === "focus") setMode("short"); else setMode("focus");
}
$("distraction-btn").addEventListener("click", () => {
  if (timer.mode !== "focus") { toast("Distractions count during focus sessions."); return; }
  $("reason-row").hidden = false;
});
document.querySelectorAll(".chip").forEach((chip) => chip.addEventListener("click", () => {
  timer.distractions += 1;
  state.distractionLog = state.distractionLog || [];
  state.distractionLog.push({
    date: todayKey(),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    reason: chip.dataset.reason,
  });
  $("reason-row").hidden = true;
  save(); renderTimer(); renderStats();
  toast(`Logged: ${chip.dataset.reason}. Back to focus.`);
}));

/* ---------- Break reminders ---------- */
const BREAK_TIPS = [
  ["Stretch break", "Stand up, roll your shoulders, look far away for 20 seconds."],
  ["Drink water", "One full glass of water. Your brain works better hydrated."],
  ["Breathe", "Slow breath in for 4 counts, out for 6. Repeat 4 times."],
  ["Move", "Walk around the room once. Shake out your hands and neck."],
  ["Rest your eyes", "Close your eyes for 30 seconds. No phone this break."],
];
let breakTipIndex = Math.floor(Math.random() * BREAK_TIPS.length);
function showBreakTip() {
  const [title, text] = BREAK_TIPS[breakTipIndex % BREAK_TIPS.length];
  $("break-title").textContent = title;
  $("break-text").textContent = text;
}
$("break-next").addEventListener("click", () => { breakTipIndex += 1; showBreakTip(); });
$("break-done").addEventListener("click", () => { toast("Nice. Break used well."); breakTipIndex += 1; showBreakTip(); });
showBreakTip();

/* ---------- Ambient sound mixer (generated, no audio files) ---------- */
const ambient = { ctx: null, nodes: {} };
function noiseBuffer(ctx, brown = false) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.02 * white) / 1.02; data[i] = last * 3.5; }
    else data[i] = white;
  }
  return buffer;
}
function ensureAmbient(kind) {
  if (!ambient.ctx) ambient.ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ambient.ctx.state === "suspended") ambient.ctx.resume();
  if (ambient.nodes[kind]) return ambient.nodes[kind];
  const ctx = ambient.ctx;
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx, kind === "fan");
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = kind === "rain" ? "highpass" : "lowpass";
  filter.frequency.value = kind === "rain" ? 900 : kind === "ocean" ? 500 : 400;
  const gain = ctx.createGain(); gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(ctx.destination);
  if (kind === "ocean") { // slow swell, like waves
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    lfo.frequency.value = 0.08; lfoGain.gain.value = 220;
    lfo.connect(lfoGain).connect(filter.frequency); lfo.start();
  }
  source.start();
  ambient.nodes[kind] = gain;
  return gain;
}
for (const kind of ["rain", "ocean", "fan"]) {
  $(`amb-${kind}`).addEventListener("input", (e) => {
    const gain = ensureAmbient(kind);
    gain.gain.setTargetAtTime((Number(e.target.value) / 100) * 0.35, ambient.ctx.currentTime, 0.1);
  });
}

/* ---------- PWA install ---------- */
let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault(); installPrompt = e; $("install-btn").hidden = false;
});
$("install-btn").addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null; $("install-btn").hidden = true;
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
$("theme-toggle").addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = state.theme;
  $("theme-toggle").textContent = state.theme === "dark" ? "☀" : "☾";
  save();
});
document.addEventListener("keydown", (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.code === "Space") { e.preventDefault(); startTimer(); }
  else if (e.key === "r" || e.key === "R") setMode(timer.mode);
  else if (e.key === "s" || e.key === "S") { stopTicking(); completeSessionSkip(); }
});

document.documentElement.dataset.theme = state.theme;
$("theme-toggle").textContent = state.theme === "dark" ? "☀" : "☾";
bindSettings(); renderTasks(); renderStats(); setMode("focus");
