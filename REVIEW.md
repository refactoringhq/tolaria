Add an item only after the same miss occurs two times, or when the diff shows the problem.

| Trigger in the diff | Check | Source |
| -- | -- | -- |
| Scroll lock, or a modal menu | Check the title-bar padding in each menu and each dialog. | [TOL-491](https://linear.app/refactoringhq/issue/TOL-491/opening-the-vault-switcher-moves-the-workspace-up-under-the-title-bar), [TOL-524](https://linear.app/refactoringhq/issue/TOL-524/opening-the-sidebar-sync-menu-moves-the-workspace-up-under-the-title) |
| WebKit or GPU launch flags, or blur or shadow CSS | Measure typing latency in a maximized window on Linux with software rendering. | [TOL-511](https://linear.app/refactoringhq/issue/TOL-511/typing-lags-in-a-maximized-window-and-characters-continue-to-appear), [TOL-512](https://linear.app/refactoringhq/issue/TOL-512/the-performance-gate-fails-a-change-that-makes-typing-or-scrolling-lag) |
| Theme color tokens | Compare light and dark screenshots with the previous stable. | [TOL-471](https://linear.app/refactoringhq/issue/TOL-471/in-light-mode-yellow-and-orange-primaries-use-classic-yellow-d69e2e), [TOL-479](https://linear.app/refactoringhq/issue/TOL-479/dubious-bug-dark-theme-is-lighter-after-the-update-to-20261129) |
| Scrollbar CSS | Check the scrollbar of a long note on macOS, Windows and Linux. | [TOL-480](https://linear.app/refactoringhq/issue/TOL-480/notes-no-longer-show-a-scroll-bar-after-the-update-to-20261129) |
| Global key handlers | Make sure that Ctrl+Shift+I and other shortcuts do not close the app. | [TOL-481](https://linear.app/refactoringhq/issue/TOL-481/app-closes-when-the-user-presses-ctrlshifti-or-another-keyboard) |
