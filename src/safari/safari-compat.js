export function installSafariCompat(targetWindow = globalThis, targetDocument = globalThis.document) {
  if (!targetWindow || !targetDocument) return { fullscreenPatched: false, offscreenPatched: false };

  let fullscreenPatched = false;
  let offscreenPatched = false;

  // 1. Normalize Safari prefixed fullscreen APIs when standard properties are absent
  try {
    if (
      !('fullscreenElement' in targetDocument) &&
      'webkitFullscreenElement' in targetDocument
    ) {
      Object.defineProperty(targetDocument, 'fullscreenElement', {
        configurable: true,
        get() {
          return targetDocument.webkitFullscreenElement ?? null;
        },
      });
      fullscreenPatched = true;
    }

    if (
      !('fullscreen' in targetDocument) &&
      'webkitIsFullScreen' in targetDocument
    ) {
      Object.defineProperty(targetDocument, 'fullscreen', {
        configurable: true,
        get() {
          return Boolean(
            targetDocument.fullscreenElement || targetDocument.webkitIsFullScreen,
          );
        },
      });
      fullscreenPatched = true;
    }

    if (!targetWindow.__ytalFullscreenBridgeInstalled) {
      targetWindow.__ytalFullscreenBridgeInstalled = true;
      let lastStandardEventAt = 0;

      targetDocument.addEventListener(
        'fullscreenchange',
        () => {
          lastStandardEventAt = Date.now();
        },
        true,
      );

      targetDocument.addEventListener(
        'webkitfullscreenchange',
        () => {
          // Only synthesize a standard fullscreenchange if the browser didn't already fire one
          setTimeout(() => {
            if (Date.now() - lastStandardEventAt > 50) {
              targetDocument.dispatchEvent(new Event('fullscreenchange'));
            }
          }, 0);
        },
        true,
      );
    }
  } catch (ex) {
    targetWindow.console?.warn?.('[YTAL Safari] Fullscreen compat setup warning:', ex);
  }

  // 2. Ensure OffscreenCanvas always has a safe fallback (needed by bar-detection.js)
  try {
    let offscreen2dWorks = false;
    if (typeof targetWindow.OffscreenCanvas === 'function') {
      try {
        const probe = new targetWindow.OffscreenCanvas(2, 2);
        const ctx = probe.getContext('2d');
        offscreen2dWorks = Boolean(ctx);
      } catch {
        offscreen2dWorks = false;
      }
    }

    if (!offscreen2dWorks) {
      targetWindow.OffscreenCanvas = class OffscreenCanvasFallback {
        constructor(width, height) {
          const canvas = targetDocument.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          return canvas;
        }
      };
      offscreenPatched = true;
    }
  } catch (ex) {
    targetWindow.console?.warn?.('[YTAL Safari] OffscreenCanvas compat setup warning:', ex);
  }

  return { fullscreenPatched, offscreenPatched };
}

function getGmAddStyle() {
  try {
    if (typeof GM_addStyle === 'function') return GM_addStyle;
  } catch {
    // Ignore
  }
  try {
    if (typeof globalThis.GM_addStyle === 'function') return globalThis.GM_addStyle;
  } catch {
    // Ignore
  }
  return null;
}

function getUnsafeWindow() {
  try {
    if (typeof unsafeWindow !== 'undefined') return unsafeWindow;
  } catch {
    // Ignore
  }
  return globalThis.unsafeWindow;
}

export function injectStyle(cssText, id = 'ytal-safari-style') {
  if (!cssText) return false;

  try {
    const gmAddStyle = getGmAddStyle();
    if (gmAddStyle) {
      const styleEl = gmAddStyle(cssText);
      if (styleEl && id) {
        try {
          styleEl.id = id;
        } catch {
          // Ignore read-only element wrapper
        }
      }
      return true;
    }
  } catch {
    // Fall through to manual <style> injection
  }

  const doc = globalThis.document;
  if (!doc) return false;

  const existing = id ? doc.getElementById(id) : null;
  if (existing) {
    existing.textContent = cssText;
    return true;
  }

  const style = doc.createElement('style');
  if (id) style.id = id;
  style.textContent = cssText;

  const attach = () => {
    const parent = doc.head || doc.documentElement;
    if (parent) {
      parent.appendChild(style);
      return true;
    }
    return false;
  };

  if (!attach()) {
    const observer = new MutationObserver(() => {
      if (attach()) {
        observer.disconnect();
      }
    });
    observer.observe(doc, { childList: true, subtree: true });
  }

  return true;
}

export function createTrustedScriptText(code) {
  try {
    const pageWin = getUnsafeWindow();
    const tt = pageWin?.trustedTypes || globalThis.trustedTypes;
    if (tt && typeof tt.createPolicy === 'function') {
      const policyName = 'youtube-ambilight-safari';
      if (!globalThis.__ytalTrustedPolicy) {
        globalThis.__ytalTrustedPolicy = tt.createPolicy(policyName, {
          createScript: (input) => input,
        });
      }
      return globalThis.__ytalTrustedPolicy.createScript(code);
    }
  } catch {
    // If policy creation fails (e.g. already exists or disallowed), return raw string
  }
  return code;
}

export function injectMainWorldScript(code, fallbackRunner) {
  const doc = globalThis.document;
  const pageWin = getUnsafeWindow();
  const isAlreadyMainWorld =
    typeof pageWin === 'undefined' ||
    pageWin === globalThis.window;

  if (isAlreadyMainWorld && typeof fallbackRunner === 'function') {
    fallbackRunner();
    return 'direct';
  }

  if (!doc) {
    if (typeof fallbackRunner === 'function') fallbackRunner();
    return 'fallback';
  }

  let executedInMainWorld = false;
  const markerEvent = 'ytal-safari-main-world-ready';
  const onReady = () => {
    executedInMainWorld = true;
  };
  doc.addEventListener(markerEvent, onReady, { once: true });

  const wrappedCode = `(() => {
  try {
    document.dispatchEvent(new CustomEvent('${markerEvent}'));
  } catch {}
  ${code}
})();`;

  const tryInject = () => {
    try {
      const script = doc.createElement('script');
      script.dataset.ytalMainWorld = '1';
      script.textContent = createTrustedScriptText(wrappedCode);
      const target = doc.head || doc.documentElement;
      if (!target) return false;
      target.appendChild(script);
      script.remove();
      return true;
    } catch {
      return false;
    }
  };

  const injected = tryInject();
  doc.removeEventListener(markerEvent, onReady);

  if (injected && executedInMainWorld) {
    return 'script-tag';
  }

  // Fallback: execute in current world if YouTube CSP blocked inline <script>
  if (typeof fallbackRunner === 'function') {
    fallbackRunner();
    return 'fallback';
  }

  return 'failed';
}
