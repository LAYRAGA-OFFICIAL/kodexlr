# AGENTS.md — KODEXLR

Panduan singkat untuk agen AI yang membantu mengembangkan repository **KODEXLR**.

## Tujuan Utama
- Pertahankan konsumsi RAM dan ukuran binary sekecil mungkin (target ramah laptop RAM 4 GB).
- Hindari dependensi berat (tanpa Electron, tanpa Monaco penuh, tanpa telemetri).

## Struktur Proyek
- `src-tauri/src/` — Backend Rust (`fs_ops.rs`, `search_ops.rs`, `git_ops.rs`, `pty_ops.rs`, `agents.rs`, `main.rs`).
- `src-tauri/icons/` — Ikon aplikasi burung hantu KODEXLR (`.png` & `.ico`).
- `src/` — Frontend ringan (Vite + CodeMirror 6 + `@codemirror/merge` + `xterm.js`).
- `agents/` — Manifest agen AI bawaan dalam format JSON.
- `.github/workflows/build.yml` — Workflow build `kodexlr.exe` otomatis di GitHub Actions.

## Aturan Perubahan Kode
- Setiap perubahan pada command Rust di `src-tauri/src/` harus tetap sinkron dengan pemanggilan `invoke(...)` di `src/main.js`.
- Fitur berat (language highlighter, terminal PTY, konektor agen) wajib bersifat *lazy-load*.
- Jangan menambahkan proses latar belakang yang tidak dibutuhkan saat startup.
