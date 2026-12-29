// A shared URL can reach the frontend through an SPA fallback. Never mount
// the catalog, development instrumentation or desktop IPC for a guest.
if (/^\/s(?:\/|$)/.test(location.pathname) || /^#[a-f0-9]{32}$/.test(location.hash)) {
  await import('./guest');
} else if ((await import('@tauri-apps/api/core')).isTauri()) {
  await import('./main');
} else {
  await import('./browser');
}
export {};
