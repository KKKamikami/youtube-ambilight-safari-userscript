export const uuidv4 = () => {
  return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
    (
      c ^
      (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))
    ).toString(16),
  );
};

const getOS = () => {
  try {
    const list = [
      { match: 'window', name: 'Windows' },
      { match: 'mac', name: 'Mac' },
      { match: 'cros', name: 'Chrome+OS' },
      { match: 'ubuntu', name: 'Ubuntu+(Linux)' },
      { match: 'android', name: 'Android' },
      { match: 'ios', name: 'iOS' },
      { match: 'x11', name: 'Linux' },
    ];
    const ua = globalThis.navigator.userAgent;
    const os = list.find((os) => ua.toLowerCase().indexOf(os.match) >= 0);
    return os ? os.name : '';
  } catch {
    return null;
  }
};

// Keep Safari last because Chromium-based UAs also contain "Safari"
const browsersUAList = [
  { ua: 'Firefox', name: 'Firefox' },
  { ua: 'OPR', name: 'Opera' },
  { ua: 'Edg', name: 'Edge' },
  { ua: 'Chrome', name: 'Chrome' },
  { ua: 'Safari', name: 'Safari' },
];

let browser;
export const getBrowser = () => {
  if (browser === undefined) {
    try {
      const ua = globalThis.navigator.userAgent;
      const _browser = browsersUAList.find(
        (entry) => ua.indexOf(entry.ua) >= 0,
      );
      browser = _browser ? _browser.name : '';
    } catch {
      browser = null;
    }
  }
  return browser;
};

let browserVersion;
const getBrowserVersion = () => {
  if (browserVersion === undefined) {
    try {
      const browserName = getBrowser();
      const ua = globalThis.navigator.userAgent;
      if (browserName === 'Safari') {
        const versionMatch = ua.match(/Version\/([0-9.]+)/);
        browserVersion = versionMatch ? versionMatch[1] : ua;
      } else {
        const browserUA = browsersUAList.find(
          (entry) => browserName === entry.name,
        )?.ua;
        const matches = browserUA ? ua.match(`${browserUA}/([0-9.]+)`) : null;
        browserVersion = matches && matches.length === 2 ? matches[1] : ua;
      }
    } catch {
      browserVersion = null;
    }
  }
  return browserVersion;
};

export const getVersion = () => {
  try {
    return (chrome.runtime.getManifest() || {}).version;
  } catch {
    return null;
  }
};

export const getFeedbackFormLink = () => {
  const version = getVersion() || '';
  const os = getOS() || '';
  const browserName = getBrowser() || '';
  const versionStr = getBrowserVersion() || '';
  return `https://docs.google.com/forms/d/e/1FAIpQLSe5lenJCbDFgJKwYuK_7U_s5wN3D78CEP5LYf2lghWwoE9IyA/viewform?usp=pp_url&entry.1590539866=${version}&entry.1676661118=${os}&entry.964326861=${browserName}&entry.908541589=${versionStr}`;
};

export const getPrivacyPolicyLink = () =>
  'https://github.com/WesselKroos/youtube-ambilight#privacy--security';
