---
name: pikabo-testing-extensions
description: Use when writing, running, or debugging automated tests for a Chrome or Chromium extension — driving its popup, options page, content scripts or MV3 service worker, checking a file it exports (PDF, image, Markdown, CSV), or working out why it misbehaves in a real browser. Also use when asked to verify an extension change without testing it by hand.
---

# Testing a Chrome extension with pikabo

`pikabo` loads an unpacked extension into a real Chromium and drives every part of it, then
writes a report. Use it instead of asking a human to click through the browser.

Run commands from the extension directory (the one containing `manifest.json`).

## Start here, always

```bash
pikabo doctor --ext .     # Chromium present? manifest parses?
pikabo explore --ext .    # generate a smoke suite from the manifest and run it
```

`explore` reads `manifest.json`, works out what surfaces exist, writes
`tests/smoke.generated.yaml`, and runs it. Do this before writing any test by hand: it tells you
the popup path, options path, content-script match patterns and permissions, and it establishes
whether the extension is healthy at all.

Never hand-write a suite before running `explore`. Half of what you would guess is already known.

## Extension contexts

This is the point of the tool. `in:` picks which one a step acts on.

| `in:` | What it is |
| --- | --- |
| `page` | the web page under test, where content scripts run |
| `popup` | the extension popup, as a real document |
| `options` | the options page |
| `worker` | the MV3 service worker — `chrome.storage`, `chrome.runtime`, alarms, messaging |
| `sidepanel` | the manifest-declared side-panel document |
| `devtools` | the DevTools extension document for DOM/console smoke tests |
| `background` | an MV2 persistent background page, where supported |
| `offscreen` | an MV3 offscreen document; use `eval` because it has no visible page |

Opening a surface makes it active, so following steps need no `in:`. Use `triggerAction`,
`triggerCommand`, and `triggerContextMenu` for Chrome event surfaces with no testable DOM.

## Recording instead of writing

`pikabo record --ext . --out tests/flow.yaml` opens a real browser, watches an interaction and
writes it out as a suite. This needs a human at the keyboard, so suggest it to the user rather
than running it yourself; for generating tests unattended use `explore`.

## Writing a suite

YAML. One action per step. The complete step vocabulary is in
`docs/steps.md` in the pikabo repo; `pikabo --help` lists commands and flags only. If
neither is to hand, `pikabo explore` output plus the examples below cover most cases.

```yaml
name: my extension

after:
  - clearStorage            # optional explicit cleanup in --isolation reset mode

tests:
  - name: popup saves a setting
    steps:
      - navigate: https://example.com
      - openPopup
      - click: "#save"
      - waitForText:
          selector: "#status"
          text: Saved
      - assertStorage:
          key: lastSave
          exists: true
      - assertNoConsoleErrors:
          contexts: [popup, worker]
```

Run it:

```bash
pikabo run tests --ext .
```

Exit code is non-zero if anything failed.

Every test gets a fresh browser profile by default. `--isolation reset` instead reuses one scrubbed
on-disk profile while relaunching Chrome between tests, which also clears service-worker memory.
Keep the fresh-profile default for the strongest CI boundary.

## Gotchas that cost real time

These are not obvious and each one has bitten:

1. **Scope console assertions on live sites.** A bare `assertNoConsoleErrors` covers every
   context including the page, so third-party scripts on a real site fail your test at random.
   Use `contexts: [popup, worker]` whenever the page under test is not one you control.

2. **Give generation steps their own timeout.** Producing a PDF or a large image can take 10–90
   seconds, far past the default. Put `timeout: 90000` on the `waitForDownload` and the
   assertion, not on the whole suite.

3. **A bare `{` starts a YAML flow mapping.** Any `eval` script containing an object literal
   must use a block scalar:
   ```yaml
   - eval:
       script: |
         return await chrome.runtime.sendMessage({ type: 'ping' });
       in: popup
   ```

4. **`chrome.runtime.sendMessage` from the worker does not reach the worker's own listener.**
   Chrome never delivers a message back to its sender. Send from `popup` or a content script
   instead.

5. **Capture-style PDFs contain no text.** Extensions that screenshot a page produce a rasterised
   PDF, so `containsText` can never match. Assert on `pages`, `width`, `minHeight`, `minBytes`
   instead. `assertPdf` reports `rasterised` when this is the case.

6. **Wait for extension events instead of sleeping.** Runtime messages, storage changes, tabs,
   downloads, alarms, permissions, commands, context menus, notifications and content-script
   execution are recorded. Prefer `waitForExtensionEvent` over `wait:` when one of those effects
   is the real completion signal.

