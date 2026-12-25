'use client';

import type { Theme } from '@shakti/contracts';
import { ContrastSync, ThemeSync } from '../theme-sync';
import { NoSignalGuard } from './no-signal';

export interface StaffPartsProps {
  /** The theme saved on the profile. */
  theme: Theme;
  /** The profile's contrast, when this device's cookie still says otherwise. */
  staleContrast?: { saved: boolean | undefined } | undefined;
}

/**
 * What every page of the BOS follows and none waits for (`StaffPartsLater`): the theme and the
 * contrast saved on another device, which the first paint had from this device's own cookie, and
 * a link pressed with no signal.
 */
export function StaffParts({ theme, staleContrast }: StaffPartsProps) {
  return (
    <>
      <ThemeSync saved={theme} />
      {staleContrast === undefined ? null : <ContrastSync saved={staleContrast.saved} />}
      <NoSignalGuard />
    </>
  );
}
