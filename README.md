# Ambient Light for YouTube™ — Safari Userscript

[English](#english) | [繁體中文](#繁體中文)

---

## English

Unofficial **Safari Userscript** port of [WesselKroos/youtube-ambilight](https://github.com/WesselKroos/youtube-ambilight) (v2.38.18).  
Run the full Ambient Light extension on macOS Safari **for free** and **persistently** (no paid Apple Developer account, no re-enabling "Allow Unsigned Extensions" on every restart).

### Quick Install

1. Install a signed Safari userscript manager from the Mac App Store (**Tampermonkey** or **[Userscripts](https://apps.apple.com/app/userscripts/id1463298887)**), then enable and allow it in `Safari > Settings > Extensions`.
2. Open the one-click install link in Safari:  
   👉 **[Install `youtube-ambilight-safari.user.js` (Latest Release)](https://github.com/KKKamikami/youtube-ambilight-safari-userscript/releases/latest/download/youtube-ambilight-safari.user.js)**
   - *Note*: If Safari displays the raw script code directly, this is normal — simply close the tab, then refresh YouTube to confirm the script is active.
   - *(Local clone on macOS)*: You can also double-click `scripts/install-in-safari.command`.
3. Open any YouTube video — dynamic ambient light and the **AL** settings button in the player bar will appear automatically.

### Recommended Settings

- **Blur**: `20%`
- **Spread**: `300%`
- Leave all other settings at their defaults.

### Features

- Full upstream **Ambient Light for YouTube™** engine & settings (WebGL / 2D renderer, black bar removal, blur, spread, filters, theater & fullscreen, live chat).
- **Import / Export Chrome settings (JSON)** and **Reset all settings** via the userscript manager menu.
- **Zero telemetry**: upstream Sentry error reporting is disabled locally.

### Build from Source

```bash
npm install
npm run sync-upstream
npm run build
npm test
```

### License & Disclaimer

- **License & Attribution**: Licensed under the **MIT License** — see [`LICENSE`](./LICENSE). All credit for the core ambient light engine and UI goes to **Wessel Kroos** ([WesselKroos/youtube-ambilight](https://github.com/WesselKroos/youtube-ambilight)).
- **Unofficial & Non-Affiliation**: This is an independent, unofficial open-source port. It is **not** affiliated with, endorsed by, or sponsored by Google LLC, Apple Inc., or the original author.
- **Trademarks**: YouTube™ is a trademark of Google LLC. Safari and macOS are trademarks of Apple Inc.
- **Scope**: This userscript performs purely client-side visual styling (ambient lighting) inside your browser. It does **not** bypass DRM, download copyrighted media, block ads, or circumvent any paywall or access control.
- **Source-Only & As-Is**: This repository distributes source code and userscript text only (no third-party trademarked icons or prebuilt binaries) and is provided **"AS IS"** without warranty of any kind under the MIT License.

---

## 繁體中文

本專案為 [WesselKroos/youtube-ambilight](https://github.com/WesselKroos/youtube-ambilight)（v2.38.18）的非官方 **Safari Userscript** 移植版。  
透過已正式簽署上架的腳本管理器執行，在 macOS Safari 中**免費且永久自動啟用**（無須付費 Apple 開發者帳號，也不必每次重開 Safari 就重新勾選「允許未簽署的延伸功能」）。

### 快速安裝

1. 從 Mac App Store 安裝 **Tampermonkey**（或免費開源的 **[Userscripts](https://apps.apple.com/app/userscripts/id1463298887)**），並在 `Safari > 設定 > 延伸功能` 中啟用並允許該延伸功能即可。
2. 在 Safari 開啟下方一鍵安裝連結：  
   👉 **[安裝 `youtube-ambilight-safari.user.js`（最新版下載）](https://github.com/KKKamikami/youtube-ambilight-safari-userscript/releases/latest/download/youtube-ambilight-safari.user.js)**
   - **說明**：若 Safari 點開後直接顯示腳本程式碼文字，這是正常現象；直接關閉該分頁，並重新整理 YouTube 確認是否已啟用即可。
   - *（若從本機下載專案）*：亦可直接雙擊 `scripts/install-in-safari.command`。
3. 開啟任意 YouTube 影片即會自動亮起流光，播放器右下角也會出現 **AL** 設定按鈕；按 `Cmd + Q` 完全重開 Safari 也會永久保持啟用。

### 建議數值

- **Blur**：`20%`
- **Spread**：`300%`
- 其餘數值維持預設即可，無須更動。

### 特色

- 完整保留原版動態流光引擎與進階設定（WebGL / 2D 渲染器、黑邊偵測、模糊/擴散/濾鏡、劇院/全螢幕與直播聊天室支援）。
- 透過腳本管理器選單支援與原版 Chrome 互通的 **JSON 設定匯入/匯出**與**重設全部設定**。
- **零外部遙測**：已於本機停用原版 Sentry 錯誤回報。

### 自行建置

```bash
npm install
npm run sync-upstream
npm run build
npm test
```

### 授權與免責聲明

- **開源授權與致謝**：本專案採用 **MIT License** 授權，詳見 [`LICENSE`](./LICENSE)。核心流光引擎與設定介面之著作權與功勞歸屬原作者 **Wessel Kroos**（[WesselKroos/youtube-ambilight](https://github.com/WesselKroos/youtube-ambilight)）。
- **非官方聲明**：本專案為獨立的非官方開源移植版，與 Google LLC、Apple Inc. 或原專案作者**無任何從屬、背書或贊助關係**。
- **商標聲明**：YouTube™ 為 Google LLC 之商標；Safari 與 macOS 為 Apple Inc. 之商標。
- **功能範圍**：本腳本僅於使用者本機瀏覽器內提供純前端視覺流光效果，**不具備**下載受著作權保護之影音、繞過 DRM、攔截廣告或規避付費／存取權限等功能。
- **僅含原始碼與免責**：本公開倉庫僅包含原始碼與腳本文字（不含任何第三方商標圖示或預編譯執行檔），並依 MIT License 以「現狀（AS IS）」提供，不附帶任何明示或默示保證。
