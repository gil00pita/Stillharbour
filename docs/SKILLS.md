# Stillharbour project skills

Choose the skill that fits the current change. This shortlist covers the skills
checked into [`.agents/skills`](../.agents/skills). Personal and system skills
can also appear in your editor.

## Top eight for everyday work

These are ordered by how often they help with the desktop app and the impact
of getting that work right.

| Skill                                                                                   | When to use it                                                                                            |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [`rust-best-practices`](../.agents/skills/rust-best-practices/SKILL.md)                 | Review ownership, resource lifetimes and typed errors in the Rust core and Tauri commands.                |
| [`debugging-strategies`](../.agents/skills/debugging-strategies/SKILL.md)               | Reproduce startup, scan or playback failures with a disposable catalog and isolate the failing component. |
| [`rust-async-patterns`](../.agents/skills/rust-async-patterns/SKILL.md)                 | Keep file scans, face detection and preview work bounded, cancellable and off the UI thread.              |
| [`chakra-ui-builder`](../.agents/skills/chakra-ui-builder/SKILL.md)                     | Build accessible Chakra UI v3 pages, forms and dialogs with the existing Stillharbour tokens.             |
| [`javascript-testing-patterns`](../.agents/skills/javascript-testing-patterns/SKILL.md) | Cover user flows and failure states with Vitest and Testing Library.                                      |
| [`sql-optimization-patterns`](../.agents/skills/sql-optimization-patterns/SKILL.md)     | Investigate slow SQLite catalog searches, album queries and pagination with query plans.                  |
| [`vercel-react-best-practices`](../.agents/skills/vercel-react-best-practices/SKILL.md) | Reduce unnecessary renders and expensive work in photo grids and viewers.                                 |
| [`accessibility-compliance`](../.agents/skills/accessibility-compliance/SKILL.md)       | Check keyboard navigation, focus, labels and contrast in galleries and dialogs.                           |

## More specific tasks

| Skill                                                                                       | When to use it                                                                                   |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| [`chakra-ui-refactor`](../.agents/skills/chakra-ui-refactor/SKILL.md)                       | Bring existing controls and layouts into line with the project’s Chakra v3 conventions.          |
| [`refactoring-ui`](../.agents/skills/refactoring-ui/SKILL.md)                               | Improve visual hierarchy and spacing in dense panels such as People and Activity.                |
| [`responsive-design`](../.agents/skills/responsive-design/SKILL.md)                         | Check narrow desktop windows and the guest gallery on smaller screens.                           |
| [`screen-reader-testing`](../.agents/skills/screen-reader-testing/SKILL.md)                 | Check navigation, dialog announcements and progress updates with NVDA and VoiceOver.             |
| [`typescript-advanced-types`](../.agents/skills/typescript-advanced-types/SKILL.md)         | Type IPC responses and asynchronous UI states using the generated bindings.                      |
| [`stride-analysis-patterns`](../.agents/skills/stride-analysis-patterns/SKILL.md)           | Review trust boundaries around sharing, uploads, helper processes and local credentials.         |
| [`github-actions-templates`](../.agents/skills/github-actions-templates/SKILL.md)           | Maintain the Windows and macOS checks and isolate CI failures.                                   |
| [`dependency-upgrade`](../.agents/skills/dependency-upgrade/SKILL.md)                       | Plan pinned dependency upgrades and check compatibility with the native adapters.                |
| [`git-advanced-workflows`](../.agents/skills/git-advanced-workflows/SKILL.md)               | Recover commits, work across worktrees and resolve merge conflicts.                              |
| [`code-review-excellence`](../.agents/skills/code-review-excellence/SKILL.md)               | Review changes for regressions, missing tests and risks to originals.                            |
| [`architecture-decision-records`](../.agents/skills/architecture-decision-records/SKILL.md) | Record design decisions and alternatives in the existing ADR series.                             |
| [`technical-documentation`](../.agents/skills/technical-documentation/SKILL.md)             | Keep the user guide, validation steps and release limitations aligned with implemented behavior. |

## Project boundaries

Follow [the repository instructions](../AGENTS.md), the
[preservation contract](PRESERVATION_CONTRACT.md) and the
[validation guidance](DEVELOPMENT.md#validation-and-ci) when applying a skill.
Check SQL examples against the bundled SQLite runtime. Apply client-side React
guidance to the Vite frontend. Use the existing native test harness for Tauri
behavior and disposable fixtures for files and catalogs.

Keep a project skill when it supports a concrete Stillharbour task and adds
guidance beyond the existing set. Update this list when a skill is added or
removed. Keep each skill’s referenced files together with its `SKILL.md`.
