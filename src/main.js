import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { KodexEditor, detectLangName } from "./editor.js";

const $ = (id) => document.getElementById(id);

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
  theme: { background: "#181818", foreground: "#d4d4d4" },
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

term.onData((data) => {
  invoke("pty_write", { data }).catch(() => {});
});
window.addEventListener("resize", () => {
  fitAddon.fit();
  invoke("pty_resize", { rows: term.rows, cols: term.cols }).catch(() => {});
});

function renderTabs() {
  const el = $("tabs");
  el.innerHTML = "";
  for (const p of state.openTabs) {
    const info = state.files.get(p);
    const tab = document.createElement("div");
    tab.className = "tab" + (p === state.activePath ? " active" : "");
    tab.innerHTML = `<span>${p.split("/").pop()}${info?.dirty ? " *" : ""}</span><span class="close">&times;</span>`;
    tab.onclick = (e) => (e.target.classList.contains("close") ? closeTab(p) : switchTab(p));
    el.appendChild(tab);
  }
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
    label.textContent = isDir ? `${isOpen ? "▾" : "▸"} ${it.name}` : `  ${it.name}`;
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
    btnDel.textContent = "🗑";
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
  $("stBranch").textContent = `🌿 ${info.branch}`;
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
    btnStage.title = "Stage";
    btnStage.onclick = async () => {
      await invoke("git_stage", { root: state.root, path: f.path });
      refreshGit();
    };

    const btnDiff = document.createElement("button");
    btnDiff.className = "sm";
    btnDiff.textContent = "Diff";
    btnDiff.onclick = async () => {
      const diffText = await invoke("git_diff", { root: state.root, path: f.path });
      term.write(`\r\n--- git diff ${f.path} ---\r\n${diffText.replace(/\n/g, "\r\n")}\r\n`);
    };

    row.append(code, p, btnDiff, btnStage);
    box.appendChild(row);
  }
}

