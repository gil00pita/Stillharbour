---
name: Stillharbour
description: Photo workspace with blue actions, tinted surfaces and the unchanged multicolour owner mark
colors:
  harbour-paper: '#ffffff'
  harbour-surface: '#f3f6fc'
  harbour-sidebar: '#f7f9fe'
  harbour-line: '#e0e6f0'
  harbour-text: '#1c2331'
  harbour-secondary: '#52627b'
  harbour-outline: '#78879f'
  harbour-action: '#195ed9'
  harbour-hover: '#144db6'
  harbour-blue: '#e9f2ff'
  harbour-mint: '#e9f8f3'
  harbour-lavender: '#f1efff'
  harbour-cream: '#fff6e7'
  neutral-50: '#f8f8fa'
  neutral-100: '#f1f2f5'
  neutral-150: '#e6e8ed'
  neutral-200: '#d8dbe2'
  neutral-300: '#b4b9c5'
  neutral-400: '#969cab'
  neutral-500: '#626978'
  neutral-600: '#4b5260'
  neutral-700: '#292d36'
  neutral-800: '#20232b'
  neutral-850: '#191c23'
  neutral-900: '#121419'
  neutral-950: '#0e1014'
  prism-yellow: '#F5CD2A'
  prism-orange: '#F78B24'
  prism-pink: '#FF1E56'
  prism-violet: '#5D24E6'
  prism-blue: '#1D84D8'
  prism-green: '#7AC724'
typography:
  headline:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 26px
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: -0.02em
  title:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.02em
  body:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
  control:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 13px
    fontWeight: 500
    lineHeight: 20px
  primary:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 13px
    fontWeight: 600
    lineHeight: 20px
  field:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
  label:
    fontFamily: '"Inter Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: 12px
rounded:
  sm: 4px
  full: 9999px
  control: 0.8rem
  panel: 1.2rem
  pill: 2rem
spacing:
  controlY: 7px
  '1': 0.25rem
  '1.5': 6px
  '2': 0.5rem
  '2.5': 0.625rem
  '3': 0.75rem
  '4': 1rem
  '5': 1.25rem
  '6': 1.5rem
  '8': 2rem
  '10': 2.5rem
components:
  button-primary:
    backgroundColor: '{colors.harbour-action}'
    textColor: '{colors.harbour-paper}'
    typography: '{typography.primary}'
    rounded: '{rounded.pill}'
    padding: 7px 1.25rem
  button-primary-hover:
    backgroundColor: '{colors.harbour-hover}'
  button-secondary:
    backgroundColor: '{colors.harbour-surface}'
    textColor: '{colors.harbour-text}'
    typography: '{typography.control}'
    rounded: '{rounded.control}'
    padding: 7px 0.75rem
  button-secondary-hover:
    backgroundColor: '{colors.harbour-blue}'
  field:
    backgroundColor: '{colors.harbour-paper}'
    textColor: '{colors.harbour-text}'
    typography: '{typography.field}'
    rounded: '{rounded.control}'
    padding: 7px 0.75rem
  navigation-current:
    backgroundColor: '{colors.harbour-blue}'
    textColor: '{colors.harbour-action}'
    typography: '{typography.primary}'
    rounded: '{rounded.control}'
    padding: 8px 12px
  active-filter:
    backgroundColor: '{colors.harbour-surface}'
    textColor: '{colors.harbour-text}'
    typography: '{typography.label}'
    rounded: '{rounded.control}'
    padding: 3px 7px
  settings-section:
    backgroundColor: '{colors.harbour-paper}'
    textColor: '{colors.harbour-text}'
    padding: 32px 0
  selected-actions:
    textColor: '{colors.harbour-text}'
    rounded: '{rounded.panel}'
    padding: 0.75rem
  viewer-controls:
    backgroundColor: '{colors.harbour-surface}'
    textColor: '{colors.harbour-text}'
    rounded: '{rounded.panel}'
    padding: 8px
---

# Design System: Stillharbour

## Overview

**Creative North Star: "Photo canvas inside the native workspace"**

Photographs lead. White and dark blue-grey surfaces frame the library, and the owner's unchanged multicolour aperture identifies Stillharbour. A quiet sidebar, aligned page titles and compact controls keep the same landmarks in view as people move from browsing to review.

Give first use room for one decision. In a populated library, keep the current photo, selection scope and available actions close together. When work stops, explain what happened, what remains safe and what the person can do next.

