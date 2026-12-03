use serde::Serialize;
use std::{sync::Mutex, time::Instant};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum PrintPaperSize {
    A4,
    Letter,
}

impl PrintPaperSize {
    fn parse(value: &str) -> Result<Self, String> {
        match value {
            "A4" => Ok(Self::A4),
            "Letter" => Ok(Self::Letter),
            _ => Err("Unsupported PDF paper size".to_string()),
        }
    }

    #[cfg(target_os = "linux")]
    fn gtk_name(self) -> &'static str {
        match self {
            Self::A4 => "iso_a4",
            Self::Letter => "na_letter",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct StartupMilestone {
    pub name: String,
    pub elapsed_ms: u64,
    pub renderer_elapsed_ms: Option<u64>,
    pub detail: Option<u64>,
}

pub struct StartupTimingState {
    started_at: Instant,
    trace: Mutex<Vec<StartupMilestone>>,
}

impl Default for StartupTimingState {
    fn default() -> Self {
        Self {
            started_at: Instant::now(),
            trace: Mutex::new(Vec::new()),
        }
    }
}

impl StartupTimingState {
    fn elapsed_ms(&self) -> u64 {
        self.started_at.elapsed().as_millis() as u64
    }

    fn record_milestone(
        &self,
        name: &str,
        renderer_elapsed_ms: Option<u64>,
        detail: Option<u64>,
    ) -> StartupMilestone {
        let mut trace = self.trace.lock().unwrap_or_else(|error| error.into_inner());
        if let Some(existing) = trace.iter().find(|entry| entry.name == name) {
            return existing.clone();
        }

        let milestone = StartupMilestone {
            name: name.to_string(),
            elapsed_ms: self.elapsed_ms(),
            renderer_elapsed_ms,
            detail,
        };
        trace.push(milestone.clone());
        milestone
    }

    fn trace(&self) -> Vec<StartupMilestone> {
        self.trace
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clone()
    }
}

#[tauri::command]
pub fn get_startup_elapsed_ms(state: tauri::State<'_, StartupTimingState>) -> u64 {
    state.elapsed_ms()
}

fn valid_startup_milestone_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte == b'_')
}

#[tauri::command]
pub fn record_startup_milestone(
    state: tauri::State<'_, StartupTimingState>,
    name: String,
    renderer_elapsed_ms: Option<u64>,
    detail: Option<u64>,
) -> Result<StartupMilestone, String> {
    if !valid_startup_milestone_name(&name) {
        return Err("Invalid startup milestone name".to_string());
    }

    let milestone = state.record_milestone(&name, renderer_elapsed_ms, detail);
    if std::env::var("TOLARIA_STARTUP_TRACE").as_deref() == Ok("1") {
        let json = serde_json::to_string(&milestone)
            .map_err(|error| format!("Failed to serialize startup milestone: {error}"))?;
        eprintln!("TOLARIA_STARTUP_TRACE {json}");
    }
    Ok(milestone)
}

#[tauri::command]
pub fn get_startup_trace(state: tauri::State<'_, StartupTimingState>) -> Vec<StartupMilestone> {
    state.trace()
}

fn should_use_external_media_preview_for_appimage(is_linux_appimage: bool) -> bool {
    is_linux_appimage
}

#[cfg(any(test, not(target_os = "linux")))]
fn map_print_result<E: std::fmt::Display>(result: Result<(), E>) -> Result<(), String> {
    result.map_err(|error| format!("Failed to open the system print dialog: {error}"))
}

#[cfg(all(desktop, target_os = "linux"))]
fn linux_appimage_running() -> bool {
    crate::linux_appimage::is_running()
}

#[cfg(not(all(desktop, target_os = "linux")))]
fn linux_appimage_running() -> bool {
    false
}

#[tauri::command]
pub fn should_use_external_media_preview() -> bool {
    should_use_external_media_preview_for_appimage(linux_appimage_running())
}

