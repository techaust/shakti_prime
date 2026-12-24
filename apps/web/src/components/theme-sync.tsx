'use client';

import type { Theme } from '@shakti/contracts';
import { useTheme } from 'next-themes';
import { useEffect, useRef } from 'react';
import { contrastCookie, HIGH_CONTRAST, themeCookie } from '../theme';

// What every signed-in page needs of the theme: following what the profile keeps. The switches,
// with their saves and messages, are in `theme.tsx`, which only the profile screen and the profile
// menu load.

/** Keeps the theme in the cookie the first paint reads; without one, the device's own setting. */
export function rememberOnThisDevice(theme: Theme | undefined): void {
  document.cookie = themeCookie(theme, window.location.protocol === 'https:');
}

/**
 * Follows the theme saved on the profile, so a choice made on one device reaches the others.
 * Runs when the page loads and whenever the saved value changes; a choice made on this page
 * wins until the server confirms it.
 */
export function ThemeSync({ saved }: { saved: Theme }) {
  const { setTheme } = useTheme();
  // next-themes hands out a new setTheme whenever the theme changes, so the effect re-runs on
  // every switch; apply each saved value once, or it would undo the choice just made.
  const applied = useRef<Theme | undefined>(undefined);
  useEffect(() => {
    if (applied.current === saved) return;
    applied.current = saved;
    setTheme(saved);
    rememberOnThisDevice(saved);
  }, [saved, setTheme]);
  return null;
}

/**
 * Applies the person's choice of contrast on this page, higher or not, and mirrors it in the cookie
 * the first paint reads; `undefined`, no choice, follows the device again. A browser that blocks
 * cookies keeps it for this page only.
 */
export function applyContrast(high: boolean | undefined): void {
  const root = document.documentElement;
  const choice = high === undefined ? undefined : high ? HIGH_CONTRAST : 'standard';
  if (choice === undefined) delete root.dataset.contrast;
  else root.dataset.contrast = choice;
  try {
    document.cookie = contrastCookie(choice, window.location.protocol === 'https:');
  } catch {
    // the choice lasts until the page is reloaded
  }
}

/**
 * What the person has chosen as this page knows it, a choice since the page loaded included; null
 * when they never chose, and the page follows the device.
 */
export function chosenOnThisPage(): boolean | null {
  const { contrast } = document.documentElement.dataset;
  return contrast === undefined ? null : contrast === HIGH_CONTRAST;
}

/**
 * Follows the contrast saved on the profile, as `ThemeSync` follows the theme: the (bos) layout
 * renders it when this device's cookie differs from the profile, so a choice made on another
 * device reaches this one and the first paint is right from the next page on.
 */
export function ContrastSync({ saved }: { saved: boolean | undefined }) {
  useEffect(() => {
    applyContrast(saved);
  }, [saved]);
  return null;
}
