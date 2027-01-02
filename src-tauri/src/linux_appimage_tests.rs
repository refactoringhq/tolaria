use super::{
    colrv1_emoji_font_path_with, colrv1_emoji_fontconfig_contents, elf_library_matches_process,
    fcitx_gtk_im_module_file_override_with, has_mesa_gpu_from, has_mesa_gpu_with,
    startup_env_overrides_with,
    wayland_client_preload_path_with, StartupEnvOverride, FCITX_GTK3_IM_MODULE_RELATIVE_PATH,
};

fn default_webkit_overrides() -> Vec<StartupEnvOverride> {
    vec![
        StartupEnvOverride {
            key: "WEBKIT_DISABLE_DMABUF_RENDERER",
            value: "1",
        },
        StartupEnvOverride {
            key: "WEBKIT_DISABLE_COMPOSITING_MODE",
            value: "1",
        },
    ]
}

fn default_webkit_and_fcitx_overrides() -> Vec<StartupEnvOverride> {
    let mut overrides = default_webkit_overrides();
    overrides.push(StartupEnvOverride {
        key: "GTK_IM_MODULE",
        value: "fcitx",
    });
    overrides
}

fn appimage_wayland_fcitx_env(key: &str, gtk_im_module: Option<&str>) -> Option<String> {
    match key {
        "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
        "WAYLAND_DISPLAY" => Some("wayland-1".to_string()),
        "XMODIFIERS" => Some("@im=fcitx".to_string()),
        "GTK_IM_MODULE" => gtk_im_module.map(ToOwned::to_owned),
        _ => None,
    }
}

fn appimage_env(key: &str, extra: &[(&str, &str)]) -> Option<String> {
    if key == "APPIMAGE" {
        return Some("/tmp/Tolaria.AppImage".to_string());
    }

    extra
        .iter()
        .find(|(env_key, _)| *env_key == key)
        .map(|(_, value)| (*value).to_string())
}

#[test]
fn startup_env_overrides_are_empty_outside_appimage_or_wayland_launches() {
    let overrides = startup_env_overrides_with(|_| None, false);

    assert!(overrides.is_empty());
}

#[test]
fn startup_env_overrides_disable_unstable_webkit_rendering_for_appimage_launches() {
    let overrides = startup_env_overrides_with(|key| appimage_env(key, &[]), false);

    assert_eq!(overrides, default_webkit_overrides());
}

#[test]
fn startup_env_overrides_keep_compositing_enabled_for_native_wayland_launches() {
    let overrides = startup_env_overrides_with(
        |key| match key {
            "XDG_SESSION_TYPE" => Some("wayland".to_string()),
            _ => None,
        },
        false,
    );

    assert_eq!(
        overrides,
        vec![StartupEnvOverride {
            key: "WEBKIT_DISABLE_DMABUF_RENDERER",
            value: "1",
        }]
    );
}

#[test]
fn startup_env_overrides_preserve_explicit_user_setting_per_variable() {
    let overrides = startup_env_overrides_with(
        |key| match key {
            "APPDIR" => Some("/tmp/.mount_Tolaria".to_string()),
            "WEBKIT_DISABLE_DMABUF_RENDERER" => Some("0".to_string()),
            _ => None,
        },
        false,
    );

    assert_eq!(
        overrides,
        vec![StartupEnvOverride {
            key: "WEBKIT_DISABLE_COMPOSITING_MODE",
            value: "1",
        }]
    );
}

#[test]
fn startup_env_overrides_enable_fcitx_gtk_module_for_wayland_appimage() {
    let overrides = startup_env_overrides_with(|key| appimage_wayland_fcitx_env(key, None), false);

    assert_eq!(overrides, default_webkit_and_fcitx_overrides());
}

#[test]
fn startup_env_overrides_enable_fcitx_gtk_module_for_x11_appimage() {
    let overrides = startup_env_overrides_with(
        |key| {
            appimage_env(
                key,
                &[("XDG_SESSION_TYPE", "x11"), ("XMODIFIERS", "@im=fcitx")],
            )
        },
        false,
    );

    assert_eq!(overrides, default_webkit_and_fcitx_overrides());
}

