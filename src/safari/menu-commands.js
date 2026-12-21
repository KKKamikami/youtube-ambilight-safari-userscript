function getRegisterMenuCommand() {
  try {
    if (typeof GM_registerMenuCommand === 'function') return GM_registerMenuCommand;
  } catch {
    // Ignore
  }
  try {
    if (typeof globalThis.GM_registerMenuCommand === 'function') {
      return globalThis.GM_registerMenuCommand;
    }
  } catch {
    // Ignore
  }
  return null;
}

export function registerSettingsMenuCommands() {
  const registerCommand = getRegisterMenuCommand();
  if (!registerCommand) return;

  const getAllLocal = () =>
    new Promise((resolve) => {
      globalThis.chrome.storage.local.get(null, (data) => resolve(data || {}));
    });

  const setLocal = (items) =>
    new Promise((resolve) => {
      globalThis.chrome.storage.local.set(items, () => resolve());
    });

  const clearLocal = () =>
    new Promise((resolve) => {
      globalThis.chrome.storage.local.clear(() => resolve());
    });

  // Export settings in the exact format compatible with the original Chrome extension
  registerCommand('Ambient Light: 匯出設定 (JSON)', async () => {
    try {
      const storageData = await getAllLocal();
      const exportObject = {};
      for (const key of Object.keys(storageData).sort()) {
        if (!key.startsWith('setting-')) continue;
        const name = key.slice('setting-'.length);
        exportObject[name] = storageData[key];
      }

      if ('blur2' in exportObject) {
        exportObject.blur = exportObject.blur2;
        delete exportObject.blur2;
      }

      if (Object.keys(exportObject).length === 0) {
        globalThis.alert('目前所有設定皆為預設值，沒有可匯出的自訂設定。');
        return;
      }

      const json = JSON.stringify(exportObject, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'youtube-ambient-light-settings.json';
      document.documentElement.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (ex) {
      globalThis.alert(`匯出設定失敗：${ex?.message || ex}`);
    }
  });

  // Import settings from either Chrome's Ambient Light export or this Safari port
  registerCommand('Ambient Light: 匯入設定 (JSON)', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', async () => {
      try {
        const file = input.files?.[0];
        if (!file) return;
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('設定檔格式無效（需為 JSON 物件）');
        }

        const items = {};
        for (const [rawKey, value] of Object.entries(parsed)) {
          const key = rawKey === 'blur' ? 'blur2' : rawKey;
          const storageKey = key.startsWith('setting-') ? key : `setting-${key}`;
          items[storageKey] = value;
        }

        const count = Object.keys(items).length;
        if (count === 0) {
          throw new Error('檔案中找不到任何設定項目');
        }

        await setLocal(items);
        globalThis.alert(`已成功匯入 ${count} 項設定，即將重新整理頁面以套用。`);
        globalThis.location.reload();
      } catch (ex) {
        globalThis.alert(`匯入設定失敗：${ex?.message || ex}`);
      } finally {
        input.remove();
      }
    });
    document.documentElement.appendChild(input);
    input.click();
  });

  registerCommand('Ambient Light: 重設全部設定', async () => {
    if (!globalThis.confirm('確定要將 Ambient Light for YouTube 的所有設定重設為預設值嗎？')) {
      return;
    }
    await clearLocal();
    globalThis.location.reload();
  });
}
