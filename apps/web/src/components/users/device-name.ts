'use client';

import { useTranslations } from 'next-intl';
import { describeDevice } from '../../screens/format';

// In a module of its own, so a screen that names devices (Password and devices) loads none of the
// administrators' sessions sheet.

/** The device of a sign-in in words, such as "Chrome on Android". */
export function useDeviceName() {
  const common = useTranslations('common');
  return (userAgent: string | null) => {
    const { browser, system } = describeDevice(userAgent);
    return common('device', {
      browser: common(`browser.${browser}`),
      system: common(`system.${system}`),
    });
  };
}
