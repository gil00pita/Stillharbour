/** Utility sections are direct children of the scroll pane. Keep the page header in place. */
export function focusUtilitySection(section: HTMLElement | null) {
  const pane = section?.parentElement;
  if (!section || !pane) return;
  section.focus({ preventScroll: true });
  const inset = parseFloat(getComputedStyle(pane).paddingTop) || 0;
  pane.scrollTop += section.getBoundingClientRect().top - pane.getBoundingClientRect().top - inset;
}
