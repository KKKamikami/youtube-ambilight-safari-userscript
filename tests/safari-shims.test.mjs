import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChromeShim } from '../src/safari/chrome-shim.js';
import { installSafariCompat } from '../src/safari/safari-compat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_FILE = path.join(ROOT_DIR, 'dist/youtube-ambilight-safari.user.js');

function createInMemoryStorageBackend() {
  const store = new Map();
  return {
    type: 'test-memory',
    async getAll() {
      return Object.fromEntries(store.entries());
    },
    async get(key) {
      return store.has(key) ? store.get(key) : undefined;
    },
    async set(key, value) {
      store.set(key, value);
    },
    async remove(key) {
      store.delete(key);
    },
  };
}

test('chrome.storage.local supports set, get (string/array/object/null), remove, and clear', async () => {
  const shim = createChromeShim({
    version: '2.38.18-safari.1',
    localBackend: createInMemoryStorageBackend(),
    syncBackend: createInMemoryStorageBackend(),
  });

  await shim.storage.local.set({
    'setting-blur2': 30,
    'setting-spread': 17,
    'setting-enabled': true,
  });

  // Callback style get with array (used by upstream storage.js)
  const arrResult = await new Promise((resolve) => {
    shim.storage.local.get(['setting-blur2', 'missing-key'], resolve);
  });
  assert.deepEqual(arrResult, { 'setting-blur2': 30 });

  // Promise style get with string
  const strResult = await shim.storage.local.get('setting-spread');
  assert.deepEqual(strResult, { 'setting-spread': 17 });

  // Object with defaults
  const objResult = await shim.storage.local.get({
    'setting-enabled': false,
    'setting-new': 42,
  });
  assert.deepEqual(objResult, { 'setting-enabled': true, 'setting-new': 42 });

  // Null fetches all keys (used by settings export)
  const allResult = await shim.storage.local.get(null);
  assert.deepEqual(allResult, {
    'setting-blur2': 30,
    'setting-spread': 17,
    'setting-enabled': true,
  });

  // Remove single key
  await shim.storage.local.remove(['setting-spread']);
  const afterRemove = await shim.storage.local.get(['setting-spread']);
  assert.deepEqual(afterRemove, {});

  // Clear all
  await shim.storage.local.clear();
  const afterClear = await shim.storage.local.get(null);
  assert.deepEqual(afterClear, {});
});

test('chrome.storage.local fires area and global onChanged listeners', async () => {
  const shim = createChromeShim({
    localBackend: createInMemoryStorageBackend(),
    syncBackend: createInMemoryStorageBackend(),
  });

  const areaEvents = [];
  const globalEvents = [];

  const areaListener = (changes, areaName) => areaEvents.push({ changes, areaName });
  const globalListener = (changes, areaName) => globalEvents.push({ changes, areaName });

  shim.storage.local.onChanged.addListener(areaListener);
  shim.storage.onChanged.addListener(globalListener);

  await shim.storage.local.set({ 'setting-blur2': 25 });
  await shim.storage.local.set({ 'setting-blur2': 40 });

  assert.equal(areaEvents.length, 2);
  assert.deepEqual(areaEvents[0], {
    changes: { 'setting-blur2': { oldValue: undefined, newValue: 25 } },
    areaName: 'local',
  });
  assert.deepEqual(areaEvents[1], {
    changes: { 'setting-blur2': { oldValue: 25, newValue: 40 } },
    areaName: 'local',
  });
  assert.equal(globalEvents.length, 2);

  shim.storage.local.onChanged.removeListener(areaListener);
  await shim.storage.local.remove('setting-blur2');
  assert.equal(areaEvents.length, 2);
  assert.equal(globalEvents.length, 3);
});

test('chrome.runtime provides id, manifest version, and suppresses Sentry telemetry locally', async () => {
  const shim = createChromeShim({
    version: '2.38.18-safari.1',
    localBackend: createInMemoryStorageBackend(),
    syncBackend: createInMemoryStorageBackend(),
  });

  assert.ok(shim.runtime.id);
  assert.equal(shim.runtime.getManifest().version, '2.38.18-safari.1');

  const errorResult = await shim.runtime.sendMessage({
    type: 'error',
    payload: { message: 'synthetic test error' },
  });
  assert.equal(errorResult, true);
});

test('installSafariCompat patches prefixed fullscreen APIs and missing OffscreenCanvas', async () => {
  const listeners = new Map();
  const dispatched = [];

  const mockDoc = {
    webkitFullscreenElement: { id: 'movie_player' },
    webkitIsFullScreen: true,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      dispatched.push(evt.type);
      for (const fn of listeners.get(evt.type) || []) fn(evt);
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), width: 0, height: 0 };
    },
  };

  const mockWin = { console };
  const result = installSafariCompat(mockWin, mockDoc);

  assert.equal(result.fullscreenPatched, true);
  assert.equal(result.offscreenPatched, true);
  assert.equal(mockDoc.fullscreenElement.id, 'movie_player');
  assert.equal(mockDoc.fullscreen, true);

  const fallbackCanvas = new mockWin.OffscreenCanvas(64, 36);
  assert.equal(fallbackCanvas.tagName, 'CANVAS');
  assert.equal(fallbackCanvas.width, 64);
  assert.equal(fallbackCanvas.height, 36);

  // Trigger webkitfullscreenchange and ensure standard fullscreenchange is bridged
  mockDoc.dispatchEvent(new Event('webkitfullscreenchange'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(dispatched.includes('fullscreenchange'));
});

