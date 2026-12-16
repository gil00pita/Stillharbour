// Keep readiness and activation in one WebView turn: the embedded driver's
// separate enabled check and click can straddle a map/catalog refresh.
export function clickReadyMapPhotoHandoff() {
  const page = document.querySelector('.map-page');
  const button = [...(page?.querySelectorAll('button') ?? [])].find(
    (candidate) => candidate.textContent.trim() === 'Show in photos',
  );
  if (!button?.isConnected || button.disabled) return false;
  button.click();
  return true;
}
