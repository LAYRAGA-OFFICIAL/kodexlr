import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { KodexEditor, detectLangName } from "./editor.js";
import { folderIconSvg, fileIconSvg, UI_ICONS } from "./icons.js";

const $ = (id) => document.getElementById(id);

const THEMES = {
  vscode: { bg: "#1e1e1e", side: "#252526", act: "#1f1f1f", topbar: "#181818", accent: "#007acc" },
  midnight: { bg: "#0f172a", side: "#111b2e", act: "#0b1220", topbar: "#0a101d", accent: "#38bdf8" },
  tokyo: { bg: "#1a1b26", side: "#16161e", act: "#13141c", topbar: "#12131a", accent: "#7aa2f7" },
  dracula: { bg: "#282a36", side: "#21222c", act: "#1d1e26", topbar: "#191a21", accent: "#bd93f9" },
  oled: { bg: "#000000", side: "#0a0a0c", act: "#050506", topbar: "#040405", accent: "#00a4ef" },
};

const PROVIDERS = {
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "qwen/qwen-2.5-coder-32b-instruct:free" },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" },
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  ollama: { baseUrl: "http://localhost:11434/v1", model: "qwen2.5-coder:7b" },
  lmstudio: { baseUrl: "http://localhost:1234/v1", model: "local-model" },
};

const BUILTIN_EXTS = [
  { name: "Material Icon Theme (KODEXLR Built-in)", desc: "Ikon file & folder SVG ringan bawaan", status: "Aktif" },
  { name: "KODEXLR Multi-Provider Agent Host", desc: "Dukung OpenAI, Groq, OpenRouter, Gemini, Ollama & API kustom", status: "Aktif" },
  { name: "Cline-Compatible Prompt & Diff Review", desc: "Review diff Accept/Reject sebelum menimpa file aktif", status: "Aktif" },
  { name: "AGENTS.md Auto-Context Loader", desc: "Membaca aturan project otomatis dari root repo", status: "Aktif" },
];

const state = {
  root: "",
  rootName: "",
  agentsMd: "",
  agents: [],
  files: new Map(),
  openTabs: [],
  activePath: null,
  expanded: new Set([""]),
  chat: [],
  suppressChange: false,
  pendingDiff: null,
  ptyStarted: false,
};

const setMsg = (t) => ($("stMsg").textContent = t);

// Render crisp SVG Activity Bar icons
$("icoFiles").innerHTML = UI_ICONS.files;
$("icoSearch").innerHTML = UI_ICONS.search;
$("icoGit").innerHTML = UI_ICONS.git;
$("icoExt").innerHTML = UI_ICONS.extensions;
$("icoTerm").innerHTML = UI_ICONS.terminal;
$("icoAgent").innerHTML = UI_ICONS.agent;
$("icoSettings").innerHTML = UI_ICONS.settings;

const editor = new KodexEditor($("editorHost"), {
  onChange: (text) => {
    if (state.suppressChange || !state.activePath) return;
    const entry = state.files.get(state.activePath);
    if (entry) {
      entry.content = text;
      entry.dirty = true;
      renderTabs();
    }
  },
  onCursor: (line, col) => {
    $("stPos").textContent = `Baris ${line}, Kolom ${col}`;
  },
});

const term = new Terminal({
  fontFamily: '"Cascadia Code", Consolas, monospace',
  fontSize: 12,
  theme: { background: "#141416", foreground: "#d4d4d4" },
  cursorBlink: true,
});
const fitAddon = new FitAddon();
term.loadAddon(fitAddon);
term.open($("termHost"));

async function startPty() {
  fitAddon.fit();
  await invoke("pty_start", { root: state.root, rows: term.rows, cols: term.cols });
  state.ptyStarted = true;
}

async function toggleTerminal() {
  const hidden = $("center").classList.toggle("no-term");
  $("icoTerm").classList.toggle("active", !hidden);
  if (!hidden) {
    setTimeout(async () => {
      fitAddon.fit();
      if (!state.ptyStarted) {
        await startPty();
      } else {
        invoke("pty_resize", { rows: term.rows, cols: term.cols }).catch(() => {});
      }
    }, 30);
  }
}

term.onData((data) => invoke("pty_write", { data }).catch(() => {}));
window.addEventListener("resize", () => {
  fitAddon.fit();
  invoke("pty_resize", { rows: term.rows, cols: term.cols }).catch(() => {});
});

// Settings & Theme persistence
function hexToRgba(hex, alpha) {
  const clean = (hex || "#1e1e1e").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = parseInt(full, 16);
  const rv = (n >> 16) & 255;
  const gv = (n >> 8) & 255;
  const bv = n & 255;
  return `rgba(${rv}, ${gv}, ${bv}, ${alpha})`;
}

