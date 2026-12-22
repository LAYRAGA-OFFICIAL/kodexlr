# KODEXLR

Editor kode desktop ultra-ringan bergaya **VS Code / VSCodium** yang dibangun dengan **Rust + Tauri v2**, **CodeMirror 6**, **`ignore` (basis ripgrep)**, **`portable-pty` + `xterm.js`**, serta **Agent Host modular** tanpa Electron dan tanpa telemetri.

## Dioptimalkan untuk Laptop RAM 4 GB
- **Build `.exe` lewat GitHub Actions** (tidak perlu install Visual Studio Build Tools atau compile Rust di laptop).
- **Terminal PTY *lazy-load***: shell PowerShell hanya dijalankan saat panel terminal dibuka (`Ctrl+J`).
- **Syntax highlighting *lazy-load***: modul bahasa hanya dimuat saat file bahasanya dibuka.
- **Preset Agen Cloud Ringan**: tersedia `groq-llama.json` dan `openrouter-free.json` (plus `ollama-qwen.json` untuk komputer RAM besar).

## Fitur Utama (v0.1.1)
- **Explorer**: Tree folder/file cepat (melewati `node_modules`, `.git`, `target`, `dist`, `build`, dll.), buat file/folder, rename, dan hapus.
- **Editor (CodeMirror 6)**: Multi-tab, syntax highlighting (Rust, JS/TS, HTML, CSS, PHP, Python, SQL, JSON, Markdown), `Ctrl+S`, nomor baris, status bahasa & kursor.
- **Quick Open & Command Palette**: `Ctrl+P` buka file cepat, `Ctrl+Shift+P` perintah.
- **Global Search**: Berbasis crate `ignore` (menghormati `.gitignore`).
- **Source Control (Git)**: Branch aktif, status file, diff, stage, dan commit.
- **Terminal Terintegrasi (PTY)**: `portable-pty` + `xterm.js` (`Ctrl+J`).
- **Agent Host Modular**: Auto-baca `AGENTS.md` + manifest `*.json` di `.kodexlr/agents/` atau `agents/`.
- **Diff Viewer Accept / Reject**: Review perubahan agen AI dengan `@codemirror/merge` sebelum menimpa file.

## Cara Build `.exe` Gratis di GitHub Actions
1. Buat repository baru di GitHub bernama `kodexlr`.
2. Push seluruh isi folder ini (termasuk `.github/workflows/build.yml`) ke branch `main`.
3. Buka tab **Actions** → pilih **Build KODEXLR Windows** → tunggu selesai.
4. Scroll ke bagian **Artifacts** → unduh **`KODEXLR-windows-x64`**, ekstrak, lalu jalankan `kodexlr.exe`.

## Membuka Folder dari Terminal
```cmd
kodexlr.exe "D:\path\ke\project-kamu"
```
