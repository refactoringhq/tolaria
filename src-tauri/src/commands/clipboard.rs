#[cfg(all(desktop, not(target_os = "windows")))]
use std::io::Write;
#[cfg(desktop)]
use std::process::{Child, Command, Output, Stdio};
#[cfg(desktop)]
use std::sync::{Mutex, OnceLock};
#[cfg(desktop)]
use std::thread;
#[cfg(desktop)]
use std::time::{Duration, Instant};

#[cfg(desktop)]
use clipboard_rs::{Clipboard, ClipboardContent, ClipboardContext};

#[cfg(desktop)]
const NATIVE_CLIPBOARD_COMMAND_TIMEOUT: Duration = Duration::from_secs(2);
#[cfg(desktop)]
const NATIVE_CLIPBOARD_COMMAND_POLL_INTERVAL: Duration = Duration::from_millis(25);

#[cfg(target_os = "macos")]
fn macos_clipboard_command(program: &str) -> Command {
    let mut command = crate::hidden_command(program);
    command.env("LC_ALL", "en_US.UTF-8");
    command
}

#[cfg(target_os = "macos")]
fn clipboard_command() -> Command {
    macos_clipboard_command("pbcopy")
}

#[cfg(target_os = "macos")]
fn clipboard_read_command() -> Command {
    macos_clipboard_command("pbpaste")
}

#[cfg(target_os = "windows")]
fn clipboard_read_command() -> Command {
    let mut command = crate::hidden_command("powershell.exe");
    // PowerShell writes piped output in the console's legacy code page by default.
    command.args([
        "-NoProfile",
        "-Command",
        "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; Get-Clipboard -Raw",
    ]);
    command
}

#[cfg(all(desktop, not(any(target_os = "macos", target_os = "windows"))))]
fn clipboard_command() -> Command {
    let mut command = crate::hidden_command("sh");
    command.args([
        "-c",
        "if command -v wl-copy >/dev/null 2>&1; then wl-copy; elif command -v xclip >/dev/null 2>&1; then xclip -selection clipboard; elif command -v xsel >/dev/null 2>&1; then xsel --clipboard --input; else exit 127; fi",
    ]);
    command
}

#[cfg(all(desktop, not(any(target_os = "macos", target_os = "windows"))))]
fn clipboard_read_command() -> Command {
    let mut command = crate::hidden_command("sh");
    command.args([
        "-c",
        "if command -v wl-paste >/dev/null 2>&1; then wl-paste; elif command -v xclip >/dev/null 2>&1; then xclip -selection clipboard -out; elif command -v xsel >/dev/null 2>&1; then xsel --clipboard --output; else exit 127; fi",
    ]);
    command
}

#[cfg(desktop)]
fn clipboard_failure_message(stderr: &[u8]) -> String {
    let message = String::from_utf8_lossy(stderr).trim().to_string();
    if message.is_empty() {
        "Native clipboard command failed".to_string()
    } else {
        format!("Native clipboard command failed: {message}")
    }
}

#[cfg(desktop)]
fn clipboard_timeout_message(timeout: Duration) -> String {
    format!(
        "Native clipboard command timed out after {}ms",
        timeout.as_millis()
    )
}

#[cfg(desktop)]
fn wait_for_native_clipboard_output(mut child: Child, timeout: Duration) -> Result<Output, String> {
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_status)) => {
                return child
                    .wait_with_output()
                    .map_err(|e| format!("Native clipboard command did not finish: {e}"));
            }
            Ok(None) if started.elapsed() >= timeout => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(clipboard_timeout_message(timeout));
            }
            Ok(None) => thread::sleep(NATIVE_CLIPBOARD_COMMAND_POLL_INTERVAL),
            Err(e) => return Err(format!("Native clipboard command did not finish: {e}")),
        }
    }
}

