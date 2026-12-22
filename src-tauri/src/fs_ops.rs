use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const IGNORE_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    "target",
    "dist",
    "build",
    ".next",
    "__pycache__",
    "vendor",
];

#[derive(Serialize)]
pub struct RootInfo {
    pub name: String,
    pub path: String,
}

#[derive(Serialize)]
pub struct EntryItem {
    pub name: String,
    pub path: String,
    pub kind: String,
}

fn clean_path_str(p: &Path) -> String {
    let s = p.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        s
    }
}

pub fn safe_join(root: &str, rel: &str) -> Result<PathBuf, String> {
    let base = Path::new(root)
        .canonicalize()
        .map_err(|e| format!("Folder root tidak valid: {}", e))?;
    let mut target = base;
    for comp in Path::new(rel).components() {
        match comp {
            Component::Normal(part) => target.push(part),
            Component::CurDir => {}
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err("Akses path di luar folder project ditolak.".into());
            }
        }
    }
    Ok(target)
}

#[tauri::command]
pub fn get_initial_root() -> Result<RootInfo, String> {
    let arg_path = std::env::args().nth(1);
    let root = match arg_path {
        Some(p) if Path::new(&p).is_dir() => PathBuf::from(p),
        _ => {
            let cur = std::env::current_dir().map_err(|e| e.to_string())?;
            let lower = cur.to_string_lossy().to_lowercase();
            if lower.ends_with(r"\windows\system32") || lower.ends_with("/windows/system32") {
                return Ok(RootInfo {
                    name: String::new(),
                    path: String::new(),
                });
            }
            cur
        }
    };
    let canonical = root.canonicalize().unwrap_or(root);
    let name = canonical
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| clean_path_str(&canonical));
    Ok(RootInfo {
        name,
        path: clean_path_str(&canonical),
    })
}

#[tauri::command]
pub fn list_dir(root: String, rel: String) -> Result<Vec<EntryItem>, String> {
    let dir = safe_join(&root, &rel)?;
    let base = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let entries = fs::read_dir(&dir).map_err(|e| e.to_string())?;

    let mut items = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        let is_dir = path.is_dir();
        if is_dir && IGNORE_DIRS.contains(&name.as_str()) {
            continue;
        }
        let rel_path = path
            .strip_prefix(&base)
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        items.push(EntryItem {
            name,
            path: rel_path,
            kind: if is_dir { "dir".into() } else { "file".into() },
        });
    }

    items.sort_by(|a, b| match (a.kind.as_str(), b.kind.as_str()) {
        ("dir", "file") => std::cmp::Ordering::Less,
        ("file", "dir") => std::cmp::Ordering::Greater,
        _ => a.name.to_lowercase().cmp(&b.name.to_lowercase()),
    });
    Ok(items)
}

#[tauri::command]
pub fn list_all_files(root: String) -> Result<Vec<String>, String> {
    let base = Path::new(&root).canonicalize().map_err(|e| e.to_string())?;
    let walker = WalkBuilder::new(&base)
        .hidden(false)
        .git_ignore(true)
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            !(e.file_type().map(|t| t.is_dir()).unwrap_or(false)
                && IGNORE_DIRS.contains(&name.as_ref()))
        })
        .build();

    let mut files = Vec::new();
    for result in walker.flatten() {
        if files.len() >= 2000 {
            break;
        }
        let path = result.path();
        if path.is_file() {
            if let Ok(rel) = path.strip_prefix(&base) {
                files.push(rel.to_string_lossy().replace('\\', "/"));
            }
        }
    }
    files.sort();
    Ok(files)
}

#[tauri::command]
pub fn read_file(root: String, rel: String) -> Result<String, String> {
    let path = safe_join(&root, &rel)?;
    let meta = fs::metadata(&path).map_err(|e| e.to_string())?;
    if meta.len() > 3 * 1024 * 1024 {
        return Err("File melebihi batas editor ringan (3 MB).".into());
    }
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_file(root: String, rel: String, content: String) -> Result<(), String> {
    let path = safe_join(&root, &rel)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn create_dir(root: String, rel: String) -> Result<(), String> {
    let path = safe_join(&root, &rel)?;
    fs::create_dir_all(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn rename_path(root: String, old_rel: String, new_rel: String) -> Result<(), String> {
    let src = safe_join(&root, &old_rel)?;
    let dst = safe_join(&root, &new_rel)?;
    if let Some(parent) = dst.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::rename(src, dst).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_path(root: String, rel: String) -> Result<(), String> {
    let path = safe_join(&root, &rel)?;
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| e.to_string())
    } else {
        fs::remove_file(path).map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn inspect_folder(path: String) -> Result<RootInfo, String> {
    let p = PathBuf::from(&path);
    if !p.is_dir() {
        return Err(format!("Folder tidak ditemukan: {}", path));
    }
    let canonical = p.canonicalize().unwrap_or(p);
    let name = canonical
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| canonical.to_string_lossy().to_string());
    Ok(RootInfo {
        name,
        path: clean_path_str(&canonical),
    })
}

#[tauri::command]
pub fn open_folder_dialog() -> Result<Option<RootInfo>, String> {
    if !cfg!(target_os = "windows") {
        return Err("Dialog folder bawaan saat ini hanya aktif di Windows.".into());
    }
    let script = "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.Description = 'Pilih folder project untuk dibuka di KODEXLR'; if ($f.ShowDialog() -eq 'OK') { Write-Output $f.SelectedPath }";
    let out = std::process::Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", script])
        .output()
        .map_err(|e| format!("Gagal membuka dialog folder: {}", e))?;
    let selected = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if selected.is_empty() {
        return Ok(None);
    }
    inspect_folder(selected).map(Some)
}