#[tauri::command]
pub fn print_current_webview(
    window: tauri::WebviewWindow,
    paper_size: String,
) -> Result<(), String> {
    let paper_size = PrintPaperSize::parse(&paper_size)?;

    #[cfg(target_os = "linux")]
    {
        return print_linux_webview(window, paper_size);
    }

    #[cfg(not(target_os = "linux"))]
    {
        let _paper_size = paper_size;
        map_print_result(window.print())
    }
}

#[cfg(target_os = "linux")]
fn print_linux_webview(
    window: tauri::WebviewWindow,
    paper_size: PrintPaperSize,
) -> Result<(), String> {
    use gtk::prelude::*;
    use webkit2gtk::PrintOperationExt;

    window
        .with_webview(move |platform_webview| {
            let webview = platform_webview.inner();
            let paper = gtk::PaperSize::new(Some(paper_size.gtk_name()));
            let page_setup = gtk::PageSetup::new();
            page_setup.set_paper_size(&paper);
            page_setup.set_top_margin(0.0, gtk::Unit::Mm);
            page_setup.set_bottom_margin(0.0, gtk::Unit::Mm);
            page_setup.set_left_margin(0.0, gtk::Unit::Mm);
            page_setup.set_right_margin(0.0, gtk::Unit::Mm);

            let settings = gtk::PrintSettings::new();
            settings.set_paper_size(&paper);
            let operation = webkit2gtk::PrintOperation::new(&webview);
            operation.set_page_setup(&page_setup);
            operation.set_print_settings(&settings);
            let parent = webview
                .toplevel()
                .and_then(|widget| widget.downcast::<gtk::Window>().ok());
            operation.run_dialog(parent.as_ref());
        })
        .map_err(|error| format!("Failed to open the system print dialog: {error}"))
}

#[cfg(test)]
mod tests {
    use super::{
        map_print_result, should_use_external_media_preview_for_appimage, PrintPaperSize,
        StartupTimingState,
    };

    #[test]
    fn external_media_preview_is_limited_to_linux_appimage() {
        assert!(should_use_external_media_preview_for_appimage(true));
        assert!(!should_use_external_media_preview_for_appimage(false));
    }

    #[test]
    fn print_errors_are_formatted_for_the_renderer() {
        let result = map_print_result::<&str>(Err("printer unavailable"));

        assert_eq!(
            result,
            Err("Failed to open the system print dialog: printer unavailable".to_string())
        );
    }

    #[test]
    fn print_paper_size_parser_accepts_only_supported_sizes() {
        assert_eq!(PrintPaperSize::parse("A4"), Ok(PrintPaperSize::A4));
        assert_eq!(PrintPaperSize::parse("Letter"), Ok(PrintPaperSize::Letter));
        assert!(PrintPaperSize::parse("Legal").is_err());
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn gtk_paper_names_map_to_the_two_supported_sizes() {
        assert_eq!(PrintPaperSize::A4.gtk_name(), "iso_a4");
        assert_eq!(PrintPaperSize::Letter.gtk_name(), "na_letter");
    }

    #[test]
    fn startup_clock_reports_elapsed_milliseconds() {
        assert!(StartupTimingState::default().elapsed_ms() < 100);
    }

    #[test]
    fn startup_trace_records_each_milestone_once_in_order() {
        let state = StartupTimingState::default();

        let renderer = state.record_milestone("renderer_module_loaded", Some(1), Some(7));
        let duplicate = state.record_milestone("renderer_module_loaded", Some(99), Some(99));
        let interactive = state.record_milestone("app_interactive", Some(10), None);

        assert_eq!(renderer.name, "renderer_module_loaded");
        assert_eq!(renderer.renderer_elapsed_ms, Some(1));
        assert_eq!(renderer.detail, Some(7));
        assert_eq!(duplicate, renderer);
        assert!(interactive.elapsed_ms >= renderer.elapsed_ms);
        assert_eq!(
            state
                .trace()
                .iter()
                .map(|entry| entry.name.as_str())
                .collect::<Vec<_>>(),
            vec!["renderer_module_loaded", "app_interactive"]
        );
    }
}
