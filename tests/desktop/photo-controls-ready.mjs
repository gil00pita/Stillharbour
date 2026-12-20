export function photoControlsReady(status, gallery) {
  if (status.roots.length !== 1) return false;
  const root = status.roots[0];
  if (root.availability !== 'online' || root.preparingPreviews) return false;
  // This unfiltered fixture fits on one page. The native jobs can finish
  // while the WebView still shows a partial feed in a different order.
  if (gallery.preparing || !root.fileCount || gallery.count !== root.fileCount) return false;
  // Invalid generated media can make both discovery and previews partial on
  // Windows. This is a settled UI fixture, not a successful integrity claim.
  const settled = (job) => job.rootId === root.id && ['completed', 'partial'].includes(job.state);
  return (
    status.jobs.some((job) => job.kind === 'scan' && settled(job)) &&
    status.jobs.some(
      (job) =>
        job.id === `thumbnail:initial:${root.id}` && job.kind === 'thumbnails' && settled(job),
    ) &&
    status.jobs.every(settled)
  );
}
