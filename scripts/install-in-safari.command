#!/bin/zsh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
USERSCRIPT_PATH="$PROJECT_DIR/dist/youtube-ambilight-safari.user.js"

if [[ ! -f "$USERSCRIPT_PATH" ]]; then
  echo "找不到 $USERSCRIPT_PATH，正在重新打包..."
  /opt/homebrew/bin/node "$PROJECT_DIR/scripts/build-userscript.mjs"
fi

# 同時複製到剪貼簿，作為手動貼入 Tampermonkey 的備案
pbcopy < "$USERSCRIPT_PATH"
echo "✅ 已將腳本內容複製到剪貼簿（備用）。"
echo "🚀 正在啟動本機暫時伺服器並使用 Safari 開啟一鍵安裝頁面..."

/opt/homebrew/bin/node -e '
const http = require("http");
const fs = require("fs");
const { execFile } = require("child_process");

const filePath = process.argv[1];
const content = fs.readFileSync(filePath, "utf8");

const server = http.createServer((req, res) => {
  if (req.url && req.url.endsWith(".user.js")) {
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(content);
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html>
  <meta charset="utf-8">
  <title>安裝 Ambient Light for YouTube (Safari)</title>
  <body style="font-family:-apple-system,sans-serif;max-width:640px;margin:48px auto;line-height:1.7;padding:0 20px;">
    <h2>Ambient Light for YouTube™ — Safari 安裝小幫手</h2>
    <p>若 Safari 內的 <b>Tampermonkey Classic</b> 已啟用，點擊下方連結即可自動跳出安裝畫面：</p>
    <p><a href="/youtube-ambilight-safari.user.js" style="display:inline-block;padding:12px 20px;background:#007aff;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;">一鍵安裝 youtube-ambilight-safari.user.js</a></p>
    <hr style="margin:24px 0;border:none;border-top:1px solid #ddd;">
    <p style="color:#555;font-size:14px;">如果點連結後 Safari 直接顯示程式碼文字而未自動跳轉 Tampermonkey：<br>
    腳本內容已自動複製到你的剪貼簿！直接點 Safari 工具列的 Tampermonkey 圖示 → 管理面板 → 新增腳本（+）→ 貼上（Cmd+V）→ 儲存（Cmd+S）即可。</p>
  </body>`);
});

server.listen(0, "127.0.0.1", () => {
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/youtube-ambilight-safari.user.js`;
  console.log(`🌐 安裝網址：${url}`);
  console.log("📌 若 Tampermonkey 彈出安裝視窗，點擊「安裝」即可完成！");
  console.log("⏳ 伺服器將於 180 秒後自動關閉，或按 Ctrl+C 結束。");
  execFile("open", ["-a", "Safari", url]);
});

setTimeout(() => {
  server.close();
  process.exit(0);
}, 180000);
' "$USERSCRIPT_PATH"