#[cfg(all(desktop, not(target_os = "windows")))]
fn write_native_clipboard_with_timeout(
    mut command: Command,
    text: &str,
    timeout: Duration,
) -> Result<(), String> {
    let mut child = command
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to open native clipboard command: {e}"))?;

    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Native clipboard command did not expose stdin".to_string())?;
    stdin
        .write_all(text.as_bytes())
        .map_err(|e| format!("Failed to write native clipboard text: {e}"))?;
    drop(stdin);

    let output = wait_for_native_clipboard_output(child, timeout)?;
    if output.status.success() {
        Ok(())
    } else {
        Err(clipboard_failure_message(&output.stderr))
    }
}

#[cfg(all(desktop, not(target_os = "windows")))]
fn write_plain_clipboard(text: &str) -> Result<(), String> {
    write_native_clipboard_with_timeout(clipboard_command(), text, NATIVE_CLIPBOARD_COMMAND_TIMEOUT)
}

/// `clip.exe` decodes its input in the console's legacy code page, so Windows
/// writes through the clipboard API instead.
#[cfg(target_os = "windows")]
fn write_plain_clipboard(text: &str) -> Result<(), String> {
    ClipboardContext::new()
        .and_then(|context| context.set_text(windows_line_endings(text)))
        .map_err(|error| format!("Failed to write native clipboard text: {error}"))
}

#[cfg(target_os = "windows")]
fn windows_line_endings(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\n', "\r\n")
}

#[cfg(desktop)]
fn read_native_clipboard_with_timeout(
    mut command: Command,
    timeout: Duration,
) -> Result<String, String> {
    let child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to read native clipboard text: {e}"))?;

    let output = wait_for_native_clipboard_output(child, timeout)?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).to_string())
    } else {
        Err(clipboard_failure_message(&output.stderr))
    }
}

#[cfg(desktop)]
fn read_native_clipboard(command: Command) -> Result<String, String> {
    read_native_clipboard_with_timeout(command, NATIVE_CLIPBOARD_COMMAND_TIMEOUT)
}

#[cfg(desktop)]
#[tauri::command]
pub async fn copy_text_to_clipboard(text: String) -> Result<(), String> {
    crate::commands::blocking::run_blocking_labeled("Native clipboard task failed", move || {
        #[cfg(target_os = "linux")]
        if write_clipboard_contents(vec![ClipboardContent::Text(text.clone())]).is_ok() {
            return Ok(());
        }
        write_plain_clipboard(&text)
    })
    .await?
}

#[cfg(desktop)]
static CLIPBOARD_CONTEXT: OnceLock<Mutex<Option<ClipboardContext>>> = OnceLock::new();

#[derive(serde::Deserialize)]
pub struct RichClipboardPayload {
    html: String,
    text: String,
}

#[cfg(desktop)]
fn rich_clipboard_contents(payload: RichClipboardPayload) -> Vec<ClipboardContent> {
    vec![
        ClipboardContent::Html(payload.html),
        ClipboardContent::Text(payload.text),
    ]
}

#[cfg(desktop)]
fn write_clipboard_contents(contents: Vec<ClipboardContent>) -> Result<(), String> {
    let context = CLIPBOARD_CONTEXT.get_or_init(|| Mutex::new(None));
    let mut context = context
        .lock()
        .map_err(|_| "Native clipboard lock failed".to_string())?;
    if context.is_none() {
        *context = Some(
            ClipboardContext::new()
                .map_err(|error| format!("Failed to open native clipboard: {error}"))?,
        );
    }
    context
        .as_ref()
        .expect("clipboard context was initialized")
        .set(contents)
        .map_err(|error| format!("Failed to write clipboard content: {error}"))
}

#[cfg(desktop)]
#[tauri::command]
pub async fn copy_rich_content_to_clipboard(payload: RichClipboardPayload) -> Result<(), String> {
    crate::commands::blocking::run_blocking_labeled(
        "Native rich clipboard task failed",
        move || write_clipboard_contents(rich_clipboard_contents(payload)),
    )
    .await?
}

#[cfg(desktop)]
#[tauri::command]
pub async fn read_text_from_clipboard() -> Result<String, String> {
    crate::commands::blocking::run_blocking_labeled("Native clipboard task failed", move || {
        read_native_clipboard(clipboard_read_command())
    })
    .await?
}

