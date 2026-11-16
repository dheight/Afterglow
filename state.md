# Afterglow Overlay project state

The project is a Windows-first Electron desktop overlay. The default toggle is Shift+Tab. Widget state is independent for each layout.

## File ownership

| Owner | Files |
| --- | --- |
| Architect | Electron main process, preload, package configuration, architecture notes |
| Coder | Renderer HTML, styles, scripts and renderer assets |
| QA | Test files and verification notes |
| Coordinator | README, state.md, log.md and delivery archive |

Only the listed owner edits a file while work is active. QA sends bugs to the coordinator for assignment. The coordinator records status and verifies fixes before closing queue entries.

## Task queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T01 | Architect | Electron 40+ shell, shortcut settings, local media and API integration | Complete |
| T02 | Coder | Widget controls, five-second title hover, resizing, layout persistence, themes, backgrounds and animations | Complete |
| T03 | QA | Functional regression tests and platform limitations | Complete |
| T04 | Coordinator | Windows run instructions and verified delivery archive | Complete |
| T05 | QA | Verify native Windows shortcut delivery, media playback and game overlay on a Windows host | Blocked here by platform availability |

## Bug queue

| ID | Owner | Issue | Status |
| --- | --- | --- | --- |
| B01 | Coder | Hidden title hover region can intercept widget content clicks | Fixed and verified |
| B02 | Coder | Default Weather card clips location search and Notes shows an unnecessary scrollbar | Fixed and verified |

## Revision queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T06 | Architect | Weather resilience, GPU configuration, Google account sync and media/link interfaces | Complete |
| T07 | Coder | Unified toolbar, title recovery, zoom, clock fitting, themes, and tabbed widget groups | Complete |
| T08 | Coordinator | New widgets, provider research, and themed GPU-composited effects | Complete |
| T09 | QA | Regression verification for the revision | Complete |

| ID | Owner | Issue | Status |
| --- | --- | --- | --- |
| B03 | Coder | Hidden title does not recover on Windows | Fixed in Chromium. Native retest queued |
| B04 | Architect | Weather shows raw Electron fetch failure | Fixed and verified with simulated outages |

| ID | Owner | Follow-up | Status |
| --- | --- | --- | --- |
| T10 | QA | Test native title recovery, GPU compositor, local video, and live Google sign-in | Blocked here by platform and account availability |

## Canvas and dashboard queue

| ID | Owner | Task | Status |
| --- | --- | --- | --- |
| T11 | Architect | Review Raven pan, zoom, and glass interactions | Complete |
| T12 | Coordinator | World-coordinate canvas, compact toolbar, theme effects, and glass settings | Complete |
| T13 | Coder | Briefing, Focus Timer, System Monitor, and native pointer sample | Complete |
| T14 | QA | Verify the new interactions, widget data, and existing layout workflows | Chromium and simulated Electron checks passed |
| B05 | Coordinator | Recurring Windows hidden-title hover failure | Native cursor fallback and manual recovery implemented. Native Windows retest open |
