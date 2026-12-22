use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize, Deserialize, Clone)]
pub struct AgentManifest {
    pub id: String,
    pub name: String,
    #[serde(rename = "baseUrl")]
    pub base_url: String,
    pub model: String,
    #[serde(default, rename = "requiresApiKey")]
    pub requires_api_key: bool,
    #[serde(default, rename = "systemPrompt")]
    pub system_prompt: String,
}

#[derive(Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[tauri::command]
pub fn load_agents_md(root: String) -> Result<String, String> {
    let path = Path::new(&root).join("AGENTS.md");
    if !path.is_file() {
        return Ok(String::new());
    }
    fs::read_to_string(path).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_agents(root: String) -> Result<Vec<AgentManifest>, String> {
    let mut list = Vec::new();
    let dirs = [
        Path::new(&root).join(".kodexlr").join("agents"),
        PathBuf::from("agents"),
    ];

    for dir in dirs {
        let Ok(entries) = fs::read_dir(&dir) else { continue };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|s| s.to_str()) == Some("json") {
                if let Ok(raw) = fs::read_to_string(&p) {
                    if let Ok(manifest) = serde_json::from_str::<AgentManifest>(&raw) {
                        if !list.iter().any(|a: &AgentManifest| a.id == manifest.id) {
                            list.push(manifest);
                        }
                    }
                }
            }
        }
    }
    Ok(list)
}

#[tauri::command]
pub fn save_agent_manifest(root: String, manifest: AgentManifest) -> Result<(), String> {
    let dir = Path::new(&root).join(".kodexlr").join("agents");
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let safe_id: String = manifest
        .id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    if safe_id.is_empty() {
        return Err("ID agen tidak valid.".into());
    }
    let path = dir.join(format!("{}.json", safe_id));
    let json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    fs::write(path, json).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn ask_agent(
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
) -> Result<String, String> {
    let endpoint = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let client = reqwest::Client::new();
    let mut req = client.post(&endpoint).json(&serde_json::json!({
        "model": model,
        "messages": messages,
        "temperature": 0.2
    }));
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Gagal konek ke agen: {}", e))?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;

    if !status.is_success() {
        let msg = body["error"]["message"]
            .as_str()
            .unwrap_or("Request ke agen gagal.");
        return Err(format!("HTTP {}: {}", status, msg));
    }

    Ok(body["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .to_string())
}