#[cfg(mobile)]
#[tauri::command]
pub async fn copy_text_to_clipboard(_text: String) -> Result<(), String> {
    Err("Clipboard is not available on mobile".into())
}

#[cfg(mobile)]
#[tauri::command]
pub async fn copy_rich_content_to_clipboard(_payload: RichClipboardPayload) -> Result<(), String> {
    Err("Rich clipboard is not available on mobile".into())
}

#[cfg(mobile)]
#[tauri::command]
pub async fn read_text_from_clipboard() -> Result<String, String> {
    Err("Clipboard is not available on mobile".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[cfg(target_os = "linux")]
    #[tokio::test]
    async fn copies_git_url_without_clipboard_utilities() {
        let url = "https://github.com/example/vault/blob/main/Trip%20notes.md";
        if std::env::var_os("TOLARIA_ISOLATED_CLIPBOARD_TEST").is_some() {
            copy_text_to_clipboard(url.into()).await.unwrap();
            let reader = ClipboardContext::new().unwrap();
            assert_eq!(reader.get_text().unwrap(), url);
            return;
        }

        // Isolate both the X selection and PATH from the developer's desktop.
        let bin = tempfile::tempdir().unwrap();
        std::os::unix::fs::symlink("/bin/sh", bin.path().join("sh")).unwrap();
        let result = Command::new("xvfb-run")
            .args([
                "-a",
                "env",
                "-u",
                "WAYLAND_DISPLAY",
                "TOLARIA_ISOLATED_CLIPBOARD_TEST=1",
            ])
            .arg(format!("PATH={}", bin.path().display()))
            .arg(format!("/proc/{}/exe", std::process::id()))
            .args(["copies_git_url_without_clipboard_utilities", "--nocapture"])
            .status();
        match result {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                eprintln!("xvfb-run unavailable")
            }
            result => assert!(result.unwrap().success()),
        }
    }

    #[cfg(desktop)]
    #[test]
    fn rich_clipboard_keeps_html_and_plain_text_formats() {
        use clipboard_rs::common::ContentData;

        let contents = rich_clipboard_contents(RichClipboardPayload {
            html: "<p>Trip notes</p>".into(),
            text: "Trip notes".into(),
        });

        assert_eq!(contents.len(), 2);
        assert!(matches!(
            contents[0].get_format(),
            clipboard_rs::ContentFormat::Html
        ));
        assert_eq!(contents[0].as_str().unwrap(), "<p>Trip notes</p>");
        assert!(matches!(
            contents[1].get_format(),
            clipboard_rs::ContentFormat::Text
        ));
        assert_eq!(contents[1].as_str().unwrap(), "Trip notes");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_clipboard_commands_force_utf8_locale() {
        for command in [clipboard_command(), clipboard_read_command()] {
            let locale = command
                .get_envs()
                .find(|(name, _)| *name == std::ffi::OsStr::new("LC_ALL"))
                .and_then(|(_, value)| value);

            assert_eq!(locale, Some(std::ffi::OsStr::new("en_US.UTF-8")));
        }
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_clipboard_read_command_outputs_utf8() {
        let command = clipboard_read_command();
        let script = command.get_args().last().unwrap().to_string_lossy();

        assert!(script.starts_with(
            "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false;"
        ));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_clipboard_text_uses_windows_line_endings() {
        assert_eq!(windows_line_endings("é\nb\r\n"), "é\r\nb\r\n");
    }

    #[cfg(all(desktop, unix))]
    #[test]
    fn native_clipboard_write_times_out_slow_commands() {
        let mut command = Command::new("sh");
        command.args(["-c", "cat >/dev/null; sleep 2"]);

        let started = Instant::now();
        let result =
            write_native_clipboard_with_timeout(command, "copy me", Duration::from_millis(50));

        let error = result.expect_err("slow clipboard command should time out");
        assert!(
            error.contains("timed out"),
            "unexpected clipboard timeout error: {error}"
        );
        assert!(
            started.elapsed() < Duration::from_secs(1),
            "clipboard timeout should return promptly"
        );
    }
}
