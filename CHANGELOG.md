# Changelog

Notable changes to pikabo. Format follows [Keep a Changelog][kac]; versions follow
[Semantic Versioning][semver].

Before 1.0 the suite format is the stable surface: a change that stops an existing suite running
is a minor version bump and is listed under **Changed** with the migration.

## [Unreleased]

## [0.2.1] — 2026-12-01

### Added

- **`--locale <lang>`** runs the browser in that UI language, so `chrome.i18n` and `__MSG_*__`
  resolve from the matching `_locales` folder, and sets the page locale too. On macOS pikabo sets
  the browser's per-app `AppleLanguages` just for the launch; on Linux it sets `LANGUAGE` and on
  Windows it passes `--lang`. The run summary shows the locale.
- **`--viewport <WxH>`** fixes the page viewport, for example `1280x800` for store screenshots.

### Fixed

- **`openPopup` no longer shrinks the page's real window in headless runs.** Sizing the popup tab
  resized the one window behind every tab, so `chrome.tabs.captureVisibleTab` captured the page at
  popup size and screenshot extensions produced cropped images. The window's bounds are now
  restored once the popup is open.
- **`reset` isolation no longer fails on newer Microsoft Edge.** Visiting an extension page
  recorded its origin as `"null"` (Node's URL parser does not know `chrome-extension:`), and
  Edge now rejects `Storage.clearDataForOrigin` for that value. The origin is now built from the
  URL's scheme and host.

## [0.2.0] — 2026-11-11

### Changed

- **The agent skill is now `pikabo-testing-extensions`** (was `testing-extensions`), so searching
  for pikabo on [skills.sh](https://skills.sh) finds it and it cannot clash with another package's
  skill of the same generic name. Install paths change to match, for example
  `.claude/skills/pikabo-testing-extensions/SKILL.md` and `docs/pikabo-testing-extensions.md`.
  Migration: run `pikabo skill install` again (with `--global` if that is how you installed). It
  writes the new copy and removes the old one; `pikabo skill check` flags old copies as out of date.

### Added

- **Microsoft Edge is a supported browser.** `--browser-channel msedge`, covered in CI on Linux
  and Windows. Edge is Microsoft-branded Chromium and never inherited Chrome's `--load-extension`
  removal, so unpacked extensions load there normally.

### Fixed

- **A tab that never acknowledges `close()` no longer stalls the run.** `closeOtherTabs` and the
  `reset` isolation mode awaited each close without a bound. Edge opens `edge://downloads-hub/` by
  itself on the first download and then ignores the protocol close while another page is open,
  which hung the run until the test timed out. Each close now gets 5 seconds, and the reported
  count only includes tabs that actually closed.

## [0.1.0] — 2026-08-05

First release.

### Requirements

- **Node 22 or newer.** Node 20 and 21 have no global `WebSocket`, which the service-worker
  console capture depends on; on those versions a broken extension could report a clean run.
  pikabo now refuses rather than degrading silently.
- **Chromium / Chrome for Testing**, not stable Google Chrome — see above.

### Added

- **Extension loading without a patched browser.** `--load-extension` plus
  `--disable-features=DisableLoadExtensionCommandLineSwitch` against a throwaway profile, so no
  forked or recompiled Chromium is needed. Requires Chromium / Chrome for Testing, which
  Playwright installs and pikabo uses by default; stable Google Chrome no longer loads unpacked
  extensions from the command line and is not supported.
- **Four addressable contexts** — `page`, `popup`, `options` and the MV3 service `worker` — so a
  suite can drive the parts of an extension that ordinary browser automation cannot reach.
- **YAML suites** with 50 steps and an `eval` escape hatch, validated against a JSON Schema before
  the browser launches, with line numbers and "did you mean" suggestions on a typo.
- **`pikabo explore`** — reads `manifest.json`, generates a smoke suite covering every declared
  surface, and runs it. No hand-written test required.
- **`pikabo record`** — drives a real browser and writes what you did as a suite. Typing
  collapses into one `fill`; context switches emit their opener; selectors prefer `id`,
  `data-testid`, `name`, `aria-label` and button text over structural paths.
- **Permission audit.** Records which `chrome.*` namespaces the extension actually reaches and
  compares against `manifest.json`, reporting permissions declared but not observed, and APIs used
  without being declared. Findings state their own coverage limits.
- **Service-worker startup errors** captured over the DevTools protocol, including anything thrown
  before instrumentation could be installed, with file and line.
- **Downloads captured wherever they originate**, including `chrome.downloads.download()` from a
  service worker, preserved under the filename the extension asked for.
- **Reports**: self-contained HTML with inlined screenshots, `results.json`, `summary.md`, and
  optional WebM/GIF recordings. One screenshot directory per test, zero-padded so files sort into
  execution order.
- **`assertPdf` and `assertFile`** for validating exported artefacts — page count, geometry, byte
  size, producer, and text where the document has any.
- **MCP server** (`pikabo mcp`) exposing the runner primitives to an agent over stdio.
- **Agent skill** (`pikabo skill install`) for Claude Code, Codex/AGENTS.md and Cursor, project
  or global, with `skill check` to find copies that have fallen behind.
- CI running unit and integration tests across Linux, macOS and Windows on Chromium.

[kac]: https://keepachangelog.com/en/1.1.0/
[semver]: https://semver.org/spec/v2.0.0.html
[Unreleased]: https://github.com/sonic0002/pikabo/compare/v0.2.1...HEAD
[0.2.1]: https://github.com/sonic0002/pikabo/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/sonic0002/pikabo/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/sonic0002/pikabo/releases/tag/v0.1.0
