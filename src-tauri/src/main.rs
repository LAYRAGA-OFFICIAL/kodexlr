#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agents;
mod fs_ops;
mod git_ops;
mod os_integration;
mod pty_ops;
mod search_ops;

use pty_ops::PtyState;

fn main() {
    tauri::Builder::default()
        .manage(PtyState::default())
        .invoke_handler(tauri::generate_handler![
            fs_ops::get_initial_root,
            fs_ops::inspect_folder,
            fs_ops::open_folder_dialog,
            fs_ops::list_dir,
            fs_ops::list_all_files,
            fs_ops::read_file,
            fs_ops::write_file,
            fs_ops::create_dir,
            fs_ops::rename_path,
            fs_ops::delete_path,
            search_ops::search_text,
            git_ops::git_info,
            git_ops::git_diff,
            git_ops::git_stage,
            git_ops::git_stage_all,
            git_ops::git_unstage,
            git_ops::git_commit,
            pty_ops::pty_start,
            pty_ops::pty_write,
            pty_ops::pty_resize,
            pty_ops::pty_kill,
            agents::load_agents_md,
            agents::list_agents,
            agents::save_agent_manifest,
            agents::delete_agent_manifest,
            agents::fetch_agent_models,
            agents::test_agent_connection,
            agents::search_openvsx,
            agents::ask_agent,
            os_integration::check_windows_integration,
            os_integration::register_windows_integration,
            os_integration::unregister_windows_integration,
        ])
        .run(tauri::generate_context!())
        .expect("Gagal menjalankan KODEXLR");
}
