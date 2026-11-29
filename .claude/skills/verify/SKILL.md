---
name: verify
description: >-
  Use before each commit that changes user-visible behavior: start the real
  Tolaria desktop app on a throwaway vault and check the change in it.
---
# Verify in the running app

User-visible work is not done until it is verified in the running app. Commits that change only docs or tests can skip this.

## Steps
1. Use a throwaway copy of `demo-vault-v2/`. Never open `~/Laputa` or any real user vault.
2. Start the Tolaria desktop app for your host:
   - **macOS:** run `pnpm tauri dev` and wait until the window opens (about 10 s after the build). Focus it with `bash ~/.openclaw/skills/tolaria-qa/scripts/focus-app.sh Tolaria`, take a screenshot with `bash ~/.openclaw/skills/tolaria-qa/scripts/screenshot.sh /tmp/verify.png`, and drive it with computer use or `bash ~/.openclaw/skills/tolaria-qa/scripts/shortcut.sh "command" "<key>"`.
   - **Linux runner host:** run `tolaria-qa build` (foreground; it runs `CI=true pnpm tauri build --debug --no-bundle`), then `tolaria-qa start` (Xvfb plus a fresh throwaway copy of `demo-vault-v2/`). Take a screenshot of the main window with `tolaria-qa shot /tmp/verify.png` and open the PNG to look at it. Drive the app with `tolaria-qa xclick-el <css>`, `tolaria-qa xtype <text>` and `tolaria-qa key ctrl+<key>` (Ctrl where macOS uses Cmd). Run `tolaria-qa stop` when done.
3. Do what the change touched, the way a user would: mouse path first, then each keyboard shortcut you added or changed. Check the end state in the screenshot, not only that the app loaded.
4. If the app can't start or the state can't be staged, say exactly what wasn't verified; don't substitute a web preview or a test harness.
5. Collect and attach the evidence by following the `attach-visual-evidence` skill.
6. Clean up: stop the app and leave `git status --short -- demo-vault demo-vault-v2` empty.
