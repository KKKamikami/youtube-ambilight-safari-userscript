const STORAGE_PREFIX = 'ytal_safari_';

function getGmFn(fnName) {
  // Tampermonkey / Userscripts often inject GM_* APIs as lexical closure variables
  // rather than properties on globalThis, so check direct identifiers first.
  try {
    if (fnName === 'GM_getValue' && typeof GM_getValue === 'function') return GM_getValue;
    if (fnName === 'GM_setValue' && typeof GM_setValue === 'function') return GM_setValue;
    if (fnName === 'GM_deleteValue' && typeof GM_deleteValue === 'function') return GM_deleteValue;
    if (fnName === 'GM_listValues' && typeof GM_listValues === 'function') return GM_listValues;
  } catch {
    // Ignore ReferenceError in strict environments
  }

  try {
    if (typeof globalThis[fnName] === 'function') return globalThis[fnName];
  } catch {
    // Ignore
  }

  const modernName = fnName.replace(/^GM_/, '');
  try {
    if (typeof GM === 'object' && GM !== null && typeof GM[modernName] === 'function') {
      return GM[modernName].bind(GM);
    }
  } catch {
    // Ignore
  }

  try {
    if (
      typeof globalThis.GM === 'object' &&
      globalThis.GM !== null &&
      typeof globalThis.GM[modernName] === 'function'
    ) {
      return globalThis.GM[modernName].bind(globalThis.GM);
    }
  } catch {
    // Ignore
  }

  return null;
}

function createMemoryBackend() {
  const map = new Map();
  return {
    type: 'memory',
    async getAll() {
      const result = {};
      for (const [k, v] of map.entries()) {
        result[k] = v;
      }
      return result;
    },
    async get(key) {
      return map.has(key) ? map.get(key) : undefined;
    },
    async set(key, value) {
      map.set(key, value);
    },
    async remove(key) {
      map.delete(key);
    },
  };
}

function createLocalStorageBackend(areaName) {
  const prefix = `${STORAGE_PREFIX}${areaName}:`;
  return {
    type: 'localStorage',
    async getAll() {
      const result = {};
      for (let i = 0; i < globalThis.localStorage.length; i++) {
        const fullKey = globalThis.localStorage.key(i);
        if (!fullKey || !fullKey.startsWith(prefix)) continue;
        const shortKey = fullKey.slice(prefix.length);
        try {
          result[shortKey] = JSON.parse(globalThis.localStorage.getItem(fullKey));
        } catch {
          // Ignore malformed entry
        }
      }
      return result;
    },
    async get(key) {
      const raw = globalThis.localStorage.getItem(prefix + key);
      if (raw === null) return undefined;
      try {
        return JSON.parse(raw);
      } catch {
        return undefined;
      }
    },
    async set(key, value) {
      globalThis.localStorage.setItem(prefix + key, JSON.stringify(value));
    },
    async remove(key) {
      globalThis.localStorage.removeItem(prefix + key);
    },
  };
}

