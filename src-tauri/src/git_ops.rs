use serde::Serialize;
use std::process::Command;

#[derive(Serialize)]
pub struct GitFileStatus {
    pub code: String,
    pub path: String,
}

#[derive(Serialize)]
pub struct GitInfo {
    pub is_repo: bool,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
}

fn run_git(root: &str, args: &[&str]) -> Result<(i32, String, String), String> {
    let mut cmd = Command::new("git");
    cmd.args(args).current_dir(root);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Git tidak ditemukan atau gagal dijalankan: {}", e))?;
    Ok((
        out.status.code().unwrap_or(-1),
        String::from_utf8_lossy(&out.stdout).to_string(),
        String::from_utf8_lossy(&out.stderr).to_string(),
    ))
}

#[tauri::command]
pub fn git_info(root: String) -> Result<GitInfo, String> {
    let (code, branch_out, _) = run_git(&root, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    if code != 0 {
        return Ok(GitInfo {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }
    let (_, status_out, _) = run_git(&root, &["status", "--porcelain"])?;
    let mut files = Vec::new();
    for line in status_out.lines() {
        if line.len() >= 4 {
            files.push(GitFileStatus {
                code: line[0..2].trim().to_string(),
                path: line[3..].trim().to_string(),
            });
        }
    }
    Ok(GitInfo {
        is_repo: true,
        branch: branch_out.trim().to_string(),
        files,
    })
}

#[tauri::command]
pub fn git_diff(root: String, path: String) -> Result<String, String> {
    let (_, out, err) = run_git(&root, &["diff", "--", &path])?;
    if !out.is_empty() {
        return Ok(out);
    }
    let (_, cached, _) = run_git(&root, &["diff", "--cached", "--", &path])?;
    if !cached.is_empty() {
        return Ok(cached);
    }
    Ok(err)
}

#[tauri::command]
pub fn git_stage(root: String, path: String) -> Result<(), String> {
    let (code, _, err) = run_git(&root, &["add", "--", &path])?;
    if code != 0 {
        return Err(err);
    }
    Ok(())
}

#[tauri::command]
pub fn git_unstage(root: String, path: String) -> Result<(), String> {
    let (code, _, err) = run_git(&root, &["reset", "HEAD", "--", &path])?;
    if code != 0 {
        return Err(err);
    }
    Ok(())
}

#[tauri::command]
pub fn git_commit(root: String, message: String) -> Result<String, String> {
    let msg = message.trim();
    if msg.is_empty() {
        return Err("Pesan commit tidak boleh kosong.".into());
    }
    let (code, out, err) = run_git(&root, &["commit", "-m", msg])?;
    if code != 0 {
        return Err(format!("{}{}", out, err));
    }
    Ok(out)
}

#[tauri::command]
pub fn git_stage_all(root: String) -> Result<(), String> {
    let (code, _, err) = run_git(&root, &["add", "-A"])?;
    if code != 0 {
        return Err(err);
    }
    Ok(())
}
