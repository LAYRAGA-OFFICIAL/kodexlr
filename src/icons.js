const FOLDER_COLORS = {
  src: "#4fc3f7",
  app: "#4fc3f7",
  components: "#81c784",
  pages: "#64b5f6",
  views: "#64b5f6",
  assets: "#ffb74d",
  images: "#ffb74d",
  icons: "#ffd54f",
  public: "#4db6ac",
  styles: "#ba68c8",
  css: "#ba68c8",
  utils: "#90a4ae",
  helpers: "#90a4ae",
  agents: "#38bdf8",
  ".kodexlr": "#38bdf8",
  ".github": "#b0bec5",
  ".vscode": "#007acc",
  scripts: "#aed581",
  tests: "#e57373",
  docs: "#4dd0e1",
  config: "#a1887f",
};

const FILE_BADGES = {
  rs: { c: "#dea584", t: "RS" },
  toml: { c: "#9c4221", t: "TM" },
  js: { c: "#f7df1e", t: "JS", dark: true },
  mjs: { c: "#f7df1e", t: "JS", dark: true },
  cjs: { c: "#f7df1e", t: "JS", dark: true },
  jsx: { c: "#61dafb", t: "JX", dark: true },
  ts: { c: "#3178c6", t: "TS" },
  tsx: { c: "#3178c6", t: "TX" },
  html: { c: "#e44d26", t: "H" },
  htm: { c: "#e44d26", t: "H" },
  css: { c: "#2965f1", t: "C" },
  scss: { c: "#cc6699", t: "SC" },
  json: { c: "#fbc02d", t: "{}", dark: true },
  md: { c: "#42a5f5", t: "M↓" },
  py: { c: "#3776ab", t: "PY" },
  php: { c: "#777bb4", t: "P" },
  sql: { c: "#e38c00", t: "SQ" },
  yml: { c: "#cb171e", t: "YM" },
  yaml: { c: "#cb171e", t: "YM" },
  xml: { c: "#f48024", t: "XM" },
  sh: { c: "#4eaa25", t: "SH" },
  bat: { c: "#89d185", t: "BT", dark: true },
  cmd: { c: "#89d185", t: "CM", dark: true },
  ps1: { c: "#012456", t: "PS" },
  exe: { c: "#00a4ef", t: "EX" },
  ico: { c: "#ab47bc", t: "IC" },
  png: { c: "#26a69a", t: "IM" },
  jpg: { c: "#26a69a", t: "IM" },
  jpeg: { c: "#26a69a", t: "IM" },
  svg: { c: "#ffb13b", t: "SV", dark: true },
  zip: { c: "#8d6e63", t: "ZP" },
  env: { c: "#ecd53f", t: "EN", dark: true },
  txt: { c: "#90a4ae", t: "TX", dark: true },
  lock: { c: "#78909c", t: "LK" },
};

const SPECIAL_FILES = {
  ".gitignore": { c: "#f05032", t: "G" },
  "license": { c: "#f9a825", t: "LI", dark: true },
  "readme.md": { c: "#42a5f5", t: "RM" },
  "agents.md": { c: "#38bdf8", t: "AG", dark: true },
  "cargo.toml": { c: "#dea584", t: "CG", dark: true },
  "package.json": { c: "#8bc34a", t: "NP", dark: true },
  "tauri.conf.json": { c: "#24c8db", t: "TR", dark: true },
};

export function folderIconSvg(name, isOpen) {
  const key = (name || "").toLowerCase();
  const color = FOLDER_COLORS[key] || "#78909c";
  if (isOpen) {
    return `<svg class="mat-icon" viewBox="0 0 24 24" width="16" height="16"><path fill="${color}" d="M19 20H4a2 2 0 0 1-2-2V6c0-1.1.9-2 2-2h6l2 2h7a2 2 0 0 1 2 2H4v10l2.14-8h17.07l-2.28 8.5c-.23.87-1.01 1.5-1.93 1.5Z"/></svg>`;
  }
  return `<svg class="mat-icon" viewBox="0 0 24 24" width="16" height="16"><path fill="${color}" d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2Z"/></svg>`;
}

export function fileIconSvg(name) {
  const lower = (name || "").toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() : "";
  const spec = SPECIAL_FILES[lower] || FILE_BADGES[ext] || { c: "#607d8b", t: "•" };
  const textCol = spec.dark ? "#11161d" : "#ffffff";
  return `<svg class="mat-icon" viewBox="0 0 24 24" width="16" height="16"><rect x="2" y="2" width="20" height="20" rx="4" fill="${spec.c}"/><text x="12" y="15.5" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="8.5" font-weight="700" fill="${textCol}">${spec.t}</text></svg>`;
}

export const UI_ICONS = {
  files: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
  search: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.2" y2="16.2"/></svg>`,
  git: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v7A2.5 2.5 0 0 0 8.5 18H15.5"/><path d="M18 8.5v7"/></svg>`,
  extensions: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`,
  agent: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 2l2.4 5.2L20 9.6l-5.6 2.4L12 17.2 9.6 12 4 9.6l5.6-2.4z"/><circle cx="19" cy="19" r="2"/></svg>`,
  terminal: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>`,
  settings: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .66.26 1.3.73 1.77.47.47 1.11.73 1.77.73H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
};