test('built Safari userscript bundle is complete and clean', () => {
  assert.ok(
    fs.existsSync(DIST_FILE),
    `Expected built userscript at ${DIST_FILE}`,
  );

  const content = fs.readFileSync(DIST_FILE, 'utf8');
  assert.ok(content.length > 100_000, 'Built userscript appears unexpectedly small');

  // Userscript header checks
  assert.ok(content.startsWith('// ==UserScript==\n'), 'Missing ==UserScript== header');
  assert.ok(content.includes('// ==/UserScript=='), 'Missing ==/UserScript== footer');
  assert.ok(content.includes('@match        https://www.youtube.com/*'));
  assert.ok(content.includes('@grant        GM_getValue'));
  assert.ok(content.includes('@grant        GM_setValue'));
  assert.ok(content.includes('@grant        GM_addStyle'));

  // Embedded CSS & noise texture checks
  assert.ok(content.includes('--ytal-content-loaded: 1'), 'Missing --ytal-content-loaded CSS marker');
  assert.ok(content.includes('--ytal-noise-1: url('), 'Missing inlined noise-1 data URI');
  assert.ok(content.includes('--ytal-noise-2: url('), 'Missing inlined noise-2 data URI');
  assert.ok(content.includes('--ytal-noise-3: url('), 'Missing inlined noise-3 data URI');
  assert.ok(content.includes('yt-live-chat-app'), 'Missing live-chat CSS/script support');

  // Build-time constant replacement & telemetry stripping checks
  assert.ok(
    !content.includes('globalThis.BARDETECTION_EDGE_RANGE'),
    'Unreplaced BARDETECTION_EDGE_RANGE found',
  );
  assert.ok(
    !content.includes('globalThis.SENTRY_DSN'),
    'Unreplaced SENTRY_DSN found',
  );
  assert.ok(
    !content.includes('ingest.sentry.io'),
    'Unexpected Sentry endpoint found in bundle',
  );
  assert.ok(
    !content.includes('chrome-extension://'),
    'Unexpected chrome-extension:// URL found in bundle',
  );
  assert.ok(
    !content.includes('Buy Me a Coffee'),
    'Sponsor button text should be stripped from bundle',
  );
  assert.ok(
    !content.includes('ko-fi.com'),
    'Sponsor link should be stripped from bundle',
  );
  assert.ok(
    !content.includes('Give feedback or a rating'),
    'Feedback header text should be stripped from bundle',
  );
  assert.ok(
    !content.includes('Troubleshoot performance problems'),
    'Troubleshoot header text should be stripped from bundle',
  );
});

test('chrome-shim uses GM_* backend when available and utils-safari detects Safari UA', async () => {
  const gmStore = new Map();
  const prevGet = globalThis.GM_getValue;
  const prevSet = globalThis.GM_setValue;
  const prevDel = globalThis.GM_deleteValue;
  const prevList = globalThis.GM_listValues;

  globalThis.GM_getValue = (key, def) => (gmStore.has(key) ? gmStore.get(key) : def);
  globalThis.GM_setValue = (key, val) => gmStore.set(key, val);
  globalThis.GM_deleteValue = (key) => gmStore.delete(key);
  globalThis.GM_listValues = () => Array.from(gmStore.keys());

  try {
    const shim = createChromeShim({ version: '2.38.18-safari.1' });
    assert.equal(shim.storage.local._backendType, 'gm');

    await shim.storage.local.set({ 'setting-blur2': 55 });
    const loaded = await shim.storage.local.get(['setting-blur2']);
    assert.deepEqual(loaded, { 'setting-blur2': 55 });

    const all = await shim.storage.local.get(null);
    assert.deepEqual(all, { 'setting-blur2': 55 });

    await shim.storage.local.remove('setting-blur2');
    assert.deepEqual(await shim.storage.local.get(null), {});
  } finally {
    globalThis.GM_getValue = prevGet;
    globalThis.GM_setValue = prevSet;
    globalThis.GM_deleteValue = prevDel;
    globalThis.GM_listValues = prevList;
  }

  // Test Safari UA detection in isolated dynamic import
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Safari/605.1.15',
    },
  });
  try {
    const utilsSafari = await import(`../src/safari/utils-safari.js?t=${Date.now()}`);
    assert.equal(utilsSafari.getBrowser(), 'Safari');
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    }
  }
});
