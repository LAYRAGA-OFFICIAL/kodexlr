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

fn normalize_base_url(raw: &str) -> String {
    let mut s = raw.trim().trim_end_matches('/').to_string();
    for suffix in ["/chat/completions", "/models"] {
        if let Some(stripped) = s.strip_suffix(suffix) {
            s = stripped.trim_end_matches('/').to_string();
        }
    }
    s
}

#[tauri::command]
pub async fn ask_agent(
    base_url: String,
    api_key: String,
    model: String,
    messages: Vec<ChatMessage>,
) -> Result<String, String> {
    let endpoint = format!("{}/chat/completions", normalize_base_url(&base_url));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())?;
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

#[derive(Serialize)]
pub struct OpenVsxExt {
    pub name: String,
    pub namespace: String,
    pub display_name: String,
    pub description: String,
    pub version: String,
    pub url: String,
}

#[tauri::command]
pub fn delete_agent_manifest(root: String, id: String) -> Result<(), String> {
    let safe_id: String = id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect();
    let p = Path::new(&root)
        .join(".kodexlr")
        .join("agents")
        .join(format!("{}.json", safe_id));
    if p.is_file() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn fetch_agent_models(base_url: String, api_key: String) -> Result<Vec<String>, String> {
    let endpoint = format!("{}/models", normalize_base_url(&base_url));
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()
        .map_err(|e| e.to_string())?;
    let mut req = client.get(&endpoint);
    if !api_key.trim().is_empty() {
        req = req.bearer_auth(api_key.trim());
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Gagal mengambil daftar model: {}", e))?;
    let status = resp.status();
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let msg = body["error"]["message"]
            .as_str()
            .unwrap_or("API mengembalikan error saat memuat model.");
        return Err(format!("HTTP {}: {}", status, msg));
    }
    let mut models = Vec::new();
    if let Some(arr) = body["data"].as_array() {
        for item in arr {
            if let Some(id) = item["id"].as_str() {
                models.push(id.to_string());
            }
        }
    } else if let Some(arr) = body["models"].as_array() {
        for item in arr {
            if let Some(name) = item["name"].as_str() {
                models.push(name.to_string());
            }
        }
    }
    models.sort();
    Ok(models)
}

#[tauri::command]
pub async fn search_openvsx(query: String) -> Result<Vec<OpenVsxExt>, String> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let client = reqwest::Client::new();
    let resp = client
        .get("https://open-vsx.org/api/-/search")
        .query(&[("query", q), ("size", "12")])
        .send()
        .await
        .map_err(|e| format!("Gagal menghubungi Open VSX: {}", e))?;
    let body: serde_json::Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    if let Some(exts) = body["extensions"].as_array() {
        for e in exts {
            let ns = e["namespace"].as_str().unwrap_or("").to_string();
            let name = e["name"].as_str().unwrap_or("").to_string();
            out.push(OpenVsxExt {
                display_name: e["displayName"].as_str().unwrap_or(&name).to_string(),
                description: e["description"].as_str().unwrap_or("").to_string(),
                version: e["version"].as_str().unwrap_or("").to_string(),
                url: format!("https://open-vsx.org/extension/{}/{}", ns, name),
                namespace: ns,
                name,
            });
        }
    }
    Ok(out)
}

#[derive(Serialize)]
pub struct ConnectionTestResult {
    pub ok: bool,
    pub latency_ms: u128,
    pub model_used: String,
    pub reply: String,
    pub message: String,
}

#[tauri::command]
pub async fn test_agent_connection(
    base_url: String,
    api_key: String,
    model: String,
) -> Result<ConnectionTestResult, String> {
    let start = std::time::Instant::now();
    let base = normalize_base_url(&base_url);
    if base.is_empty() {
        return Err("Base URL tidak boleh kosong.".into());
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| e.to_string())?;

    // Check /models first
    let models_url = format!("{}/models", base);
    let mut mreq = client.get(&models_url);
    if !api_key.trim().is_empty() {
        mreq = mreq.bearer_auth(api_key.trim());
    }
    let mut chosen_model = model.trim().to_string();
    match mreq.send().await {
        Ok(resp) if resp.status().is_success() => {
            if let Ok(body) = resp.json::<serde_json::Value>().await {
                if chosen_model.is_empty() {
                    if let Some(first) = body["data"]
                        .as_array()
                        .and_then(|a| a.first())
                        .and_then(|x| x["id"].as_str())
                    {
                        chosen_model = first.to_string();
                    }
                }
            }
        }
        Ok(resp) => {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            return Ok(ConnectionTestResult {
                ok: false,
                latency_ms: start.elapsed().as_millis(),
                model_used: chosen_model,
                reply: String::new(),
                message: format!(
                    "HTTP {} saat cek API Key/models: {}",
                    status,
                    text.chars().take(180).collect::<String>()
                ),
            });
        }
        Err(e) => {
            return Ok(ConnectionTestResult {
                ok: false,
                latency_ms: start.elapsed().as_millis(),
                model_used: chosen_model,
                reply: String::new(),
                message: format!("Tidak bisa terhubung ke {} ({})", base, e),
            });
        }
    }

    if chosen_model.is_empty() {
        return Ok(ConnectionTestResult {
            ok: false,
            latency_ms: start.elapsed().as_millis(),
            model_used: String::new(),
            reply: String::new(),
            message: "Koneksi & API Key OK, tapi nama model masih kosong.".into(),
        });
    }

    // Send tiny ping completion
    let chat_url = format!("{}/chat/completions", base);
    let mut creq = client.post(&chat_url).json(&serde_json::json!({
        "model": chosen_model,
        "messages": [{"role": "user", "content": "Balas singkat: OK"}],
        "max_tokens": 12,
        "temperature": 0
    }));
    if !api_key.trim().is_empty() {
        creq = creq.bearer_auth(api_key.trim());
    }
    match creq.send().await {
        Ok(resp) => {
            let status = resp.status();
            let body: serde_json::Value = resp.json().await.unwrap_or_default();
            if !status.is_success() {
                let msg = body["error"]["message"]
                    .as_str()
                    .unwrap_or("Model menolak request.");
                return Ok(ConnectionTestResult {
                    ok: false,
                    latency_ms: start.elapsed().as_millis(),
                    model_used: chosen_model,
                    reply: String::new(),
                    message: format!("HTTP {}: {}", status, msg),
                });
            }
            let reply = body["choices"][0]["message"]["content"]
                .as_str()
                .unwrap_or("OK")
                .trim()
                .to_string();
            Ok(ConnectionTestResult {
                ok: true,
                latency_ms: start.elapsed().as_millis(),
                model_used: chosen_model,
                reply: reply.clone(),
                message: format!(
                    "Terhubung! Model merespons dalam {} ms: \"{}\"",
                    start.elapsed().as_millis(),
                    reply
                ),
            })
        }
        Err(e) => Ok(ConnectionTestResult {
            ok: false,
            latency_ms: start.elapsed().as_millis(),
            model_used: chosen_model,
            reply: String::new(),
            message: format!("Gagal tes model: {}", e),
        }),
    }
}