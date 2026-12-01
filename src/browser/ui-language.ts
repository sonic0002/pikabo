import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright-core';

/**
 * Chrome's UI language — the one `chrome.i18n.getMessage` and `__MSG_*__` resolve against — is
 * not the same as the page locale Playwright emulates. Playwright's `locale` changes
 * `navigator.language`, `Accept-Language` and even `chrome.i18n.getUILanguage()`, but the
 * extension's messages still come from the browser's real UI language. Each platform picks that
 * up differently:
 *
 * - Windows: the `--lang` switch.
 * - Linux: the `LANGUAGE` environment variable (`--lang` is ignored there), so both are set.
 * - macOS: neither. Chrome reads the Cocoa `AppleLanguages` preference of its own app bundle at
 *   startup. Passing it as a launch argument does not work, because Chrome treats the value as a
 *   URL to open, so the preference is written to the browser's domain just before launch and
 *   restored as soon as the browser is up.
 */

/** Normalise `zh_CN`, `zh-cn`, `ja` and friends to BCP 47 (`zh-CN`, `ja`). */
export function normaliseLocale(locale: string): string {
  const parts = locale.trim().replace(/_/g, '-').split('-').filter(Boolean);
  if (!parts.length || !/^[a-z]{2,3}$/i.test(parts[0]!)) {
    throw new Error(`Invalid locale ${JSON.stringify(locale)}. Use a language tag such as "ja", "de" or "zh-CN".`);
  }
  return parts
    .map((part, i) => {
      if (i === 0) return part.toLowerCase();
      if (part.length === 2) return part.toUpperCase();
      if (part.length === 4) return part[0]!.toUpperCase() + part.slice(1).toLowerCase();
      return part;
    })
    .join('-');
}

export interface UiLanguageSetup {
  args: string[];
  env?: Record<string, string>;
  /** Undo anything written outside the browser process. Safe to call more than once. */
  restore(): void;
}

/** Bundle identifiers for the Playwright channels, used when no executable path is known. */
const CHANNEL_BUNDLE_IDS: Record<string, string> = {
  chrome: 'com.google.Chrome',
  'chrome-beta': 'com.google.Chrome.beta',
  'chrome-dev': 'com.google.Chrome.dev',
  'chrome-canary': 'com.google.Chrome.canary',
  msedge: 'com.microsoft.edgemac',
  'msedge-beta': 'com.microsoft.edgemac.Beta',
  'msedge-dev': 'com.microsoft.edgemac.Dev',
  'msedge-canary': 'com.microsoft.edgemac.Canary',
};

export function prepareUiLanguage(
  locale: string,
  browser: { browserPath?: string; channel: string },
): UiLanguageSetup {
  const tag = normaliseLocale(locale);
  const args = [`--lang=${tag}`];
  if (process.platform === 'linux') {
    return { args, env: { LANGUAGE: tag.replace(/-/g, '_') }, restore() {} };
  }
  if (process.platform !== 'darwin') return { args, restore() {} };

  const bundleId = macBundleId(browser);
  if (!bundleId) {
    throw new Error(
      `Cannot set the browser UI language to ${tag}: the macOS app bundle for ` +
        `${browser.browserPath ?? `channel "${browser.channel}"`} could not be found.`,
    );
  }
  const previous = readAppleLanguages(bundleId);
  execFileSync('defaults', ['write', bundleId, 'AppleLanguages', '-array', tag]);
  let restored = false;
  return {
    args,
    restore() {
      if (restored) return;
      restored = true;
      try {
        if (previous) execFileSync('defaults', ['write', bundleId, 'AppleLanguages', '-array', ...previous]);
        else execFileSync('defaults', ['delete', bundleId, 'AppleLanguages'], { stdio: 'ignore' });
      } catch {
        /* nothing to restore, or the domain vanished; neither should fail the run */
      }
    },
  };
}

function macBundleId(browser: { browserPath?: string; channel: string }): string | undefined {
  let executable = browser.browserPath;
  if (!executable && browser.channel === 'chromium') {
    try {
      executable = chromium.executablePath();
    } catch {
      executable = undefined;
    }
  }
  if (executable) {
    const app = enclosingApp(executable);
    if (app) {
      try {
        const id = execFileSync('plutil', ['-extract', 'CFBundleIdentifier', 'raw', join(app, 'Contents', 'Info.plist')], {
          encoding: 'utf8',
        }).trim();
        if (id) return id;
      } catch {
        /* fall through to the channel table */
      }
    }
  }
  return CHANNEL_BUNDLE_IDS[browser.channel];
}

function enclosingApp(path: string): string | undefined {
  let dir = path;
  while (dir && dir !== dirname(dir)) {
    if (dir.endsWith('.app') && existsSync(join(dir, 'Contents', 'Info.plist'))) return dir;
    dir = dirname(dir);
  }
  return undefined;
}

/** The current per-app `AppleLanguages` array, or undefined when the app has none of its own. */
function readAppleLanguages(bundleId: string): string[] | undefined {
  try {
    const out = execFileSync('defaults', ['read', bundleId, 'AppleLanguages'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out
      .split('\n')
      .map((line) => line.trim().replace(/,$/, '').replace(/^"(.*)"$/, '$1'))
      .filter((line) => line && line !== '(' && line !== ')');
  } catch {
    return undefined;
  }
}