function createGmBackend(areaName) {
  const gmGet = getGmFn('GM_getValue');
  const gmSet = getGmFn('GM_setValue');
  const gmDelete = getGmFn('GM_deleteValue');
  const gmList = getGmFn('GM_listValues');

  if (!gmGet || !gmSet) return null;

  const prefix = `${STORAGE_PREFIX}${areaName}:`;
  const indexKey = `${STORAGE_PREFIX}${areaName}__keys`;

  const readIndex = async () => {
    try {
      const raw = await gmGet(indexKey, '[]');
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeIndex = async (keys) => {
    try {
      await gmSet(indexKey, JSON.stringify(Array.from(new Set(keys))));
    } catch {
      // Ignore index write failure
    }
  };

  return {
    type: 'gm',
    async getAll() {
      let keys = [];
      if (gmList) {
        try {
          const allKeys = await gmList();
          if (Array.isArray(allKeys)) {
            keys = allKeys
              .filter((k) => typeof k === 'string' && k.startsWith(prefix))
              .map((k) => k.slice(prefix.length));
          }
        } catch {
          keys = await readIndex();
        }
      } else {
        keys = await readIndex();
      }

      const result = {};
      for (const key of keys) {
        const val = await this.get(key);
        if (val !== undefined) {
          result[key] = val;
        }
      }
      return result;
    },
    async get(key) {
      const raw = await gmGet(prefix + key, undefined);
      if (raw === undefined || raw === null) return undefined;
      if (typeof raw === 'string') {
        try {
          return JSON.parse(raw);
        } catch {
          return raw;
        }
      }
      return raw;
    },
    async set(key, value) {
      await gmSet(prefix + key, JSON.stringify(value));
      if (!gmList) {
        const keys = await readIndex();
        if (!keys.includes(key)) {
          keys.push(key);
          await writeIndex(keys);
        }
      }
    },
    async remove(key) {
      if (gmDelete) {
        await gmDelete(prefix + key);
      } else {
        await gmSet(prefix + key, undefined);
      }
      if (!gmList) {
        const keys = await readIndex();
        const next = keys.filter((k) => k !== key);
        if (next.length !== keys.length) {
          await writeIndex(next);
        }
      }
    },
  };
}

function selectBackend(areaName, customBackend) {
  if (customBackend) return customBackend;
  const gmBackend = createGmBackend(areaName);
  if (gmBackend) return gmBackend;
  try {
    if (globalThis.localStorage) {
      const testKey = `${STORAGE_PREFIX}__probe__`;
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return createLocalStorageBackend(areaName);
    }
  } catch {
    // Fallback to memory backend
  }
  return createMemoryBackend();
}

function createStorageArea(areaName, { backend: customBackend, onAreaChanged } = {}) {
  const backend = selectBackend(areaName, customBackend);
  const listeners = new Set();

  let broadcastChannel = null;
  try {
    if (typeof globalThis.BroadcastChannel === 'function') {
      broadcastChannel = new globalThis.BroadcastChannel(
        `${STORAGE_PREFIX}channel_${areaName}`,
      );
      if (typeof broadcastChannel.unref === 'function') {
        broadcastChannel.unref();
      }
      broadcastChannel.addEventListener('message', (event) => {
        if (!event?.data || typeof event.data !== 'object') return;
        for (const fn of Array.from(listeners)) {
          try {
            fn(event.data, areaName);
          } catch (ex) {
            globalThis.console?.warn?.('[YTAL Safari] storage listener error:', ex);
          }
        }
        onAreaChanged?.(event.data, areaName);
      });
    }
  } catch {
    broadcastChannel = null;
  }

  const emitChanges = (changes) => {
    if (!changes || Object.keys(changes).length === 0) return;
    for (const fn of Array.from(listeners)) {
      try {
        fn(changes, areaName);
      } catch (ex) {
        globalThis.console?.warn?.('[YTAL Safari] storage listener error:', ex);
      }
    }
    onAreaChanged?.(changes, areaName);
    try {
      broadcastChannel?.postMessage(changes);
    } catch {
      // Ignore broadcast errors
    }
  };

  return {
    _backendType: backend.type,
    get(keys, callback) {
      const promise = (async () => {
        if (keys === null || keys === undefined) {
          return await backend.getAll();
        }
        if (typeof keys === 'string') {
          const val = await backend.get(keys);
          return val === undefined ? {} : { [keys]: val };
        }
        if (Array.isArray(keys)) {
          const result = {};
          for (const key of keys) {
            const val = await backend.get(key);
            if (val !== undefined) {
              result[key] = val;
            }
          }
          return result;
        }
        if (typeof keys === 'object') {
          const result = {};
          for (const [key, defaultValue] of Object.entries(keys)) {
            const val = await backend.get(key);
            result[key] = val === undefined ? defaultValue : val;
          }
          return result;
        }
        return {};
      })();

      if (typeof callback === 'function') {
        promise.then(
          (res) => callback(res),
          (err) => {
            globalThis.chrome.runtime.lastError = err;
            try {
              callback({});
            } finally {
              globalThis.chrome.runtime.lastError = null;
            }
          },
        );
        return;
      }
      return promise;
    },

    set(items, callback) {
      const promise = (async () => {
        const changes = {};
        for (const [key, newValue] of Object.entries(items || {})) {
          const oldValue = await backend.get(key);
          if (newValue === undefined) {
            await backend.remove(key);
            if (oldValue !== undefined) {
              changes[key] = { oldValue };
            }
          } else {
            await backend.set(key, newValue);
            changes[key] = { oldValue, newValue };
          }
        }
        emitChanges(changes);
      })();

      if (typeof callback === 'function') {
        promise.then(
          () => callback(),
          (err) => {
            globalThis.chrome.runtime.lastError = err;
            try {
              callback();
            } finally {
              globalThis.chrome.runtime.lastError = null;
            }
          },
        );
        return;
      }
      return promise;
    },

    remove(keys, callback) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const promise = (async () => {
        const changes = {};
        for (const key of keyList) {
          const oldValue = await backend.get(key);
          await backend.remove(key);
          if (oldValue !== undefined) {
            changes[key] = { oldValue };
          }
        }
        emitChanges(changes);
      })();

      if (typeof callback === 'function') {
        promise.then(
          () => callback(),
          (err) => {
            globalThis.chrome.runtime.lastError = err;
            try {
              callback();
            } finally {
              globalThis.chrome.runtime.lastError = null;
            }
          },
        );
        return;
      }
      return promise;
    },

    clear(callback) {
      const promise = (async () => {
        const all = await backend.getAll();
        const changes = {};
        for (const [key, oldValue] of Object.entries(all)) {
          await backend.remove(key);
          changes[key] = { oldValue };
        }
        emitChanges(changes);
      })();

      if (typeof callback === 'function') {
        promise.then(() => callback());
        return;
      }
      return promise;
    },

    onChanged: {
      addListener(fn) {
        if (typeof fn === 'function') listeners.add(fn);
      },
      removeListener(fn) {
        listeners.delete(fn);
      },
      hasListener(fn) {
        return listeners.has(fn);
      },
    },
  };
}

export function createChromeShim({
  version = '0.0.0-safari',
  localBackend,
  syncBackend,
} = {}) {
  const globalStorageListeners = new Set();
  const runtimeMessageListeners = new Set();

  const notifyGlobalStorageChanged = (changes, areaName) => {
    for (const fn of Array.from(globalStorageListeners)) {
      try {
        fn(changes, areaName);
      } catch (ex) {
        globalThis.console?.warn?.('[YTAL Safari] global storage listener error:', ex);
      }
    }
  };

  const localArea = createStorageArea('local', {
    backend: localBackend,
    onAreaChanged: notifyGlobalStorageChanged,
  });

  const syncArea = createStorageArea('sync', {
    backend: syncBackend,
    onAreaChanged: notifyGlobalStorageChanged,
  });

  const runtime = {
    id: 'youtube-ambient-light-safari-userscript',
    lastError: null,
    getManifest() {
      return {
        manifest_version: 3,
        name: 'Ambient light for YouTube™ (Safari Userscript)',
        version,
      };
    },
    getURL(path = '') {
      return path;
    },
    openOptionsPage() {
      return Promise.resolve();
    },
    setUninstallURL() {
      return Promise.resolve();
    },
    sendMessage(message, callback) {
      const promise = (async () => {
        if (message && message.type === 'error') {
          // Sentry telemetry is intentionally disabled in the personal Safari Userscript port.
          globalThis.console?.debug?.(
            '[YTAL Safari] Suppressed Sentry error report (local-only mode):',
            message.payload?.message || message.payload,
          );
          return true;
        }

        let responseValue;
        for (const fn of Array.from(runtimeMessageListeners)) {
          try {
            let responded = false;
            const res = fn(message, { id: runtime.id }, (val) => {
              responded = true;
              responseValue = val;
            });
            if (!responded && res !== undefined && typeof res !== 'boolean') {
              responseValue = await res;
            }
          } catch (ex) {
            globalThis.console?.warn?.('[YTAL Safari] runtime message listener error:', ex);
          }
        }
        return responseValue;
      })();

      if (typeof callback === 'function') {
        promise.then((res) => callback(res));
        return;
      }
      return promise;
    },
    onMessage: {
      addListener(fn) {
        if (typeof fn === 'function') runtimeMessageListeners.add(fn);
      },
      removeListener(fn) {
        runtimeMessageListeners.delete(fn);
      },
      hasListener(fn) {
        return runtimeMessageListeners.has(fn);
      },
    },
    onInstalled: {
      addListener() {},
      removeListener() {},
      hasListener() {
        return false;
      },
    },
  };

  return {
    runtime,
    storage: {
      local: localArea,
      sync: syncArea,
      onChanged: {
        addListener(fn) {
          if (typeof fn === 'function') globalStorageListeners.add(fn);
        },
        removeListener(fn) {
          globalStorageListeners.delete(fn);
        },
        hasListener(fn) {
          return globalStorageListeners.has(fn);
        },
      },
    },
  };
}

export function installChromeShim(options = {}) {
  const shim = createChromeShim(options);

  if (!globalThis.chrome || !globalThis.chrome.storage || !globalThis.chrome.runtime?.id) {
    globalThis.chrome = shim;
  }

  return globalThis.chrome;
}