7. **Close install tabs explicitly when they affect the current test.** Put `closeOtherTabs` in
   `before:`. Fresh-profile isolation prevents cross-test leakage, but an extension can still open
   a welcome tab during its own installation at the start of that test.

## Checking an exported file

Downloads are captured wherever they come from — including
`chrome.downloads.download()` called from the service worker, which involves no page at all —
and land in `<out>/downloads/` under the name the extension asked for.

```yaml
- click: "#export-pdf"
- waitForDownload:
    pattern: "Report*.pdf"
    timeout: 90000
- assertPdf:
    pattern: "Report*.pdf"
    pages: 1
    width: 595.28          # A4 width in points; 72pt = 1 inch
    minHeight: 1000        # short page = only the viewport was captured
    minBytes: 50000        # a blank capture collapses to a few KB
    producer: /jsPDF/
```

`assertFile` covers other formats: `minBytes`, `maxBytes`, `contains`.

## Reading the results

Written to `pikabo-results/` by default, and cleared at the start of every run — everything in
there belongs to the latest run. Pass `--no-clean` to keep the previous one for comparison.

- **`summary.md`** — read this first. Compact pass/fail table plus failure detail. Cheapest.
- **`results.json`** — the full tree: every step, its status, timing, error, and screenshot path.
  Parse this when you need specifics.
- **`screenshots/<suite>/<test>/`** — one directory per test, named `<step index>-<action>.png`
  with the index zero-padded. The index matches `results.json`, so a failure at step 7 is
  `07-*.png`. Numbering has gaps by design: only steps that change the screen are captured unless
  `--shots all` is passed. Look at the failing step's screenshot before theorising about a cause.
- **`report.html`** — self-contained, for a human to open. Do not read it; it has base64 images
  inlined and will flood your context.
- **`dom/` and `traces/`** — a failed step’s serialized page plus the retained Playwright trace.
  Open a trace with `npx playwright show-trace <trace.zip>`.
- **`videos/<test>.webm`** — with `--video on`, one labelled replay that follows the testcase
  across page, popup, options, and other visible contexts. Raw Playwright recordings are kept in
  `videos/raw/`; ffmpeg is required to compose them.

## Permission audit

Every run compares the `chrome.*` namespaces the extension actually reached against
`manifest.json`, and reports the result in `summary.md` and `results.json` under `permissions`.

- **used but not declared** is a real bug — the namespace is `undefined` in a production install.
  Fix the manifest.
- **declared but not observed** is a hint, not a verdict. Check `lowCoverage` first: if the run
  performed few interactions, the finding reflects thin tests rather than an over-broad manifest.
  Never advise removing a permission on the strength of a smoke run.

Content scripts cannot be instrumented, and permissions with no API (`activeTab`,
`unlimitedStorage`, `clipboardWrite`) are reported as not observable.

## When a test fails

1. Read `summary.md`. Failure messages are written to be actionable — a missing selector reports
   what elements *are* present, not just a timeout.
2. Look at the failing step's screenshot.
3. Check the console: failures include console errors from every observed context. Service worker
   startup errors are captured with file and line.
4. Re-run just that test: `pikabo run tests --ext . --grep "part of the name"`.
5. To watch it happen, add `--headed`. To keep the browser profile, add `--keep-profile`.

Do not add `wait:` steps to fix flakiness. Use `waitFor`, `waitForText`, or `waitForDownload`.

## Exploring interactively

If a suite is hard to write because the extension's UI is unfamiliar, pikabo also ships an
MCP server (`pikabo mcp --ext .`) that holds one browser open across calls, so you can click
around and read the console before committing to YAML. Only worth it when you are genuinely
exploring; for running tests the CLI is faster.

## Command reference

| Command | Purpose |
| --- | --- |
| `pikabo explore --ext .` | Generate a smoke suite from the manifest and run it |
| `pikabo record --ext .` | Record a human's interaction as a suite (needs a person) |
| `pikabo run <paths> --ext .` | Run suite files or directories |
| `pikabo init --ext .` | Scaffold `tests/smoke.yaml` |
| `pikabo doctor --ext .` | Check the environment |

Useful flags: `--headed`, `--grep`, `--bail`, `--timeout`, `--shots all|step-end|failures|none`,
`--trace on|off|retain-on-failure`, `--video on`, `--browser-channel chromium|chrome|chrome-beta`,
`--isolation fresh-profile|reset`, `--out <dir>`, `--locale <lang>`, `--viewport <WxH>`, `--no-color`.

`--locale ja` is the only reliable way to test a localized extension: the page locale alone does
not change what `chrome.i18n.getMessage` returns. Run the suite once per language with a
separate `--out` for each.

If `pikabo` is not on PATH, it has not been installed — see the pikabo README for running
it from a clone (`node <repo>/dist/cli.js`) or via `npm link`.
