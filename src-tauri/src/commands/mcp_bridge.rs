/// The secret the Tolaria window sends to the local MCP WebSocket bridges.
#[cfg(desktop)]
#[tauri::command]
pub fn get_mcp_bridge_token() -> Result<String, String> {
    Ok(crate::mcp::bridge_token().to_string())
}

#[cfg(mobile)]
#[tauri::command]
pub fn get_mcp_bridge_token() -> Result<String, String> {
    Err("MCP is not available on mobile".into())
}

#[cfg(all(test, desktop))]
mod tests {
    use super::*;

    #[test]
    fn window_gets_the_token_the_bridge_was_started_with() {
        assert_eq!(get_mcp_bridge_token().unwrap(), crate::mcp::bridge_token());
    }
}
