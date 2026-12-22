use std::process::Command;

#[tauri::command]
pub fn check_windows_integration() -> Result<bool, String> {
    if !cfg!(target_os = "windows") {
        return Ok(false);
    }
    let out = Command::new("reg")
        .args(["query", r"HKCU\Software\Classes\Directory\shell\KODEXLR"])
        .output()
        .map_err(|e| e.to_string())?;
    Ok(out.status.success())
}

#[tauri::command]
pub fn register_windows_integration() -> Result<String, String> {
    if !cfg!(target_os = "windows") {
        return Err("Integrasi klik kanan hanya untuk Windows.".into());
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe_str = exe.to_string_lossy().to_string();
    let exe_dir = exe
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let keys = [
        (r"HKCU\Software\Classes\Directory\shell\KODEXLR", format!(r#""{}" "%1""#, exe_str)),
        (r"HKCU\Software\Classes\Directory\Background\shell\KODEXLR", format!(r#""{}" "%V""#, exe_str)),
    ];

    for (base_key, cmd_val) in keys {
        let _ = Command::new("reg")
            .args(["add", base_key, "/ve", "/d", "Open with KODEXLR", "/f"])
            .output()
            .map_err(|e| e.to_string())?;
        let _ = Command::new("reg")
            .args(["add", base_key, "/v", "Icon", "/d", &exe_str, "/f"])
            .output()
            .map_err(|e| e.to_string())?;
        let sub_cmd = format!(r"{}\command", base_key);
        let _ = Command::new("reg")
            .args(["add", &sub_cmd, "/ve", "/d", &cmd_val, "/f"])
            .output()
            .map_err(|e| e.to_string())?;
    }

    if !exe_dir.is_empty() {
        let escaped_dir = exe_dir.replace('\'', "''");
        let ps = format!(
            "$p = [Environment]::GetEnvironmentVariable('Path','User'); if (-not $p) {{ $p = '' }}; if (($p -split ';') -notcontains '{d}') {{ [Environment]::SetEnvironmentVariable('Path', ($p.TrimEnd(';') + ';{d}').TrimStart(';'), 'User') }}",
            d = escaped_dir
        );
        let _ = Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps])
            .output();
    }

    Ok("Menu klik kanan 'Open with KODEXLR' & CLI 'kodexlr .' aktif! Buka ulang CMD/Explorer.".into())
}

#[tauri::command]
pub fn unregister_windows_integration() -> Result<String, String> {
    if !cfg!(target_os = "windows") {
        return Ok("Tidak berlaku di OS ini.".into());
    }
    let _ = Command::new("reg")
        .args(["delete", r"HKCU\Software\Classes\Directory\shell\KODEXLR", "/f"])
        .output();
    let _ = Command::new("reg")
        .args(["delete", r"HKCU\Software\Classes\Directory\Background\shell\KODEXLR", "/f"])
        .output();
    Ok("Menu klik kanan KODEXLR berhasil dihapus.".into())
}
