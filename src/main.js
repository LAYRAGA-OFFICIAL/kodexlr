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
  freellmapi: { baseUrl: "http://127.0.0.1:31415/v1", model: "" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "qwen/qwen-2.5-coder-32b-instruct:free" },
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.0-flash" },
  deepseek: { baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  ollama: { baseUrl: "http://localhost:11434/v1", model: "qwen2.5-coder:7b" },
  lmstudio: { baseUrl: "http://localhost:1234/v1", model: "local-model" },
  custom: { baseUrl: "", model: "" },
};

const AGENT_CATALOG = [
  {
    name: "Claude Code",
    badge: "CLI",
    desc: "Agen terminal dari Anthropic untuk merencanakan & mengedit file langsung di repo. Bisa terhubung ke FreeLLMAPI.",
    actions: [
      { label: "Setup FreeLLMAPI", cmd: "npx freellmapi setup-claude --url http://127.0.0.1:31415", primary: true },
      { label: "Jalankan claude", cmd: "claude" },
    ],
  },
  {
    name: "Codex CLI",
    badge: "CLI",
    desc: "Agen terminal dari OpenAI yang menjalankan tugas coding langsung di folder proyekmu.",
    actions: [
      { label: "Setup FreeLLMAPI", cmd: "npx freellmapi setup-codex --url http://127.0.0.1:31415", primary: true },
      { label: "Jalankan codex", cmd: "codex" },
    ],
  },
  {
    name: "OpenCode / Aider",
    badge: "CLI",
    desc: "Agen coding open-source ringan yang jalan langsung di Terminal KODEXLR.",
    actions: [
      { label: "Install Aider", cmd: "pip install aider-install && aider-install" },
      { label: "Jalankan aider", cmd: "aider" },
    ],
  },
  {
    name: "Cline (VS Code)",
    badge: ".vsix",
    desc: "Ekstensi .vsix butuh VS Code Extension Host (Node.js/Electron), jadi tidak berjalan langsung di Rust/Tauri. Buka di Open VSX atau setup untuk VS Code.",
    actions: [
      { label: "Setup Cline (FreeLLMAPI)", cmd: "npx freellmapi setup-cline --url http://127.0.0.1:31415" },
      { label: "Halaman Open VSX", url: "https://open-vsx.org/extension/saoudrizwan/claude-dev" },
    ],
  },
];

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
  const scale = Math.min(125, Math.max(80, Number(prefs.uiScale ?? 100)));
  document.documentElement.style.zoom = `${scale}%`;
  if ($("setUiScale")) $("setUiScale").value = String(scale);
  if ($("setUiScaleVal")) $("setUiScaleVal").textContent = `${scale}%`;
  if (prefs.sideW) r.setProperty("--side-w", `${prefs.sideW}px`);
  if (prefs.agentW) r.setProperty("--agent-w", `${prefs.agentW}px`);
  if (prefs.termH) r.setProperty("--term-h", `${prefs.termH}px`);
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
      uiScale: saved.uiScale ?? 100,
      sideW: saved.sideW || 230,
      agentW: saved.agentW || 300,
      termH: saved.termH || 210,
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
  if (!state.root) {
    host.innerHTML = `<div class="empty-explorer"><div>Belum ada folder proyek yang dibuka.</div><button class="sm primary" id="emptyOpenBtn">Open Folder</button></div>`;
    $("emptyOpenBtn").onclick = openFolderPicker;
    return;
  }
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
  if (!state.root) return setMsg("Buka folder project dulu sebelum mencari.");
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
  if (!state.root) {
    $("gitBranchLabel").textContent = "Belum ada folder";
    $("gitFiles").innerHTML = `<div class="hit">Buka folder project dulu.</div>`;
    return;
  }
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

async function runInTerminal(cmd) {
  if ($("center").classList.contains("no-term")) await toggleTerminal();
  setTimeout(() => {
    invoke("pty_write", { data: cmd + "\r\n" }).catch((e) => setMsg(String(e)));
  }, state.ptyStarted ? 60 : 500);
  setMsg(`Menjalankan di Terminal: ${cmd}`);
}