function applyPrefs(prefs) {
  const r = document.documentElement.style;
  const pct = Math.min(100, Math.max(35, Number(prefs.opacity ?? 100)));
  const alpha = (pct / 100).toFixed(2);
  r.setProperty("--bg", prefs.bg);
  r.setProperty("--side", prefs.side);
  r.setProperty("--act", prefs.act);
  r.setProperty("--topbar", prefs.topbar);
  r.setProperty("--bg-glass", hexToRgba(prefs.bg, alpha));
  r.setProperty("--side-glass", hexToRgba(prefs.side, Math.min(1, pct / 100 + 0.05).toFixed(2)));
  r.setProperty("--act-glass", hexToRgba(prefs.act, Math.min(1, pct / 100 + 0.06).toFixed(2)));
  r.setProperty("--topbar-glass", hexToRgba(prefs.topbar, Math.min(1, pct / 100 + 0.08).toFixed(2)));
  r.setProperty("--term-glass", hexToRgba("#141416", alpha));
  r.setProperty("--accent", prefs.accent);
  r.setProperty("--editor-font-size", `${prefs.fontSize}px`);
  $("workspace").classList.toggle("side-right", prefs.sidePos === "right");
  $("setTheme").value = prefs.theme;
  $("setFontSize").value = prefs.fontSize;
  $("setSidePos").value = prefs.sidePos;
  $("setAccent").value = prefs.accent;
  $("setBg").value = prefs.bg;
  $("setOpacity").value = String(pct);
  $("setOpacityVal").textContent = `${pct}%`;
}

function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem("kodexlr_prefs") || "{}");
    const t = THEMES[saved.theme] || THEMES.vscode;
    return {
      theme: saved.theme || "vscode",
      bg: saved.bg || t.bg,
      side: t.side,
      act: t.act,
      topbar: t.topbar,
      accent: saved.accent || t.accent,
      fontSize: saved.fontSize || 13,
      sidePos: saved.sidePos || "left",
      opacity: saved.opacity ?? 100,
    };
  } catch {
    return { theme: "vscode", ...THEMES.vscode, fontSize: 13, sidePos: "left", opacity: 100 };
  }
}

function savePrefs(patch) {
  const cur = loadPrefs();
  const next = { ...cur, ...patch };
  localStorage.setItem("kodexlr_prefs", JSON.stringify(next));
  applyPrefs(next);
}

function pushRecentFolder(path) {
  try {
    const list = JSON.parse(localStorage.getItem("kodexlr_recent") || "[]").filter((p) => p !== path);
    list.unshift(path);
    localStorage.setItem("kodexlr_recent", JSON.stringify(list.slice(0, 8)));
  } catch {}
  renderRecentFolders();
}

function renderRecentFolders() {
  const box = $("recentFolders");
  box.innerHTML = "";
  const list = JSON.parse(localStorage.getItem("kodexlr_recent") || "[]");
  if (!list.length) {
    box.innerHTML = `<div class="muted">Belum ada riwayat folder.</div>`;
    return;
  }
  for (const p of list) {
    const d = document.createElement("div");
    d.className = "hit";
    d.textContent = p;
    d.onclick = () => switchRoot(p);
    box.appendChild(d);
  }
}

function updateWelcome() {
  $("welcomeScreen").classList.toggle("hidden", state.openTabs.length > 0);
}

function renderTabs() {
  const el = $("tabs");
  el.innerHTML = "";
  for (const p of state.openTabs) {
    const info = state.files.get(p);
    const name = p.split("/").pop();
    const tab = document.createElement("div");
    tab.className = "tab" + (p === state.activePath ? " active" : "");
    tab.innerHTML = `${fileIconSvg(name)}<span>${name}${info?.dirty ? " *" : ""}</span><span class="close">&times;</span>`;
    tab.onclick = (e) => (e.target.classList.contains("close") ? closeTab(p) : switchTab(p));
    el.appendChild(tab);
  }
  updateWelcome();
}

async function switchTab(rel) {
  state.activePath = rel;
  const content = state.files.get(rel)?.content ?? "";
  state.suppressChange = true;
  await editor.setDocument(rel, content);
  state.suppressChange = false;
  $("stLang").textContent = detectLangName(rel);
  renderTabs();
  document.querySelectorAll(".tree-row").forEach((r) => {
    r.classList.toggle("active", r.dataset.path === rel);
  });
}

async function closeTab(rel) {
  state.openTabs = state.openTabs.filter((x) => x !== rel);
  if (state.activePath === rel) {
    const next = state.openTabs[state.openTabs.length - 1] || null;
    if (next) {
      await switchTab(next);
    } else {
      state.activePath = null;
      state.suppressChange = true;
      await editor.setDocument("", "");
      state.suppressChange = false;
      $("stLang").textContent = "Plain Text";
      renderTabs();
    }
  } else {
    renderTabs();
  }
}

async function openFile(rel) {
  if (!state.files.has(rel)) {
    try {
      const content = await invoke("read_file", { root: state.root, rel });
      state.files.set(rel, { content, dirty: false });
    } catch (err) {
      return setMsg(`Gagal buka: ${err}`);
    }
  }
  if (!state.openTabs.includes(rel)) state.openTabs.push(rel);
  await switchTab(rel);
  setMsg(`Terbuka: ${rel}`);
}

