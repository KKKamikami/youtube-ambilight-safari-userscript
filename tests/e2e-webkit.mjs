import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_FILE = path.join(ROOT_DIR, 'dist/youtube-ambilight-safari.user.js');
const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(ROOT_DIR, 'tmp-e2e');
const ENGINE = process.env.E2E_ENGINE || 'chrome';

// Public, colorful, non-age-restricted YouTube video (Big Buck Bunny 60fps 4K)
const TEST_VIDEO_URL =
  process.env.E2E_VIDEO_URL || 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
const userscriptSource = fs.readFileSync(DIST_FILE, 'utf8');

// Wrap the userscript with Tampermonkey-like lexical GM_* bindings and Safari UA simulation
const wrappedInitPath = path.join(os.tmpdir(), 'ytal-safari-e2e-init.js');
const wrappedInitCode = `
(() => {
  if (!/^https:\\/\\/(www\\.)?youtube\\.com\\//.test(location.href)) return;
  if (location.search.includes('is_popout=1')) return;

  const CACHE_KEY = '__ytal_e2e_gm_cache__';
  const loadCache = () => {
    try {
      return new Map(JSON.parse(sessionStorage.getItem(CACHE_KEY) || '[]'));
    } catch {
      return new Map();
    }
  };
  const saveCache = (map) => {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(map.entries())));
    } catch {}
  };
  const cache = loadCache();

  const GM_getValue = (key, defaultValue) =>
    cache.has(key) ? cache.get(key) : defaultValue;

  const GM_setValue = (key, value) => {
    cache.set(key, value);
    saveCache(cache);
    try { window.__e2eGmSync?.('set', key, value); } catch {}
  };

  const GM_deleteValue = (key) => {
    cache.delete(key);
    saveCache(cache);
    try { window.__e2eGmSync?.('delete', key); } catch {}
  };

  const GM_listValues = () => Array.from(cache.keys());

  const GM_addStyle = (css) => {
    const style = document.createElement('style');
    style.textContent = css;
    const attach = () => {
      const parent = document.head || document.documentElement;
      if (parent) {
        parent.appendChild(style);
        return true;
      }
      return false;
    };
    if (!attach()) {
      const obs = new MutationObserver(() => {
        if (attach()) obs.disconnect();
      });
      obs.observe(document, { childList: true, subtree: true });
    }
    return style;
  };

  const GM_registerMenuCommand = (title, fn) => {
    try { window.__e2eGmSync?.('menu', title); } catch {}
    window.__e2eMenus = window.__e2eMenus || [];
    window.__e2eMenus.push({ title, fn });
  };

  const unsafeWindow = window;

  try {
    ${userscriptSource}
  } catch (err) {
    console.error('[e2e] Userscript bootstrap error:', err);
    window.__e2eBootstrapError = String(err?.stack || err);
  }
})();
`;
fs.writeFileSync(wrappedInitPath, wrappedInitCode, 'utf8');

async function launchBrowser() {
  if (ENGINE === 'webkit') {
    console.log('[e2e] Launching Playwright WebKit...');
    return await webkit.launch({ headless: true });
  }
  console.log('[e2e] Launching local Chrome with Safari UA + Tampermonkey sandbox simulation...');
  return await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
}

