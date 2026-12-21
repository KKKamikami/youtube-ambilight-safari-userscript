import { installChromeShim } from './chrome-shim.js';
import {
  injectMainWorldScript,
  injectStyle,
  installSafariCompat,
} from './safari-compat.js';
import { registerSettingsMenuCommands } from './menu-commands.js';
import {
  CONTENT_CSS,
  LIVE_CHAT_CSS,
  META,
  CONTENT_MAIN_CODE,
  runContentMain,
  runContentIsolated,
  runLiveChat,
} from 'virtual:ytal-bundles';

function isLiveChatPage() {
  const pathname = globalThis.location?.pathname || '';
  if (!pathname.startsWith('/live_chat')) return false;
  const search = globalThis.location?.search || '';
  return !search.includes('is_popout=1');
}

function waitForDocumentRoot(callback) {
  const doc = globalThis.document;
  if (!doc) return;
  if (doc.head || doc.documentElement) {
    callback();
    return;
  }
  const observer = new MutationObserver(() => {
    if (doc.head || doc.documentElement) {
      observer.disconnect();
      callback();
    }
  });
  observer.observe(doc, { childList: true });
}

(function bootstrapYoutubeAmbilightSafari() {
  if (globalThis.__YTAL_SAFARI_BOOTSTRAPPED__) return;
  globalThis.__YTAL_SAFARI_BOOTSTRAPPED__ = true;

  // 1. Install chrome.* API shims and Safari WebKit compatibility fixes
  installChromeShim({ version: META.version });
  installSafariCompat(globalThis, globalThis.document);

  // 2. Branch between Live Chat iframe and normal YouTube / Embed pages
  if (isLiveChatPage()) {
    injectStyle(LIVE_CHAT_CSS, 'ytal-safari-live-chat-css');
    waitForDocumentRoot(() => {
      runLiveChat();
    });
    return;
  }

  // 3. Inject compiled upstream content.css (includes --ytal-content-loaded: 1 & noise textures)
  injectStyle(CONTENT_CSS, 'ytal-safari-content-css');

  // 4. Register Tampermonkey / Userscripts convenience menu commands (only in top frame)
  try {
    if (globalThis.window === globalThis.top) {
      registerSettingsMenuCommands();
    }
  } catch {
    // Ignore cross-origin frame access checks
  }

  // 5. Boot Main World script first, then Isolated World engine so ytal-message handshake succeeds
  waitForDocumentRoot(() => {
    injectMainWorldScript(CONTENT_MAIN_CODE, runContentMain);
    runContentIsolated();
  });
})();