async function loadAgents() {
  state.agents = await invoke("list_agents", { root: state.root });
  if (!state.agents.length) {
    state.agents = [
      {
        id: "ollama-qwen-coder",
        name: "Qwen 2.5 Coder (Ollama Lokal)",
        baseUrl: "http://localhost:11434/v1",
        model: "qwen2.5-coder:7b",
        requiresApiKey: false,
        systemPrompt: "Kamu adalah agen coding yang ringkas, akurat, dan berbahasa Indonesia.",
      },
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

function applySelectedAgent() {
  const a = state.agents.find((x) => x.id === $("agentSelect").value) || state.agents[0];
  if (!a) return;
  $("agentBaseUrl").value = a.baseUrl;
  $("agentModel").value = a.model;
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
  div.textContent = text;
  if (cls === "agent") {
    const m = text.match(/```[\w-]*\n([\s\S]*?)```/);
    if (m) {
      const btn = document.createElement("button");
      btn.className = "sm primary";
      btn.style.marginTop = "6px";
      btn.textContent = "Review Diff & Terapkan";
      btn.onclick = () => {
        if (!state.activePath) return setMsg("Buka file dulu sebelum menerapkan kode.");
        openDiffReview(state.activePath, m[1]);
      };
      div.append(document.createElement("br"), btn);
    }
  }
  box.appendChild(div);
  box.scrollTop = box.scrollHeight;
}

async function sendAgent() {
  const prompt = $("agentPrompt").value.trim();
  if (!prompt) return;
  $("agentPrompt").value = "";
  addMsg("user", prompt);

  const selected = state.agents.find((x) => x.id === $("agentSelect").value);
  let sys = selected?.systemPrompt || "Kamu adalah agen coding yang ringkas, akurat, dan berbahasa Indonesia.";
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
    addMsg("agent", reply);
    setMsg("Siap");
  } catch (err) {
    addMsg("err", String(err));
    setMsg("Gagal menghubungi agen");
  }
}

function switchSide(side) {
  const titles = { files: "EXPLORER", search: "SEARCH", git: "SOURCE CONTROL", agents: "AGENTS" };
  $("sideTitle").textContent = titles[side];
  $("paneFiles").classList.toggle("hidden", side !== "files");
  $("paneSearch").classList.toggle("hidden", side !== "search");
  $("paneGit").classList.toggle("hidden", side !== "git");
  $("paneAgents").classList.toggle("hidden", side !== "agents");
  $("sideActions").classList.toggle("hidden", side !== "files");
  document.querySelectorAll(".act-btn[data-side]").forEach((b) => {
    b.classList.toggle("active", b.dataset.side === side);
  });
  if (side === "git") refreshGit();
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
    d.textContent = it.label;
    d.onclick = () => {
      $("modalBg").classList.add("hidden");
      it.run();
    };
    box.appendChild(d);
  }
}

const COMMANDS = [
  { label: "File: Simpan (Ctrl+S)", run: saveActiveFile },
  { label: "File: Quick Open (Ctrl+P)", run: () => openQuickOpen() },
  { label: "View: Toggle Terminal (Ctrl+J)", run: toggleTerminal },
  { label: "View: Toggle Panel AI Agent", run: () => $("workspace").classList.toggle("no-agent") },
  { label: "Search: Cari Global", run: () => { switchSide("search"); $("searchInput").focus(); } },
  { label: "Git: Refresh Status", run: () => switchSide("git") },
  {
    label: "Agent: Muat ulang AGENTS.md & Manifest",
    run: async () => {
      state.agentsMd = await invoke("load_agents_md", { root: state.root });
      $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";
      await loadAgents();
    },
  },
];

async function openQuickOpen() {
  const files = await invoke("list_all_files", { root: state.root });
  openModal("Buka file di project...", files.map((p) => ({ label: p, run: () => openFile(p) })));
}

document.querySelectorAll(".act-btn[data-side]").forEach((b) => {
  b.onclick = () => switchSide(b.dataset.side);
});
$("btnToggleTerm").onclick = toggleTerminal;
$("btnToggleAgent").onclick = () => $("workspace").classList.toggle("no-agent");
$("btnRefresh").onclick = () => loadTree();
$("btnNewFile").onclick = async () => {
  const rel = prompt("Nama file baru (contoh: src/utils.rs):");
  if (!rel) return;
  await invoke("write_file", { root: state.root, rel, content: "" });
  await loadTree();
  await openFile(rel);
};
$("btnNewDir").onclick = async () => {
  const rel = prompt("Nama folder baru:");
  if (!rel) return;
  await invoke("create_dir", { root: state.root, rel });
  await loadTree();
};
$("searchInput").onkeydown = (e) => e.key === "Enter" && doSearch();
$("btnCommit").onclick = async () => {
  const message = $("commitMsg").value.trim();
  try {
    await invoke("git_commit", { root: state.root, message });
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
  if (!manifest.id || !manifest.baseUrl || !manifest.model) {
    return setMsg("ID, Base URL, dan Model wajib diisi.");
  }
  await invoke("save_agent_manifest", { root: state.root, manifest });
  setMsg(`Agen ${manifest.id} tersimpan.`);
  await loadAgents();
};
$("btnRestartPty").onclick = startPty;
$("agentSelect").onchange = applySelectedAgent;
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

document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "s") {
    e.preventDefault();
    saveActiveFile();
  } else if (mod && e.shiftKey && e.key.toLowerCase() === "p") {
    e.preventDefault();
    openModal("Command Palette...", COMMANDS);
  } else if (mod && e.key.toLowerCase() === "p") {
    e.preventDefault();
    openQuickOpen();
  } else if (mod && e.key.toLowerCase() === "j") {
    e.preventDefault();
    toggleTerminal();
  } else if (e.key === "Escape") {
    $("modalBg").classList.add("hidden");
  }
});

async function init() {
  const root = await invoke("get_initial_root");
  state.root = root.path;
  state.rootName = root.name;
  $("stRoot").textContent = `KODEXLR — ${root.name}`;

  await listen("pty-output", (e) => term.write(e.payload));

  state.agentsMd = await invoke("load_agents_md", { root: state.root });
  $("agentsMdBadge").textContent = state.agentsMd ? "AGENTS.md" : "";

  await loadTree();
  await loadAgents();
  await refreshGit();
  setMsg("Siap");
}

init();