**Key Characteristics:**

- Local Inter Variable with tabular numbers for counts and file details.
- Fine borders and solid fills separate workspaces, floating tools and menus.
- Visible distinctions between cached previews, catalog records and accessible originals.
- Blue actions, selection and keyboard focus throughout the app.

## Colors

Follow the system appearance until the user saves a manual choice. Use the roles in [semantic tokens](src/theme/semantic-tokens.ts) across the document, native controls and portals. The [Harbour colours](src/theme/colors.ts) supply both appearances. Component examples above use the light appearance.

| Role                                   | Light     | Dark      |
| -------------------------------------- | --------- | --------- |
| Canvas, toolbar and inputs             | `#ffffff` | `#141923` |
| Panel and surface                      | `#f3f6fc` | `#1c2330` |
| Sidebar                                | `#f7f9fe` | `#10151e` |
| Divider                                | `#e0e6f0` | `#313d50` |
| Main text                              | `#1c2331` | `#f1f5ff` |
| Secondary and muted text               | `#52627b` | `#b4c2d9` |
| Control border                         | `#78879f` | `#7184a3` |
| Primary action, current page and focus | `#195ed9` | `#94baff` |
| Primary hover                          | `#144db6` | `#bad2ff` |
| Selection and hover                    | `#e9f2ff` | `#1b3152` |
| Mint surface                           | `#e9f8f3` | `#183831` |
| Lavender surface                       | `#f1efff` | `#30294c` |
| Amber surface                          | `#fff6e7` | `#3d3022` |

**Shared colours.** Use blue for actions, selection and focus across every page and portal. Use soft blue, mint, amber and lavender for related choices and library roles. Keep selection markers visible. Use spacing, fills and borders without shadows.

**Photo and file evidence.** Give photographs and file evidence a plain background. Preserve high contrast for controls over photographs. Reserve Prism colours for data such as storage category keys and photo labels.

**The State Has Words Rule.** Pair status with a label or an accessible state. Distinguish an offline library, a missing file, a failed request and an empty result.

## Typography

[Inter Variable](src/theme/fonts.ts) ships locally. Apple system fonts, Segoe UI and sans-serif provide fallbacks. Tabular numbers keep dates, counts and sizes aligned. The scale follows the space each task needs.

| Role             | Size and leading | Application                                                            |
| ---------------- | ---------------- | ---------------------------------------------------------------------- |
| Welcome          | 26 px, 1.2       | Semibold introduction, reduced to 22 px at window heights up to 620 px |
| Page title       | 18 / 24 px       | Weight 600, tracking −0.02em, one line                                 |
| Settings section | 16 px            | Weight 600, tracking −0.01em in Library locations                      |
| Body             | 14 px, 1.5       | Reading and everyday guidance                                          |
| Controls         | 13 / 20 px       | Medium actions, semibold primary actions, regular input text           |
| Compact labels   | 12 px            | Counts, years, filter chips and filmstrip states                       |

Limit long explanations to about 72ch where space allows. Use 1.55–1.6 line spacing for sustained guidance. Keep full width available to paths and evidence tables. Separate Map's offline coverage from the Satellite privacy notice. In comparisons, keep the name on its own line and expose the full name on hover so that availability remains visible.

## Layout

The native window opens at 1180 × 780 with a 660 × 560 outer minimum. Windows decorations can reduce the content area further. Align the brand and page headers at 64 px. Keep errors inside the workspace so navigation stays available.

- **Window width.** The 240 px sidebar narrows to 184 px at 850 px or below. The collapsed rail is 72 px. At 600 px or below the rail is the default unless toggled during the session. Navigation and footer share an inset.
- **Workspace width.** Albums / Tags condenses toolbar labels at 760 and 560 px of available space. Wrap album fields and library location actions to fit their container. Keep the viewer's independently scrolling Info panel to the right of the photo.
- **Activity.** Reserve an 8 px circle beside Backup, Folder Sync and Devices in both navigation sizes. Keep it clear of the icon and expose the same state as text.
- **Spacing.** Use the [theme scale](src/theme/index.ts) for control groups. The root is 14 px, so spacing token `3` (0.75rem) gives 10.5 px. Fixed gallery and header measurements stay in pixels.

### Layout and controls