async function run() {
  const browser = await launchBrowser();

  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
    userAgent:
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Safari/605.1.15',
  });

  const gmStore = new Map();
  const registeredMenus = [];

  await context.exposeFunction('__e2eGmSync', (op, key, val) => {
    if (op === 'set') gmStore.set(key, val);
    else if (op === 'delete') gmStore.delete(key);
    else if (op === 'menu') registeredMenus.push(key);
  });

  await context.addInitScript({ path: wrappedInitPath });

  const page = await context.newPage();

  const ytalConsoleErrors = [];
  const ytalConsoleWarnings = [];
  const ytalConsoleLogs = [];
  const pageErrors = [];

  page.on('pageerror', (err) => {
    pageErrors.push(String(err?.stack || err));
  });

  page.on('console', (msg) => {
    const text = msg.text();
    if (
      text.includes('Ambient light') ||
      text.includes('YTAL') ||
      text.includes('[e2e]')
    ) {
      if (msg.type() === 'error') ytalConsoleErrors.push(text);
      else if (msg.type() === 'warning') ytalConsoleWarnings.push(text);
      else ytalConsoleLogs.push(text);
    }
  });

  try {
    console.log(`[e2e] Navigating to ${TEST_VIDEO_URL}...`);
    await page.goto(TEST_VIDEO_URL, { waitUntil: 'domcontentloaded', timeout: 45000 });
    console.log('[e2e] DOM loaded, waiting for YouTube player & Ambient Light...');

    await page.waitForSelector('video.html5-main-video', { timeout: 30000 });
    await page.waitForSelector('.ytp-ambientlight-settings-button', {
      timeout: 30000,
    });

    // Seek to a colorful scene and ensure video playback so ambient light draws bright glow
    await page.evaluate(async () => {
      const v = document.querySelector('video.html5-main-video');
      if (v) {
        v.muted = true;
        try {
          await v.play();
        } catch {}
        if (Number.isFinite(v.duration) && v.duration > 45) {
          v.currentTime = 40;
        }
      }
    });
    await page.waitForTimeout(4500);

    const diagnostics = await page.evaluate(() => {
      const rootStyle = getComputedStyle(document.documentElement);
      const cssLoaded = rootStyle.getPropertyValue('--ytal-content-loaded').trim();
      const noise1 = rootStyle.getPropertyValue('--ytal-noise-1').trim();
      const enabledAttr = document.documentElement.hasAttribute(
        'data-ambientlight-enabled',
      );
      const ambilightElem = document.querySelector('.ambientlight');
      const canvases = Array.from(
        document.querySelectorAll('.ambientlight canvas'),
      ).map((c) => ({
        className: c.className,
        width: c.width,
        height: c.height,
        rect: c.getBoundingClientRect().toJSON(),
      }));
      const settingsBtn = document.querySelector(
        '.ytp-ambientlight-settings-button',
      );
      const warningBanner = Array.from(
        document.querySelectorAll('html > div'),
      ).find((d) => d.textContent?.includes('Ambient light for YouTube'));
      const al = window.ambientlight;
      return {
        bootstrapError: window.__e2eBootstrapError || null,
        cssLoaded,
        hasNoise1: noise1.startsWith('url('),
        enabledAttr,
        hasAmbilightElem: Boolean(ambilightElem),
        canvasCount: canvases.length,
        canvases,
        hasSettingsButton: Boolean(settingsBtn),
        warningText: warningBanner?.textContent?.trim() || null,
        projectorType: al?.projector?.type || null,
        isHidden: al?.isHidden,
        settingsWebGL: al?.settings?.webGL,
        videoReadyState: document.querySelector('video.html5-main-video')
          ?.readyState,
        videoWidth: document.querySelector('video.html5-main-video')?.videoWidth,
        videoHeight: document.querySelector('video.html5-main-video')
          ?.videoHeight,
        chromeBackend: window.chrome?.storage?.local?._backendType || null,
      };
    });

    console.log('[e2e] Diagnostics:', JSON.stringify(diagnostics, null, 2));
    console.log('[e2e] Registered GM menus:', registeredMenus);

    assert.equal(
      diagnostics.bootstrapError,
      null,
      `Bootstrap failed: ${diagnostics.bootstrapError}`,
    );
    assert.equal(diagnostics.cssLoaded, '1', 'CSS --ytal-content-loaded was not applied');
    assert.equal(diagnostics.hasNoise1, true, 'Noise texture CSS var missing');
    assert.equal(diagnostics.hasAmbilightElem, true, '.ambientlight element not created');
    assert.equal(
      diagnostics.hasSettingsButton,
      true,
      '.ytp-ambientlight-settings-button not found',
    );
    assert.equal(diagnostics.chromeBackend, 'gm', 'Expected GM_* storage backend to be active');
    assert.ok(diagnostics.canvasCount > 0, 'Expected at least 1 ambientlight canvas');
    assert.equal(
      diagnostics.warningText,
      null,
      `Unexpected warning banner: ${diagnostics.warningText}`,
    );
    assert.ok(
      registeredMenus.some((m) => m.includes('匯入設定')),
      'Expected GM_registerMenuCommand import menu',
    );

    const shotMain = path.join(SCREENSHOT_DIR, 'youtube-ambilight-live.png');
    await page.screenshot({ path: shotMain, fullPage: false });
    console.log(`[e2e] Saved screenshot -> ${shotMain}`);

    // Hover player to show controls, then click the Ambient Light settings button
    await page.locator('#movie_player').hover();
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      const btn = document.querySelector('.ytp-ambientlight-settings-button');
      btn?.click();
    });
    await page.waitForTimeout(1000);

    const menuInfo = await page.evaluate(() => {
      const menu = document.querySelector('.ytpa-ambientlight-settings-menu');
      const items = menu ? menu.querySelectorAll('.ytp-menuitem').length : 0;
      const visible = menu ? getComputedStyle(menu).display !== 'none' : false;
      const hasDonate = Boolean(menu?.querySelector('.ytpa-donate-link'));
      const hasHeader = Boolean(menu?.querySelector('.ytpa-menuitem--header'));
      return { exists: Boolean(menu), visible, items, hasDonate, hasHeader };
    });
    console.log('[e2e] Settings menu:', menuInfo);
    assert.equal(menuInfo.exists, true, 'Settings menu element missing');
    assert.equal(menuInfo.visible, true, 'Settings menu did not become visible on click');
    assert.equal(menuInfo.hasDonate, false, 'Sponsor button should not exist in menu');
    assert.equal(menuInfo.hasHeader, false, 'Troubleshoot and sponsor/feedback header rows should not exist in menu');
    assert.ok(
      menuInfo.items >= 10,
      `Expected full upstream settings items, got ${menuInfo.items}`,
    );

    const shotMenu = path.join(
      SCREENSHOT_DIR,
      'youtube-ambilight-settings-panel.png',
    );
    await page.screenshot({ path: shotMenu, fullPage: false });
    console.log(`[e2e] Saved screenshot -> ${shotMenu}`);

    // Verify settings persistence across reload
    await page.evaluate(async () => {
      await new Promise((resolve) => {
        window.chrome.storage.local.set({ 'setting-blur2': 44 }, resolve);
      });
    });
    await page.waitForTimeout(300);
    assert.ok(
      gmStore.has('ytal_safari_local:setting-blur2'),
      'Setting was not persisted via GM_setValue',
    );

    // Reload and verify persisted value survives
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('.ytp-ambientlight-settings-button', {
      timeout: 30000,
    });
    const reloadedBlur = await page.evaluate(
      () =>
        new Promise((resolve) => {
          window.chrome.storage.local.get(['setting-blur2'], (res) =>
            resolve(res['setting-blur2']),
          );
        }),
    );
    assert.equal(reloadedBlur, 44, 'Persisted setting did not survive reload');

    console.log('[e2e] Ambient Light console logs:', ytalConsoleLogs);
    console.log('[e2e] Ambient Light console warnings:', ytalConsoleWarnings);
    console.log('[e2e] Ambient Light console errors:', ytalConsoleErrors);
    console.log('[e2e] Page errors:', pageErrors);

    assert.equal(
      ytalConsoleErrors.length,
      0,
      `Found Ambient Light console errors: ${ytalConsoleErrors.join('; ')}`,
    );

    console.log('[e2e] ✅ Live YouTube end-to-end verification PASSED!');
  } finally {
    await browser.close();
    try {
      fs.unlinkSync(wrappedInitPath);
    } catch {}
  }
}

run().catch((err) => {
  console.error('[e2e] ❌ Verification FAILED:', err);
  process.exit(1);
});
