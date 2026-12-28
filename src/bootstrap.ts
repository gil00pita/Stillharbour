// A shared URL can reach the frontend through an SPA fallback. Never mount
// the catalog, development instrumentation or desktop IPC for a guest.
if (
  /^\/s(?:\/|$)/.test(location.pathname) ||
  (location.pathname === '/' && /^#[a-f0-9]{32}$/.test(location.hash))
) {
  await import('./guest');
} else {
  await import('./main');
}
export {};