#[test]
fn startup_env_overrides_preserve_explicit_gtk_im_module() {
    let overrides = startup_env_overrides_with(
        |key| appimage_wayland_fcitx_env(key, Some("wayland")),
        false,
    );

    assert_eq!(overrides, default_webkit_overrides());
}

#[test]
fn startup_env_overrides_leave_non_fcitx_wayland_appimage_input_unchanged() {
    let overrides = startup_env_overrides_with(
        |key| appimage_env(key, &[("WAYLAND_DISPLAY", "wayland-1")]),
        false,
    );

    assert_eq!(overrides, default_webkit_overrides());
}

#[test]
fn mesa_gpu_uses_accelerated_webkit_rendering_unless_safe_mode_is_requested() {
    assert!(startup_env_overrides_with(|key| appimage_env(key, &[]), true).is_empty());

    let safe_mode_env = |key: &str| appimage_env(key, &[("TOLARIA_WEBKIT_SAFE_RENDERING", "1")]);
    assert_eq!(
        startup_env_overrides_with(safe_mode_env, true),
        default_webkit_overrides()
    );
}

#[test]
fn mesa_gpu_detection_matches_amd_and_intel_pci_vendor_ids() {
    assert!(has_mesa_gpu_with(|index| match index {
        1 => Some("0x1002\n".to_string()),
        _ => None,
    }));
    assert!(has_mesa_gpu_with(|index| match index {
        3 => Some("0x8086".to_string()),
        _ => None,
    }));
    assert!(!has_mesa_gpu_with(|index| match index {
        0 => Some("0x10de".to_string()),
        _ => None,
    }));
}

#[test]
fn mesa_gpu_detection_falls_back_to_drm_aurora_driver_without_pci_vendor() {
    // Apple AGX under Aurora/Asahi: no vendor file, DRM driver is drm_aurora.
    assert!(has_mesa_gpu_from(
        |_| None,
        |index| match index {
            0 => Some("drm_aurora".to_string()),
            _ => None,
        },
    ));
    assert!(!has_mesa_gpu_from(|_| None, |_| None));
}

#[test]
fn fcitx_module_file_override_points_gtk_to_bundled_appimage_module() {
    let appdir = std::path::Path::new("/tmp/.mount_Tolaria");
    let module_path = appdir.join(FCITX_GTK3_IM_MODULE_RELATIVE_PATH);
    let cache_path = std::path::PathBuf::from("/tmp/tolaria/immodules.cache");
    let env_override = fcitx_gtk_im_module_file_override_with(
        &mut |key| match key {
            "APPDIR" => Some(appdir.display().to_string()),
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            "GTK_IM_MODULE" => Some("fcitx".to_string()),
            "XDG_SESSION_TYPE" => Some("x11".to_string()),
            _ => None,
        },
        |path| path == module_path,
        cache_path.clone(),
    )
    .unwrap();

    assert_eq!(env_override.cache_path, cache_path);
    assert!(env_override
        .cache_contents
        .contains(&module_path.display().to_string()));
    assert!(env_override
        .cache_contents
        .contains("\"fcitx\" \"Fcitx 5\""));
}

#[test]
fn fcitx_module_file_override_preserves_explicit_module_cache() {
    let env_override = fcitx_gtk_im_module_file_override_with(
        &mut |key| match key {
            "APPDIR" => Some("/tmp/.mount_Tolaria".to_string()),
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            "GTK_IM_MODULE" => Some("fcitx".to_string()),
            "GTK_IM_MODULE_FILE" => Some("/tmp/custom-immodules.cache".to_string()),
            _ => None,
        },
        |_| true,
        std::path::PathBuf::from("/tmp/tolaria/immodules.cache"),
    );

    assert_eq!(env_override, None);
}

#[test]
fn colrv1_font_guard_targets_reported_appimage_emoji_font() {
    let font_path = colrv1_emoji_font_path_with(
        |key| match key {
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            _ => None,
        },
        || Some("/usr/share/fonts/google-noto-color-emoji-fonts/Noto-COLRv1.ttf".to_string()),
    );

    assert_eq!(
        font_path.as_deref(),
        Some("/usr/share/fonts/google-noto-color-emoji-fonts/Noto-COLRv1.ttf")
    );
}