async function saveActiveFile() {
  if (!state.activePath) return;
  const content = editor.getValue();
  try {
    await invoke("write_file", { root: state.root, rel: state.activePath, content });
    state.files.set(state.activePath, { content, dirty: false });
    renderTabs();
    setMsg(`Tersimpan: ${state.activePath}`);
    refreshGit();
  } catch (err) {
    setMsg(`Gagal simpan: ${err}`);
  }
}

async function loadTree(rel = "", depth = 0, host = $("paneFiles")) {
  if (depth === 0) host.innerHTML = "";
  const items = await invoke("list_dir", { root: state.root, rel });
  for (const it of items) {
    const row = document.createElement("div");
    row.className = "tree-row" + (it.path === state.activePath ? " active" : "");
    row.style.paddingLeft = `${8 + depth * 13}px`;
    row.dataset.path = it.path;

    const isDir = it.kind === "dir";
    const isOpen = state.expanded.has(it.path);
    const label = document.createElement("span");
    label.className = "tree-label";
    label.innerHTML = `${isDir ? folderIconSvg(it.name, isOpen) : fileIconSvg(it.name)}<span>${it.name}</span>`;
    label.onclick = () => {
      if (isDir) {
        isOpen ? state.expanded.delete(it.path) : state.expanded.add(it.path);
        loadTree();
      } else {
        openFile(it.path);
      }
    };

    const actions = document.createElement("span");
    actions.className = "tree-actions";
    const btnRen = document.createElement("button");
    btnRen.className = "icon-mini";
    btnRen.textContent = "✎";
    btnRen.title = "Rename";
    btnRen.onclick = async (e) => {
      e.stopPropagation();
      const next = prompt("Nama/path baru:", it.path);
      if (!next || next === it.path) return;
      await invoke("rename_path", { root: state.root, oldRel: it.path, newRel: next });
      await loadTree();
    };
    const btnDel = document.createElement("button");
    btnDel.className = "icon-mini";
    btnDel.textContent = "×";
    btnDel.title = "Hapus";
    btnDel.onclick = async (e) => {
      e.stopPropagation();
      if (!confirm(`Hapus ${it.path}?`)) return;
      await invoke("delete_path", { root: state.root, rel: it.path });
      await loadTree();
    };
    actions.append(btnRen, btnDel);
    row.append(label, actions);
    host.appendChild(row);
    if (isDir && isOpen) await loadTree(it.path, depth + 1, host);
  }
}

async function switchRoot(path) {
  try {
    const info = await invoke("inspect_folder", { path });
    state.root = info.path;
    state.rootName = info.name;
    state.files.clear();
    state.openTabs = [];
    state.activePath = null;
    state.expanded = new Set([""]);
    state.ptyStarted = false;
    $("topProjectName").textContent = info.name;
    $("stRoot").textContent = `KODEXLR — ${info.name}`;
    pushRecentFolder(info.path);
    renderTabs();
    await loadTree();
    await loadAgents();
    await refreshGit();
    state.agentsMd = await invoke("load_agents_md", { root: state.root });
    $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";
    setMsg(`Project dibuka: ${info.name}`);
  } catch (err) {
    setMsg(String(err));
  }
}

async function openFolderPicker() {
  try {
    const selected = await invoke("open_folder_dialog");
    if (selected?.path) await switchRoot(selected.path);
  } catch (err) {
    setMsg(String(err));
  }
}

async function doSearch() {
  const query = $("searchInput").value;
  const caseSensitive = $("searchCase").checked;
  const box = $("searchResults");
  box.innerHTML = "";
  const hits = await invoke("search_text", { root: state.root, query, caseSensitive });
  if (!hits.length) {
    box.innerHTML = `<div class="hit">Tidak ada hasil.</div>`;
    return;
  }
  for (const h of hits) {
    const d = document.createElement("div");
    d.className = "hit";
    d.innerHTML = `<b>${h.path}:${h.line}</b><br/>${h.text.replace(/</g, "&lt;")}`;
    d.onclick = () => openFile(h.path);
    box.appendChild(d);
  }
}

async function refreshGit() {
  const info = await invoke("git_info", { root: state.root });
  const box = $("gitFiles");
  box.innerHTML = "";
  if (!info.is_repo) {
    $("gitBranchLabel").textContent = "Bukan repository Git";
    $("stBranch").textContent = "";
    return;
  }
  $("gitBranchLabel").textContent = `Branch: ${info.branch}`;
  $("stBranch").textContent = `git:${info.branch}`;
  if (!info.files.length) {
    box.innerHTML = `<div class="hit">Working tree bersih.</div>`;
    return;
  }
  for (const f of info.files) {
    const row = document.createElement("div");
    row.className = "git-row";
    const p = document.createElement("span");
    p.className = "git-path";
    p.textContent = f.path;
    p.onclick = () => openFile(f.path);
    const code = document.createElement("span");
    code.className = "git-code";
    code.textContent = f.code || "M";
    const btnStage = document.createElement("button");
    btnStage.className = "sm";
    btnStage.textContent = "+";
    btnStage.onclick = async () => {
      await invoke("git_stage", { root: state.root, path: f.path });
      refreshGit();
    };
    const btnDiff = document.createElement("button");
    btnDiff.className = "sm";
    btnDiff.textContent = "Diff";
    btnDiff.onclick = async () => {
      const diffText = await invoke("git_diff", { root: state.root, path: f.path });
      if ($("center").classList.contains("no-term")) await toggleTerminal();
      term.write(`\r\n--- git diff ${f.path} ---\r\n${diffText.replace(/\n/g, "\r\n")}\r\n`);
    };
    row.append(code, p, btnDiff, btnStage);
    box.appendChild(row);
  }
}