function renderAgentCatalog() {
  const box = $("agentCatalog");
  if (!box) return;
  box.innerHTML = "";
  for (const ag of AGENT_CATALOG) {
    const card = document.createElement("div");
    card.className = "agent-card";
    card.innerHTML = `<div class="agent-card-title"><span>${ag.name}</span><span class="badge">${ag.badge}</span></div><div class="agent-card-desc">${ag.desc}</div>`;
    const actRow = document.createElement("div");
    actRow.className = "agent-card-actions";
    for (const a of ag.actions) {
      const b = document.createElement("button");
      b.className = "sm" + (a.primary ? " primary" : "");
      b.textContent = a.label;
      b.onclick = () => (a.url ? window.open(a.url, "_blank") : runInTerminal(a.cmd));
      actRow.appendChild(b);
    }
    card.appendChild(actRow);
    box.appendChild(card);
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

function saveAiCfg() {
  const cfg = {
    preset: $("providerPreset").value,
    baseUrl: $("agentBaseUrl").value.trim(),
    apiKey: $("agentApiKey").value.trim(),
    model: $("agentModel").value.trim(),
  };
  localStorage.setItem("kodexlr_ai_cfg", JSON.stringify(cfg));
  updateModelBar();
}

function loadAiCfg() {
  try {
    const cfg = JSON.parse(localStorage.getItem("kodexlr_ai_cfg") || "{}");
    const preset = cfg.preset || "freellmapi";
    $("providerPreset").value = preset;
    $("agentBaseUrl").value = cfg.baseUrl || PROVIDERS[preset]?.baseUrl || "http://127.0.0.1:31415/v1";
    $("agentApiKey").value = cfg.apiKey || "";
    $("agentModel").value = cfg.model || PROVIDERS[preset]?.model || "";
  } catch {
    $("providerPreset").value = "freellmapi";
    $("agentBaseUrl").value = "http://127.0.0.1:31415/v1";
  }
  updateModelBar();
}

async function loadAgents() {
  loadAiCfg();
}

function applySelectedAgent() {
  saveAiCfg();
}

function showConnStatus(cls, text) {
  const el = $("connTestResult");
  el.className = `conn-result ${cls}`;
  el.textContent = text;
}

async function testConnection() {
  saveAiCfg();
  const baseUrl = $("agentBaseUrl").value.trim();
  const apiKey = $("agentApiKey").value.trim();
  const model = $("agentModel").value.trim();
  if (!baseUrl) return showConnStatus("err", "Base URL wajib diisi.");
  showConnStatus("loading", "Menguji koneksi, API Key & model...");
  try {
    const res = await invoke("test_agent_connection", { baseUrl, apiKey, model });
    if (res.ok) {
      if (res.model_used && !model) {
        $("agentModel").value = res.model_used;
        saveAiCfg();
      }
      showConnStatus("ok", res.message);
      setMsg(`Koneksi AI OK (${res.latency_ms} ms)`);
    } else {
      showConnStatus("err", res.message);
      setMsg("Tes koneksi gagal.");
    }
  } catch (err) {
    showConnStatus("err", String(err));
    setMsg("Tes koneksi error.");
  }
}

async function fetchModels() {
  saveAiCfg();
  const baseUrl = $("agentBaseUrl").value.trim();
  const apiKey = $("agentApiKey").value.trim();
  if (!baseUrl) return showConnStatus("err", "Isi Base URL terlebih dahulu.");
  showConnStatus("loading", "Mengambil daftar model...");
  try {
    const models = await invoke("fetch_agent_models", { baseUrl, apiKey });
    if (!models.length) {
      showConnStatus("err", "Server merespons tapi daftar model kosong.");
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
    if (!$("agentModel").value.trim() || !models.includes($("agentModel").value.trim())) {
      $("agentModel").value = models[0];
    } else {
      sel.value = $("agentModel").value.trim();
    }
    saveAiCfg();
    showConnStatus("ok", `${models.length} model berhasil diambil dari server.`);
    setMsg(`${models.length} model ditemukan!`);
  } catch (err) {
    showConnStatus("err", String(err));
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
  saveAiCfg();
  const emptyEl = $("chatBox").querySelector(".agent-empty");
  if (emptyEl) emptyEl.remove();
  $("agentPrompt").value = "";
  addMsg("user", prompt);
  const thinkEl = document.createElement("div");
  thinkEl.className = "msg thinking";
  thinkEl.textContent = "AI sedang berpikir...";
  $("chatBox").appendChild(thinkEl);
  $("chatBox").scrollTop = $("chatBox").scrollHeight;

  let sys = "Kamu adalah agen coding yang ringkas, akurat, dan berbahasa Indonesia. Jika memberi kode, bungkus dengan blok ```bahasa.";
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
  if (!state.root) return openFolderPicker();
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
$("btnRestartPty").onclick = startPty;
$("providerPreset").onchange = (e) => {
  const p = PROVIDERS[e.target.value];
  if (p && e.target.value !== "custom") {
    $("agentBaseUrl").value = p.baseUrl;
    if (p.model !== undefined) $("agentModel").value = p.model;
  }
  saveAiCfg();
};
$("btnFetchModels").onclick = fetchModels;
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
  renderAgentCatalog();
  renderBuiltinExts();
  renderRecentFolders();

  await listen("pty-output", (e) => term.write(e.payload));
  const root = await invoke("get_initial_root");
  state.root = root.path;
  state.rootName = root.name;
  if (root.path) {
    $("topProjectName").textContent = root.name;
    $("stRoot").textContent = `KODEXLR — ${root.name}`;
    pushRecentFolder(root.path);
    state.agentsMd = await invoke("load_agents_md", { root: state.root });
    $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";
    await refreshGit();
  } else {
    $("topProjectName").textContent = "KODEXLR";
    $("stRoot").textContent = "KODEXLR";
  }
  await loadTree();
  await loadAgents();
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
    { name: "FreeLLMAPI Lokal", preset: "freellmapi", url: "http://127.0.0.1:31415/v1" },
    { name: "Ollama Lokal", preset: "ollama", url: "http://localhost:11434/v1" },
    { name: "LM Studio Lokal", preset: "lmstudio", url: "http://localhost:1234/v1" },
  ];
  for (const loc of locals) {
    try {
      const models = await invoke("fetch_agent_models", { baseUrl: loc.url, apiKey: $("agentApiKey").value.trim() });
      if (models.length) {
        $("agentBaseUrl").value = loc.url;
        $("providerPreset").value = loc.preset;
        saveAiCfg();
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
        showConnStatus("ok", `${loc.name} terdeteksi (${models.length} model).`);
        setMsg(`${loc.name} terdeteksi (${models.length} model).`);
        return;
      }
    } catch {}
  }
  showConnStatus("err", "Tidak menemukan FreeLLMAPI (:31415), Ollama (:11434), atau LM Studio (:1234) aktif.");
  setMsg("Server AI lokal tidak terdeteksi.");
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


$("btnTestConn").onclick = testConnection;
$("btnToggleKey").onclick = () => {
  const inp = $("agentApiKey");
  inp.type = inp.type === "password" ? "text" : "password";
};
$("agentApiKey").oninput = saveAiCfg;
$("agentModelSelect").onchange = (e) => {
  $("agentModel").value = e.target.value;
  saveAiCfg();
};


// UI Scale (Zoom)
$("setUiScale").oninput = (e) => {
  savePrefs({ uiScale: Number(e.target.value) });
  setTimeout(() => fitAddon.fit(), 30);
};

// Interactive Drag-to-Resize Splitters (double-click to reset)
function wireColSplitter(el, side) {
  el.addEventListener("dblclick", () => {
    const def = side === "left" ? 230 : 300;
    savePrefs(side === "left" ? { sideW: def } : { agentW: def });
    setTimeout(() => fitAddon.fit(), 30);
  });
  el.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const isRightLayout = $("workspace").classList.contains("side-right");
    const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(side === "left" ? "--side-w" : "--agent-w")) || (side === "left" ? 230 : 300);
    el.classList.add("dragging");
    document.body.classList.add("resizing-col");
    const onMove = (ev) => {
      let dx = ev.clientX - startX;
      if (isRightLayout) dx = -dx;
      const next = side === "left" ? cur + dx : cur - dx;
      const clamped = Math.max(150, Math.min(540, Math.round(next)));
      document.documentElement.style.setProperty(side === "left" ? "--side-w" : "--agent-w", `${clamped}px`);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      el.classList.remove("dragging");
      document.body.classList.remove("resizing-col");
      const finalVal = parseInt(getComputedStyle(document.documentElement).getPropertyValue(side === "left" ? "--side-w" : "--agent-w"), 10);
      savePrefs(side === "left" ? { sideW: finalVal } : { agentW: finalVal });
      fitAddon.fit();
      invoke("pty_resize", { rows: term.rows, cols: term.cols }).catch(() => {});
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });
}

function wireRowSplitter(el) {
  el.addEventListener("dblclick", () => {
    savePrefs({ termH: 210 });
    setTimeout(() => fitAddon.fit(), 30);
  });
  el.addEventListener("mousedown", (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const cur = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--term-h")) || 210;
    el.classList.add("dragging");
    document.body.classList.add("resizing-row");
    const onMove = (ev) => {
      const next = cur - (ev.clientY - startY);
      const clamped = Math.max(100, Math.min(520, Math.round(next)));
      document.documentElement.style.setProperty("--term-h", `${clamped}px`);
    };
    const onUp = () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      el.classList.remove("dragging");
      document.body.classList.remove("resizing-row");
      const finalVal = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--term-h"), 10);
      savePrefs({ termH: finalVal });
      fitAddon.fit();
      invoke("pty_resize", { rows: term.rows, cols: term.cols }).catch(() => {});
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
  });
}

wireColSplitter($("splitSide"), "left");
wireColSplitter($("splitAgent"), "right");
wireRowSplitter($("splitTerm"));

init();
