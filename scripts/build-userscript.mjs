import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';
import resolve from '@rollup/plugin-node-resolve';
import * as sass from 'sass';
import { renderUserscriptHeader } from '../src/safari/userscript-header.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const UPSTREAM_DIR = path.join(ROOT_DIR, 'upstream');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const OUTPUT_FILE = path.join(DIST_DIR, 'youtube-ambilight-safari.user.js');

const NOISE_START = '/* ytal-noise:start */';
const NOISE_END = '/* ytal-noise:end */';

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

function compileStyles() {
  const contentScss = path.join(UPSTREAM_DIR, 'src/styles/content.scss');
  const liveChatScss = path.join(UPSTREAM_DIR, 'src/styles/live-chat.scss');

  const contentCompiled = sass.compile(contentScss, {
    style: 'expanded',
    sourceMap: false,
  });
  const liveChatCompiled = sass.compile(liveChatScss, {
    style: 'expanded',
    sourceMap: false,
  });

  const noiseDeclarations = [1, 2, 3]
    .map((i) => {
      const pngPath = path.join(UPSTREAM_DIR, `src/images-inline/noise-${i}.png`);
      const base64 = fs.readFileSync(pngPath).toString('base64');
      return `--ytal-noise-${i}: url('data:image/png;base64,${base64}');`;
    })
    .join('\n  ');

  const marker = new RegExp(
    `${escapeRegExp(NOISE_START)}[\\s\\S]*?${escapeRegExp(NOISE_END)}`,
  );

  if (!marker.test(contentCompiled.css)) {
    throw new Error('Failed to find ytal-noise markers in compiled content.css');
  }

  const contentCss = contentCompiled.css.replace(
    marker,
    () => `${NOISE_START}\n  ${noiseDeclarations}\n  ${NOISE_END}`,
  );

  return {
    contentCss,
    liveChatCss: liveChatCompiled.css,
  };
}

function createUpstreamPlugins({ patchIsolatedGlobals = false } = {}) {
  const utilsOriginal = path.join(UPSTREAM_DIR, 'src/scripts/libs/utils.js');
  const utilsSafari = path.join(ROOT_DIR, 'src/safari/utils-safari.js');
  const sentryOriginal = path.join(
    UPSTREAM_DIR,
    'src/scripts/libs/errors/sentry-reporter.js',
  );
  const sentryStub = path.join(ROOT_DIR, 'src/safari/sentry-stub.js');

  return [
    {
      name: 'safari-upstream-aliases',
      resolveId(source, importer) {
        if (!importer) return null;
        if (source === '@sentry/browser') {
          return sentryStub;
        }
        if (source.startsWith('.')) {
          const baseDir = path.dirname(importer);
          const candidate = path.resolve(
            baseDir,
            source.endsWith('.js') ? source : `${source}.js`,
          );
          if (candidate === utilsOriginal) return utilsSafari;
          if (candidate === sentryOriginal) return sentryStub;
        }
        return null;
      },
    },
    resolve(),
    {
      name: 'upstream-constant-replacements',
      transform(code, id) {
        let next = code;
        next = next.replaceAll('globalThis.BARDETECTION_EDGE_RANGE', '32');
        next = next.replaceAll('globalThis.SENTRY_DSN', "''");

        // Ensure bare `ambientlight.` references in content-isolated.js work cleanly
        // inside Userscript sandboxes where `window` may be a Proxy separate from `globalThis`.
        if (
          patchIsolatedGlobals &&
          id.endsWith(path.join('src', 'scripts', 'content-isolated.js'))
        ) {
          next = next
            .replace(
              'const videoElem = ambientlight.videoElem;',
              'const videoElem = window.ambientlight.videoElem;',
            )
            .replace(
              'const ytdAppElem = ambientlight.ytdAppElem ?? document.body;',
              'const ytdAppElem = window.ambientlight.ytdAppElem ?? document.body;',
            )
            .replace(
              'ambientlight.initVideoElem(newVideoElem);',
              'window.ambientlight.initVideoElem(newVideoElem);',
            )
            .replace('ambientlight.start();', 'window.ambientlight.start();');
        }

        // Remove both top promo/header rows:
        // - header1: "Troubleshoot performance problems" + Chrome-specific import/reset toolbar
        // - header2: "Give feedback or a rating" + "Buy Me a Coffee" sponsor button
        // (Import/Export/Reset remain available via Tampermonkey / Userscripts menu commands.)
        if (id.endsWith(path.join('src', 'scripts', 'libs', 'settings.js'))) {
          const headersPattern =
            /\s*const header1 = document\.createElement\('div'\);[\s\S]*?donateLink\.appendChild\(donateLinkImage\);/;
          if (!headersPattern.test(next)) {
            throw new Error(
              'Failed to locate header1/header2 blocks in upstream settings.js',
            );
          }
          const resetListenerTarget =
            "    on(resetSettingsBtnElem, 'click', async () => {";
          if (!next.includes(resetListenerTarget)) {
            throw new Error(
              'Failed to locate resetSettingsBtnElem click listener in upstream settings.js',
            );
          }
          next = next
            .replace("import { createDonateSvg } from './images/donate.svg';\n", '')
            .replace(headersPattern, '')
            .replace(
              resetListenerTarget,
              "    if (resetSettingsBtnElem) on(resetSettingsBtnElem, 'click', async () => {",
            );
        }

        return next === code ? null : { code: next, map: null };
      },
    },
  ];
}