function renderBuiltinExts() {
  const box = $("builtinExtList");
  box.innerHTML = "";
  for (const ext of BUILTIN_EXTS) {
    const d = document.createElement("div");
    d.className = "hit";
    d.innerHTML = `<div class="row"><b>${ext.name}</b><span class="badge">${ext.status}</span></div>${ext.desc}`;
    box.appendChild(d);
  }
}

async function searchMarketplace() {
  const q = $("extSearchInput").value.trim();
  const box = $("openVsxResults");
  box.innerHTML = `<div class="hit">Mencari di Open VSX...</div>`;
  try {
    const items = await invoke("search_openvsx", { query: q });
    box.innerHTML = "";
    if (!items.length) {
      box.innerHTML = `<div class="hit">Tidak ditemukan.</div>`;
      return;
    }
    for (const e of items) {
      const d = document.createElement("div");
      d.className = "hit";
      d.innerHTML = `<b>${e.display_name}</b> <span class="muted">v${e.version}</span><br/>${e.description.slice(0, 90)}`;
      d.onclick = () => window.open(e.url, "_blank");
      box.appendChild(d);
    }
  } catch (err) {
    box.innerHTML = `<div class="hit">${String(err)}</div>`;
  }
}

async function loadAgents() {
  state.agents = await invoke("list_agents", { root: state.root });
  if (!state.agents.length) {
    state.agents = [
      { id: "groq-llama-3.3", name: "Llama 3.3 70B (Groq Cloud)", ...PROVIDERS.groq, requiresApiKey: true, systemPrompt: "Kamu adalah agen coding ringkas dan akurat berbahasa Indonesia." },
      { id: "openrouter-coder", name: "OpenRouter (Multi Model)", ...PROVIDERS.openrouter, requiresApiKey: true, systemPrompt: "Kamu adalah agen coding ringkas dan akurat berbahasa Indonesia." },
      { id: "ollama-qwen-coder", name: "Qwen 2.5 Coder (Ollama Lokal)", ...PROVIDERS.ollama, requiresApiKey: false, systemPrompt: "Kamu adalah agen coding ringkas dan akurat berbahasa Indonesia." },
    ];
  }
  const sel = $("agentSelect");
  const list = $("installedAgents");
  sel.innerHTML = "";
  list.innerHTML = "";
  for (const a of state.agents) {
    const opt = document.createElement("option");
    opt.value = a.id;
    opt.textContent = a.name;
    sel.appendChild(opt);

    const item = document.createElement("div");
    item.className = "hit";
    item.innerHTML = `<b>${a.name}</b><br/>${a.model} — ${a.baseUrl}`;
    list.appendChild(item);
  }
  applySelectedAgent();
}

function updateModelBar() {
  const model = $("agentModel").value.trim() || "Pilih Model";
  const url = $("agentBaseUrl").value.trim();
  let host = "Custom";
  try { host = new URL(url).hostname.replace("api.", "").replace("generativelanguage.", ""); } catch {}
  $("activeModelLabel").textContent = `${model} • ${host}`;
}

function renderAgentEmpty() {
  const box = $("chatBox");
  if (state.chat.length || box.children.length) return;
  box.innerHTML = `
    <div class="agent-empty">
      <div class="agent-empty-title">AI Coding Agent siap membantu</div>
      <div class="agent-empty-desc">Klik bar model di atas untuk ganti provider (Groq, OpenRouter, Gemini, DeepSeek, Ollama/LM Studio lokal).</div>
      <div class="agent-starters">
        <button class="starter-btn" data-starter="Jelaskan fungsi dan alur kode di file ini secara singkat.">Jelaskan file yang sedang dibuka</button>
        <button class="starter-btn" data-starter="Periksa bug atau error pada kode ini lalu berikan versi perbaikannya.">Cari &amp; perbaiki bug</button>
        <button class="starter-btn" data-starter="Buatkan halaman HTML5 modern lengkap dengan CSS responsif.">Buat template HTML5 modern</button>
        <button class="starter-btn" data-starter="Optimalkan kode ini agar lebih ringan, bersih, dan mudah dirawat.">Optimalkan &amp; refactor kode</button>
      </div>
    </div>
  `;
  box.querySelectorAll("[data-starter]").forEach((btn) => {
    btn.onclick = () => {
      $("agentPrompt").value = btn.dataset.starter;
      $("agentPrompt").focus();
    };
  });
}

function applySelectedAgent() {
  const a = state.agents.find((x) => x.id === $("agentSelect").value) || state.agents[0];
  if (!a) return;
  $("agentBaseUrl").value = a.baseUrl;
  $("agentModel").value = a.model;
  $("agentApiKey").value = localStorage.getItem(`kodexlr_key_${a.id}`) || "";
  updateModelBar();
}

