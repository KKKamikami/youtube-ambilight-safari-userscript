export function renderUserscriptHeader(upstreamVersion) {
  const version = `${upstreamVersion}-safari.1`;
  return `// ==UserScript==
// @name         Ambient light for YouTube™ (Safari Port)
// @namespace    https://github.com/WesselKroos/youtube-ambilight
// @version      ${version}
// @description  Immerse yourself in YouTube™ videos with ambient light! Safari Userscript port of WesselKroos/youtube-ambilight (v${upstreamVersion}).
// @author       Wessel Kroos (Unofficial Safari Userscript Port)
// @copyright    2017 Wessel Kroos (MIT License)
// @license      MIT
// @homepageURL  https://github.com/WesselKroos/youtube-ambilight
// @match        https://www.youtube.com/*
// @match        https://youtube.com/*
// @exclude      https://www.youtube.com/live_chat?is_popout=1*
// @exclude      https://www.youtube.com/live_chat_replay?is_popout=1*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addStyle
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==
`;
}
