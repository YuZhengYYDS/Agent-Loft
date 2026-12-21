# Automated App Launches

- Set `AGENT_LOFT_BACKGROUND_LAUNCH=1` for all tests and agent-launched apps. Use
  [`loft-app.ts`](e2e/desktop/electron-fixtures/loft-app.ts) / [`loft-restart.ts`](e2e/desktop/electron-fixtures/loft-restart.ts);
  raw `electron.launch()` calls must pass the env explicitly.
- Keep windows hidden and drive renderers through Playwright CDP. Never reveal windows,
  steal focus, or activate the app on the user's desktop. `@headful` is for tests requiring
  real pixels; it does not authorize foreground activation. Never set `AGENT_LOFT_E2E_FOREGROUND=1`
  on the desktop.
- Run native-focus and visible-window tests only on an isolated display.
- Rebuild modified launch-policy code before launching; stale wrappers are unsafe.
