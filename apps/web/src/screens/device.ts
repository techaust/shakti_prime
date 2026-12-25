// Apart from `format.ts`, which every page that shows a date carries.

/** The part of a browser's description people recognise, such as `Chrome on Android`. */
export interface DeviceDescription {
  browser: 'chrome' | 'edge' | 'firefox' | 'safari' | 'samsung' | 'opera' | 'other';
  system: 'android' | 'iphone' | 'ipad' | 'windows' | 'mac' | 'linux' | 'other';
}

/**
 * Reads the browser and the operating system from a browser's self-description, so a sign-in is
 * shown as "Chrome on Android" and never as the raw text. Order matters: Edge, Opera and Samsung
 * Internet also call themselves Chrome, and Chrome also calls itself Safari.
 */
export function describeDevice(userAgent: string | null): DeviceDescription {
  const ua = userAgent ?? '';
  const browser: DeviceDescription['browser'] = ua.includes('Edg/')
    ? 'edge'
    : /OPR\/|Opera/.test(ua)
      ? 'opera'
      : ua.includes('SamsungBrowser/')
        ? 'samsung'
        : /Firefox\/|FxiOS\//.test(ua)
          ? 'firefox'
          : /Chrome\/|CriOS\//.test(ua)
            ? 'chrome'
            : ua.includes('Safari/')
              ? 'safari'
              : 'other';
  const system: DeviceDescription['system'] = ua.includes('Android')
    ? 'android'
    : ua.includes('iPhone')
      ? 'iphone'
      : ua.includes('iPad')
        ? 'ipad'
        : ua.includes('Windows')
          ? 'windows'
          : /Mac OS X|Macintosh/.test(ua)
            ? 'mac'
            : /Linux|X11/.test(ua)
              ? 'linux'
              : 'other';
  return { browser, system };
}