Match the gallery's 6 px gutters to its virtual extents. Keep aspect ratio, chronology, bounded feeds and the visible photo anchor when rows change. Reserve at least 90 × 110 px per gallery tile for the controls. Fit very tall portraits and panoramas inside the tile without cropping. Reserve 32 px for the date rail above thumbnail controls. Hide the floating month label at rest and keep drag and keyboard navigation available.

Display options controls view mode, thumbnail size and grid fit. Filters update the query as the user edits. Keep each size unit inside its minimum or maximum amount control, with validation and busy states intact. Give map and album filters a separate row for context and actions. Leave room to type next to the map area in search.

In the album picker, keep the count and save action visible while the photo list scrolls. A thumbnail toggles selection. Place preview retry in the lower corner, away from the selection marker and failure text.

## Elevation & Depth

Use a solid surface with a fine border for batch actions, floating viewer controls, menus and dialogs. Use a two-tone outline for focus over photographs. Omit shadows throughout the app.

Keep keyboard focus distinct from elevation. The shared ring is 2 px wide with a 2 px offset. Shared buttons increase the offset to 5 px. Keep focus visible inside scroll regions and restore it after closing a dialog or viewer.

## Shapes

Use the control radius (0.8rem) on fields and secondary buttons, the pill radius (2rem) on primary actions and the panel radius (1.2rem) on floating toolbars and dialogs. Keep Settings sections flat with a divider. Use the thumbnail's 5 px outer radius and 4 px image clipping to keep rows visually aligned.

## Components

### Appearance and typography

- **Buttons.** The [button recipe](src/components/Button/Button.recipe.ts) starts at 36 px in both dimensions. Use 7 px vertical padding and spacing token `3` horizontally. Solid buttons use `5` horizontally above 760 px. The default outline variant uses a panel fill and transparent border. Hover uses the hover surface and press uses selection. Solid buttons return to their primary fill on press. Disabled controls use 55% opacity.
- **Fields and chips.** [Inputs](src/components/Input/Input.recipe.ts) share button height and padding with a visible control border. Keep a label, helper text and any error connected to the field. Active filter buttons wrap as a group. Each is at least 28 px high and at most 200 px wide, with a named removal action.
- **Navigation.** Mark the current page with a filled row, semibold text and `aria-current`. Keep the icon's accessible name when labels collapse. Use a subtle hover fill for other destinations.
- **Photo controls.** Centre a 28 px dark translucent mark and light glyph inside each 36 px target. Align checkbox and heart insets, stacking targets on narrow portraits. Reveal controls on hover or keyboard focus. Keep selection controls visible in explicit selection and album pickers. Fill the heart after catalog confirmation.
- **Batch actions.** Show the count and identify all matching results. Wrap controls within half the workspace height and scroll overflow. Tag editing keeps the scope visible and preserves a hidden draft.
- **Viewer.** Keep 44 px photo buttons in one row. Let the filmstrip scroll horizontally. Distinguish retrying an original from retrying its preview. Preserve loading, unavailable and lower-detail states.
- **Motion.** Buttons change colour over 140 ms. Thumbnail controls appear over 150 ms on hover and immediately on keyboard focus. Preview reveals use 400 ms. Respect reduced motion and suppress unnecessary work in hidden windows.

### Style ownership

Use Chakra v3 props, local `css` objects and colocated recipes. Keep shared semantic tokens, document defaults and keyframes in the theme. Keep dynamic virtual geometry inline and retain the font and MapLibre stylesheet imports. Use native semantics, portalled overlays, labelled icon buttons and Field wiring.

See [coding conventions](docs/TYPESCRIPT_STRUCTURE.md), [current behaviour](docs/CODEX_SPEC.md) and [verification](docs/ACCEPTANCE_TESTS.md). The [archive](docs/changelog/2026-11-09/DESIGN.md) retains previous directions and their evidence.

## Do's and Don'ts

### Do:

- **Do** use Stillharbour's British spelling and the [unchanged owner SVG](assets/branding/stillharbour-logo.svg).
- **Do** keep selection scope, disabled reasons, recovery guidance and retry actions visible.
- **Do** check both appearances, keyboard focus and narrow layouts with long filenames.

### Don't:

- **Don't** recolour the mark, ship reference screenshots or invent counts, metadata or previews.
- **Don't** imply that a cached preview proves integrity, duplicate equality or recovery.
- **Don't** present a simulation or disabled operation as a real file change.
- **Don't** add global component selectors or generate style rules for every scroll position.
