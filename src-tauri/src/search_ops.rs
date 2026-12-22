use crate::fs_ops::IGNORE_DIRS;
use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::path::Path;

#[derive(Serialize)]
pub struct SearchHit {
    pub path: String,
    pub line: usize,
    pub text: String,
}

#[tauri::command]
pub fn search_text(root: String, query: String, case_sensitive: bool) -> Result<Vec<SearchHit>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() || root.trim().is_empty() {
        return Ok(Vec::new());
    }
    let needle = if case_sensitive {
        trimmed.to_string()
    } else {
        trimmed.to_lowercase()
    };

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

    let mut hits = Vec::new();
    for entry in walker.flatten() {
        if hits.len() >= 200 {
            break;
        }
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Ok(meta) = fs::metadata(path) else { continue };
        if meta.len() > 1024 * 1024 {
            continue;
        }
        let Ok(content) = fs::read_to_string(path) else { continue };
        let rel = path
            .strip_prefix(&base)
            .unwrap_or(path)
            .to_string_lossy()
            .replace('\\', "/");

        for (idx, line) in content.lines().enumerate() {
            let matched = if case_sensitive {
                line.contains(&needle)
            } else {
                line.to_lowercase().contains(&needle)
            };
            if matched {
                hits.push(SearchHit {
                    path: rel.clone(),
                    line: idx + 1,
                    text: line.chars().take(180).collect(),
                });
                if hits.len() >= 200 {
                    break;
                }
            }
        }
    }

    Ok(hits)
}