async function fetchModels() {
  const baseUrl = $("agentBaseUrl").value.trim();
  const apiKey = $("agentApiKey").value.trim();
  if (!baseUrl) return setMsg("Isi Base URL terlebih dahulu.");
  setMsg("Mengambil daftar model...");
  try {
    const models = await invoke("fetch_agent_models", { baseUrl, apiKey });
    if (!models.length) {
      setMsg("Tidak ada model dikembalikan.");
      return;
    }
    const sel = $("agentModelSelect");
    sel.innerHTML = "";
    for (const m of models) {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      sel.appendChild(opt);
    }
    sel.classList.remove("hidden");
    $("agentModel").value = models[0];
    setMsg(`${models.length} model ditemukan!`);
  } catch (err) {
    setMsg(String(err));
  }
}

function openDiffReview(targetPath, newCode) {
  state.pendingDiff = { path: targetPath, code: newCode };
  $("diffTitle").textContent = `Review Perubahan Agent → ${targetPath}`;
  $("diffOverlay").classList.remove("hidden");
  editor.showDiff($("diffHost"), editor.getValue(), newCode);
}

function closeDiffReview() {
  state.pendingDiff = null;
  editor.closeDiff($("diffHost"));
  $("diffOverlay").classList.add("hidden");
}

function addMsg(cls, text) {
  const box = $("chatBox");
  const div = document.createElement("div");
  div.className = `msg ${cls}`;

  if (cls !== "agent") {
    div.textContent = text;
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
    return;
  }

  const parts = text.split(/(```[\w-]*\n[\s\S]*?```)/g);
  for (const part of parts) {
    const m = part.match(/^```([\w-]*)\n([\s\S]*?)```$/);
    if (m) {
      const lang = m[1] || "code";
      const code = m[2];
      const card = document.createElement("div");
      card.className = "code-card";
      const hdr = document.createElement("div");
      hdr.className = "code-card-hdr";
      const label = document.createElement("span");
      label.textContent = lang;
      const btns = document.createElement("span");
      btns.className = "hdr-actions";

      const copyBtn = document.createElement("button");
      copyBtn.className = "sm";
      copyBtn.textContent = "Copy";
      copyBtn.onclick = () => {
        navigator.clipboard?.writeText(code);
        setMsg("Kode disalin ke clipboard.");
      };

      const applyBtn = document.createElement("button");
      applyBtn.className = "sm primary";
      applyBtn.textContent = "Diff & Terapkan";
      applyBtn.onclick = () => {
        if (!state.activePath) return setMsg("Buka file dulu sebelum menerapkan kode.");
        openDiffReview(state.activePath, code);
      };

      const insertBtn = document.createElement("button");
      insertBtn.className = "sm";
      insertBtn.textContent = "+ Sisipkan";
      insertBtn.onclick = () => {
        if (!state.activePath) return setMsg("Buka file dulu sebelum menyisipkan kode.");
        editor.insertAtCursor(code);
        setMsg("Kode disisipkan di posisi kursor.");
      };
      btns.append(copyBtn, insertBtn, applyBtn);
      hdr.append(label, btns);
      const pre = document.createElement("pre");
      pre.textContent = code;
      card.append(hdr, pre);
      div.appendChild(card);
    } else if (part.trim()) {
      const p = document.createElement("div");
      p.className = "msg-text";
      p.textContent = part.trim();
      div.appendChild(p);
    }
  }
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function sendAgent() {
  const prompt = $("agentPrompt").value.trim();
  if (!prompt) return;
  const active = state.agents.find((x) => x.id === $("agentSelect").value);
  if (active && $("agentApiKey").value.trim()) {
    localStorage.setItem(`kodexlr_key_${active.id}`, $("agentApiKey").value.trim());
  }
  const emptyEl = $("chatBox").querySelector(".agent-empty");
  if (emptyEl) emptyEl.remove();
  $("agentPrompt").value = "";
  addMsg("user", prompt);
  const thinkEl = document.createElement("div");
  thinkEl.className = "msg thinking";
  thinkEl.textContent = "AI sedang berpikir...";
  $("chatBox").appendChild(thinkEl);
  $("chatBox").scrollTop = $("chatBox").scrollHeight;

  let sys = active?.systemPrompt || "Kamu adalah agen coding yang ringkas, akurat, dan berbahasa Indonesia.";
  if (state.agentsMd.trim()) {
    sys += `\n\nAturan project dari AGENTS.md:\n${state.agentsMd}`;
  }
  let userText = prompt;
  if ($("includeActive").checked && state.activePath) {
    userText += `\n\nFile aktif (${state.activePath}):\n\`\`\`\n${editor.getValue()}\n\`\`\``;
  }

  state.chat.push({ role: "user", content: userText });
  setMsg("Agen AI sedang berpikir...");
  try {
    const reply = await invoke("ask_agent", {
      baseUrl: $("agentBaseUrl").value,
      apiKey: $("agentApiKey").value,
      model: $("agentModel").value,
      messages: [{ role: "system", content: sys }, ...state.chat.slice(-8)],
    });
    state.chat.push({ role: "assistant", content: reply });
    thinkEl.remove();
    addMsg("agent", reply);
    setMsg("Siap");
  } catch (err) {
    thinkEl.remove();
    addMsg("err", String(err));
    setMsg("Gagal menghubungi agen");
  }
}

function switchSide(side) {
  const titles = {
    files: "EXPLORER",
    search: "SEARCH",
    git: "SOURCE CONTROL",
    ext: "EXTENSIONS & AGENTS",
    settings: "SETTINGS",
  };
  $("workspace").classList.remove("no-side");
  $("sideTitle").textContent = titles[side];
  $("paneFiles").classList.toggle("hidden", side !== "files");
  $("paneSearch").classList.toggle("hidden", side !== "search");
  $("paneGit").classList.toggle("hidden", side !== "git");
  $("paneExt").classList.toggle("hidden", side !== "ext");
  $("paneSettings").classList.toggle("hidden", side !== "settings");
  $("sideActions").classList.toggle("hidden", side !== "files");
  document.querySelectorAll(".act-btn[data-side]").forEach((b) => {
    b.classList.toggle("active", b.dataset.side === side);
  });
  if (side === "git") refreshGit();
  if (side === "settings") refreshWinIntegration();
}

async function refreshWinIntegration() {
  try {
    const ok = await invoke("check_windows_integration");
    $("winIntStatus").textContent = ok
      ? "Aktif: Klik kanan 'Open with KODEXLR' & CLI siap."
      : "Belum aktif: Klik tombol di bawah untuk mengaktifkan.";
  } catch {
    $("winIntStatus").textContent = "Status tidak tersedia.";
  }
}

let modalItems = [];
function openModal(placeholder, items) {
  modalItems = items;
  $("modalInput").placeholder = placeholder;
  $("modalInput").value = "";
  renderModal("");
  $("modalBg").classList.remove("hidden");
  $("modalInput").focus();
}
function renderModal(q) {
  const box = $("modalList");
  box.innerHTML = "";
  const f = q.toLowerCase();
  for (const it of modalItems.filter((x) => x.label.toLowerCase().includes(f)).slice(0, 60)) {
    const d = document.createElement("div");
    d.className = "modal-item";
    d.innerHTML = `${it.icon || ""}<span>${it.label}</span>`;
    d.onclick = () => {
      $("modalBg").classList.add("hidden");
      it.run();
    };
    box.appendChild(d);
  }
}

async function openQuickOpen() {
  const files = await invoke("list_all_files", { root: state.root });
  openModal(
    "Cari & buka file di project...",
    files.map((p) => ({ label: p, icon: fileIconSvg(p.split("/").pop()), run: () => openFile(p) }))
  );
}

const ACTION_MAP = {
  newFile: async () => {
    const rel = prompt("Nama file baru (contoh: src/utils.rs):");
    if (!rel) return;
    await invoke("write_file", { root: state.root, rel, content: "" });
    await loadTree();
    await openFile(rel);
  },
  newDir: async () => {
    const rel = prompt("Nama folder baru:");
    if (!rel) return;
    await invoke("create_dir", { root: state.root, rel });
    await loadTree();
  },
  openFolder: openFolderPicker,
  saveFile: saveActiveFile,
  closeTab: () => state.activePath && closeTab(state.activePath),
  toggleWrap: () => {
    const on = editor.toggleWrap();
    $("stWrap").textContent = `Wrap: ${on ? "ON" : "OFF"}`;
    setMsg(`Word Wrap: ${on ? "Aktif" : "Mati"}`);
  },
  formatJson: async () => {
    if (!state.activePath) return setMsg("Tidak ada file aktif.");
    try {
      const formatted = JSON.stringify(JSON.parse(editor.getValue()), null, 2) + "\n";
      await editor.setDocument(state.activePath, formatted);
      setMsg("JSON diformat rapi.");
    } catch {
      setMsg("File aktif bukan JSON valid.");
    }
  },
  restartTerm: startPty,
  quickOpen: openQuickOpen,
  palette: () => openModal("Command Palette...", COMMANDS),
  toggleSidebar: () => $("workspace").classList.toggle("no-side"),
  toggleTerm: toggleTerminal,
  toggleAgent: () => {
    const off = $("workspace").classList.toggle("no-agent");
    $("icoAgent").classList.toggle("active", !off);
  },
  openSearch: () => { switchSide("search"); $("searchInput").focus(); },
  openGit: () => switchSide("git"),
  openExt: () => switchSide("ext"),
  openSettings: () => switchSide("settings"),
  enableWin: async () => {
    try {
      const msg = await invoke("register_windows_integration");
      setMsg(msg);
      refreshWinIntegration();
    } catch (err) {
      setMsg(String(err));
    }
  },
  reloadAgents: async () => {
    state.agentsMd = await invoke("load_agents_md", { root: state.root });
    $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";
    await loadAgents();
    setMsg("Agen & AGENTS.md dimuat ulang.");
  },
};

const COMMANDS = [
  { label: "File: Open Folder (Ctrl+O)", run: ACTION_MAP.openFolder },
  { label: "File: Save (Ctrl+S)", run: ACTION_MAP.saveFile },
  { label: "File: Quick Open (Ctrl+P)", run: ACTION_MAP.quickOpen },
  { label: "View: Toggle Sidebar", run: ACTION_MAP.toggleSidebar },
  { label: "View: Toggle Terminal (Ctrl+J)", run: ACTION_MAP.toggleTerm },
  { label: "View: Toggle AI Agent", run: ACTION_MAP.toggleAgent },
  { label: "Search: Global Search", run: ACTION_MAP.openSearch },
  { label: "Git: Refresh Source Control", run: ACTION_MAP.openGit },
  { label: "Extensions: Open VSX Marketplace", run: ACTION_MAP.openExt },
  { label: "Preferences: Open Settings", run: ACTION_MAP.openSettings },
  { label: "Windows: Pasang Klik Kanan & CLI (kodexlr .)", run: ACTION_MAP.enableWin },
  { label: "Agent: Reload AGENTS.md & Manifest", run: ACTION_MAP.reloadAgents },
];

// Top Menu dropdown handling
document.querySelectorAll(".menu-btn").forEach((btn) => {
  btn.onclick = (e) => {
    e.stopPropagation();
    const id = `menu-${btn.dataset.menu}`;
    document.querySelectorAll(".dropdown").forEach((d) => {
      if (d.id !== id) d.classList.add("hidden");
    });
    $(id).classList.toggle("hidden");
  };
});
document.addEventListener("click", () => {
  document.querySelectorAll(".dropdown").forEach((d) => d.classList.add("hidden"));
});
document.querySelectorAll("[data-cmd]").forEach((el) => {
  el.onclick = () => {
    document.querySelectorAll(".dropdown").forEach((d) => d.classList.add("hidden"));
    ACTION_MAP[el.dataset.cmd]?.();
  };
});

// Wire controls
document.querySelectorAll(".act-btn[data-side]").forEach((b) => (b.onclick = () => switchSide(b.dataset.side)));
$("cmdCenterBtn").onclick = ACTION_MAP.quickOpen;
$("laySidebar").onclick = ACTION_MAP.toggleSidebar;
$("layTerm").onclick = ACTION_MAP.toggleTerm;
$("layAgent").onclick = ACTION_MAP.toggleAgent;
$("icoTerm").onclick = ACTION_MAP.toggleTerm;
$("icoAgent").onclick = ACTION_MAP.toggleAgent;
$("btnOpenFolder").onclick = ACTION_MAP.openFolder;
$("btnNewFile").onclick = ACTION_MAP.newFile;
$("btnNewDir").onclick = ACTION_MAP.newDir;
$("btnRefresh").onclick = () => loadTree();
$("searchInput").onkeydown = (e) => e.key === "Enter" && doSearch();
$("btnExtSearch").onclick = searchMarketplace;
$("extSearchInput").onkeydown = (e) => e.key === "Enter" && searchMarketplace();
$("btnCommit").onclick = async () => {
  try {
    await invoke("git_commit", { root: state.root, message: $("commitMsg").value.trim() });
    $("commitMsg").value = "";
    setMsg("Commit berhasil.");
    refreshGit();
  } catch (err) {
    setMsg(`Commit gagal: ${err}`);
  }
};
$("btnSaveManifest").onclick = async () => {
  const manifest = {
    id: $("mId").value.trim(),
    name: $("mName").value.trim(),
    baseUrl: $("mUrl").value.trim(),
    model: $("mModel").value.trim(),
    requiresApiKey: true,
    systemPrompt: $("mSys").value.trim(),
  };
  if (!manifest.id || !manifest.baseUrl || !manifest.model) return setMsg("ID, Base URL, dan Model wajib diisi.");
  await invoke("save_agent_manifest", { root: state.root, manifest });
  setMsg(`Agen ${manifest.id} tersimpan.`);
  await loadAgents();
};
$("btnRestartPty").onclick = startPty;
$("agentSelect").onchange = applySelectedAgent;
$("providerPreset").onchange = (e) => {
  const p = PROVIDERS[e.target.value];
  if (p) {
    $("agentBaseUrl").value = p.baseUrl;
    $("agentModel").value = p.model;
  }
};
$("btnFetchModels").onclick = fetchModels;
$("agentModelSelect").onchange = (e) => ($("agentModel").value = e.target.value);
$("btnSendAgent").onclick = sendAgent;
$("agentPrompt").onkeydown = (e) => (e.ctrlKey || e.metaKey) && e.key === "Enter" && sendAgent();
$("btnAcceptDiff").onclick = async () => {
  if (!state.pendingDiff) return;
  const { path, code } = state.pendingDiff;
  closeDiffReview();
  state.suppressChange = true;
  await editor.setDocument(path, code);
  state.suppressChange = false;
  state.files.set(path, { content: code, dirty: true });
  renderTabs();
  setMsg(`Perubahan diterapkan ke ${path} (tekan Ctrl+S untuk menyimpan)`);
};
$("btnRejectDiff").onclick = closeDiffReview;
$("modalInput").oninput = (e) => renderModal(e.target.value);
$("modalBg").onclick = (e) => e.target === $("modalBg") && $("modalBg").classList.add("hidden");

// Settings listeners
$("setTheme").onchange = (e) => {
  const t = THEMES[e.target.value] || THEMES.vscode;
  savePrefs({ theme: e.target.value, ...t });
};
$("setFontSize").onchange = (e) => savePrefs({ fontSize: Number(e.target.value) || 13 });
$("setSidePos").onchange = (e) => savePrefs({ sidePos: e.target.value });
$("setAccent").oninput = (e) => savePrefs({ accent: e.target.value });
$("setBg").oninput = (e) => savePrefs({ bg: e.target.value });
$("setOpacity").oninput = (e) => savePrefs({ opacity: Number(e.target.value) });
$("btnGlassPreset").onclick = () => {
  savePrefs({ opacity: 82 });
  setMsg("Mode Kaca aktif (82% transparansi).");
};
$("btnOpacityReset").onclick = () => {
  savePrefs({ opacity: 100 });
  setMsg("Transparansi direset ke 100% solid.");
};
$("btnEnableWin").onclick = ACTION_MAP.enableWin;
$("btnDisableWin").onclick = async () => {
  const msg = await invoke("unregister_windows_integration");
  setMsg(msg);
  refreshWinIntegration();
};

document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveActiveFile();
  } else if (mod && e.key.toLowerCase() === "o") {
    e.preventDefault();
    openFolderPicker();
  } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
    e.preventDefault();
    ACTION_MAP.palette();
  } else if (mod && e.shiftKey && e.key.toLowerCase() === "f") {
    e.preventDefault();
    ACTION_MAP.openSearch();
  } else if (mod && e.key.toLowerCase() === "p") {
    e.preventDefault();
    openQuickOpen();
  } else if (mod && e.key.toLowerCase() === "w") {
    e.preventDefault();
    ACTION_MAP.closeTab();
  } else if (e.altKey && e.key.toLowerCase() === "z") {
    e.preventDefault();
    ACTION_MAP.toggleWrap();
  } else if (mod && e.key.toLowerCase() === "j") {
    e.preventDefault();
    toggleTerminal();
  } else if (e.key === "Escape") {
    $("modalBg").classList.add("hidden");
  }
});

