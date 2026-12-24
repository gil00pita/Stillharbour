# Activity and inline progress

## Plan

1. Replace the Jobs page and tabs with one Activity button in the sidebar footer.
   Open a right-hand drawer over the current workspace, preserve focus and scroll,
   and hide the badge at zero. Show active work first, then recent outcomes grouped
   by local start date. Keep saved issues, retries, library changes and recovery reviews.
2. Make the task controllable where it starts. Expand multiple scans and previews
   in Photos and Settings. Place Generate Thumbnails under Settings → Preview cache.
   Keep inspection progress above results, including while reading an older report.
   Keep a single live comparison and cancel action in Folder Sync. Preserve gated workflow controls.
3. Check keyboard dismissal, focus return, narrow windows, concurrent work, job
   completion during issue review, failed refreshes and retry identities. Update
   the component and generated desktop scenarios, guide and acceptance criteria.

## Scope and gate

Use existing native status, history bounds and commands. A badge counts unfinished
work reported by library status, including queued and paused work. Workflows with
their own reports, such as Folder Sync comparisons, keep those reports locally. Activity
shows recent tasks only. Do not enable new operations.
See the [implementation log](IMPLEMENTATION_LOG.md) for validation and pending gates.