async function bundleUpstreamScript(scriptName, { patchIsolatedGlobals = false } = {}) {
  const input = path.join(UPSTREAM_DIR, 'src/scripts', `${scriptName}.js`);
  const intro = fs
    .readFileSync(
      path.join(UPSTREAM_DIR, 'src/scripts/intros/console.js'),
      'utf8',
    )
    .replaceAll(/.*\/\/ eslint-disable.*/g, '');

  const bundle = await rollup({
    input,
    context: 'window',
    plugins: createUpstreamPlugins({ patchIsolatedGlobals }),
    onwarn(warning, warn) {
      if (warning.code === 'CIRCULAR_DEPENDENCY') return;
      warn(warning);
    },
  });

  try {
    const { output } = await bundle.generate({
      format: 'iife',
      name: scriptName === 'live-chat' ? '__ytalLiveChat' : undefined,
      intro,
      sourcemap: false,
    });
    return output[0].code;
  } finally {
    await bundle.close();
  }
}

async function build() {
  if (!fs.existsSync(UPSTREAM_DIR)) {
    throw new Error(
      `Upstream directory not found at ${UPSTREAM_DIR}. Clone WesselKroos/youtube-ambilight first.`,
    );
  }

  const upstreamPkg = JSON.parse(
    fs.readFileSync(path.join(UPSTREAM_DIR, 'package.json'), 'utf8'),
  );
  const upstreamVersion = upstreamPkg.version;
  const fullVersion = `${upstreamVersion}-safari.1`;

  console.log(`[build] Compiling upstream styles (v${upstreamVersion})...`);
  const { contentCss, liveChatCss } = compileStyles();

  console.log('[build] Bundling upstream content-main, content-isolated, live-chat...');
  const [contentMainCode, contentIsolatedCode, liveChatCode] = await Promise.all([
    bundleUpstreamScript('content-main'),
    bundleUpstreamScript('content-isolated', { patchIsolatedGlobals: true }),
    bundleUpstreamScript('live-chat'),
  ]);

  const virtualBundlesModule = `
export const META = ${JSON.stringify({ version: fullVersion, upstreamVersion })};
export const CONTENT_CSS = ${JSON.stringify(contentCss)};
export const LIVE_CHAT_CSS = ${JSON.stringify(liveChatCss)};
export const CONTENT_MAIN_CODE = ${JSON.stringify(contentMainCode)};
export function runContentMain() {
${contentMainCode}
}
export function runContentIsolated() {
${contentIsolatedCode}
}
export function runLiveChat() {
${liveChatCode}
}
`;

  console.log('[build] Bundling final Safari Userscript...');
  const finalBundle = await rollup({
    input: path.join(ROOT_DIR, 'src/safari/entry.js'),
    context: 'globalThis',
    plugins: [
      {
        name: 'virtual-ytal-bundles',
        resolveId(id) {
          if (id === 'virtual:ytal-bundles') return '\0virtual:ytal-bundles';
          return null;
        },
        load(id) {
          if (id === '\0virtual:ytal-bundles') return virtualBundlesModule;
          return null;
        },
      },
      resolve(),
    ],
    onwarn(warning, warn) {
      if (warning.code === 'CIRCULAR_DEPENDENCY') return;
      warn(warning);
    },
  });

  try {
    const { output } = await finalBundle.generate({
      format: 'iife',
      banner: renderUserscriptHeader(upstreamVersion),
      sourcemap: false,
    });

    fs.mkdirSync(DIST_DIR, { recursive: true });
    fs.writeFileSync(OUTPUT_FILE, output[0].code, 'utf8');

    const sizeKB = (Buffer.byteLength(output[0].code, 'utf8') / 1024).toFixed(1);
    console.log(`[build] Done -> ${OUTPUT_FILE} (${sizeKB} KB)`);
  } finally {
    await finalBundle.close();
  }
}

build().catch((err) => {
  console.error('[build] Failed:', err);
  process.exit(1);
});