async function init() {
  applyPrefs(loadPrefs());
  renderBuiltinExts();
  renderRecentFolders();

  const root = await invoke("get_initial_root");
  state.root = root.path;
  state.rootName = root.name;
  $("topProjectName").textContent = root.name;
  $("stRoot").textContent = `KODEXLR — ${root.name}`;
  pushRecentFolder(root.path);

  await listen("pty-output", (e) => term.write(e.payload));

  state.agentsMd = await invoke("load_agents_md", { root: state.root });
  $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";

  await loadTree();
  await loadAgents();
  await refreshGit();
  renderAgentEmpty();
  updateModelBar();
  setMsg("Siap");
}

$("btnToggleAgentCfg").onclick = () => $("agentConfigBox").classList.toggle("hidden");
$("btnClearChat").onclick = () => {
  state.chat = [];
  $("chatBox").innerHTML = "";
  renderAgentEmpty();
  setMsg("Riwayat chat agen dibersihkan.");
};
$("btnAutoLocal").onclick = async () => {
  const locals = [
    { name: "Ollama Lokal", url: "http://localhost:11434/v1" },
    { name: "LM Studio Lokal", url: "http://localhost:1234/v1" },
  ];
  for (const loc of locals) {
    try {
      const models = await invoke("fetch_agent_models", { baseUrl: loc.url, apiKey: "" });
      if (models.length) {
        $("agentBaseUrl").value = loc.url;
        $("agentApiKey").value = "";
        const sel = $("agentModelSelect");
        sel.innerHTML = "";
        for (const m of models) {
          const opt = document.createElement("option");
          opt.value = m;
          opt.textContent = m;
          sel.appendChild(opt);
        }
        sel.classList.remove("hidden");
        $("agentModel").value = models[0];
        setMsg(`${loc.name} terdeteksi (${models.length} model).`);
        return;
      }
    } catch {}
  }
  setMsg("Tidak menemukan Ollama/LM Studio aktif di perangkat ini.");
};
document.querySelectorAll(".chip[data-prompt]").forEach((chip) => {
  chip.onclick = () => {
    $("agentPrompt").value = chip.dataset.prompt;
    $("agentPrompt").focus();
  };
});


$("activeModelBar").onclick = () => $("agentConfigBox").classList.toggle("hidden");
$("agentModel").oninput = updateModelBar;
$("agentBaseUrl").oninput = updateModelBar;
$("stWrap").onclick = ACTION_MAP.toggleWrap;
$("btnGitRefresh").onclick = refreshGit;
$("btnStageAll").onclick = async () => {
  try {
    await invoke("git_stage_all", { root: state.root });
    setMsg("Semua perubahan berhasil di-stage.");
    refreshGit();
  } catch (err) {
    setMsg(`Gagal stage all: ${err}`);
  }
};

init();