#[test]
fn colrv1_font_guard_preserves_explicit_fontconfig_settings() {
    let font_path = colrv1_emoji_font_path_with(
        |key| match key {
            "APPDIR" => Some("/tmp/.mount_Tolaria".to_string()),
            "FONTCONFIG_FILE" => Some("/tmp/custom-fontconfig.conf".to_string()),
            _ => None,
        },
        || Some("/usr/share/fonts/google-noto-color-emoji-fonts/Noto-COLRv1.ttf".to_string()),
    );

    assert_eq!(font_path, None);
}

#[test]
fn colrv1_font_guard_ignores_other_emoji_fonts() {
    let font_path = colrv1_emoji_font_path_with(
        |key| match key {
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            _ => None,
        },
        || Some("/usr/share/fonts/noto/NotoColorEmoji.ttf".to_string()),
    );

    assert_eq!(font_path, None);
}

#[test]
fn colrv1_fontconfig_includes_system_fonts_and_rejects_matched_file() {
    let contents = colrv1_emoji_fontconfig_contents("/tmp/fonts/A&B/Noto-COLRv1.ttf");

    assert!(contents.contains("<include ignore_missing=\"yes\">/etc/fonts/fonts.conf</include>"));
    assert!(contents.contains("<patelt name=\"file\">"));
    assert!(contents.contains("<string>/tmp/fonts/A&amp;B/Noto-COLRv1.ttf</string>"));
}

#[test]
fn wayland_preload_uses_first_available_system_library() {
    let preload_path = wayland_client_preload_path_with(
        |key| match key {
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            "XDG_SESSION_TYPE" => Some("wayland".to_string()),
            _ => None,
        },
        |path| path == "/lib/x86_64-linux-gnu/libwayland-client.so.0",
    );

    assert_eq!(
        preload_path,
        Some("/lib/x86_64-linux-gnu/libwayland-client.so.0")
    );
}

#[test]
fn wayland_preload_prefers_fedora_lib64_over_usr_lib() {
    let preload_path = wayland_client_preload_path_with(
        |key| match key {
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            "XDG_SESSION_TYPE" => Some("wayland".to_string()),
            _ => None,
        },
        |path| {
            path == "/usr/lib/libwayland-client.so.0" || path == "/usr/lib64/libwayland-client.so.0"
        },
    );

    assert_eq!(preload_path, Some("/usr/lib64/libwayland-client.so.0"));
}

#[test]
fn preload_library_rejects_wrong_elf_class() {
    let dir = tempfile::tempdir().unwrap();
    let matching = dir.path().join("matching-libwayland-client.so.0");
    let mismatched = dir.path().join("mismatched-libwayland-client.so.0");
    let matching_class = if cfg!(target_pointer_width = "64") {
        2
    } else {
        1
    };
    let mismatched_class = if matching_class == 2 { 1 } else { 2 };

    std::fs::write(&matching, [0x7F, b'E', b'L', b'F', matching_class]).unwrap();
    std::fs::write(&mismatched, [0x7F, b'E', b'L', b'F', mismatched_class]).unwrap();

    assert!(elf_library_matches_process(&matching));
    assert!(!elf_library_matches_process(&mismatched));
    assert!(!elf_library_matches_process(&dir.path().join("missing.so")));
}

#[test]
fn wayland_preload_preserves_explicit_ld_preload() {
    let preload_path = wayland_client_preload_path_with(
        |key| match key {
            "APPDIR" => Some("/tmp/.mount_Tolaria".to_string()),
            "WAYLAND_DISPLAY" => Some("wayland-0".to_string()),
            "LD_PRELOAD" => Some("/custom/libwayland-client.so".to_string()),
            _ => None,
        },
        |_| true,
    );

    assert_eq!(preload_path, None);
}

#[test]
fn wayland_preload_is_empty_for_x11_sessions() {
    let preload_path = wayland_client_preload_path_with(
        |key| match key {
            "APPIMAGE" => Some("/tmp/Tolaria.AppImage".to_string()),
            "XDG_SESSION_TYPE" => Some("x11".to_string()),
            _ => None,
        },
        |_| true,
    );

    assert_eq!(preload_path, None);
}
