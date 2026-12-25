'use client';

import type { Theme } from '@shakti/contracts';
import { ContrastSync, ThemeSync } from '../theme-sync';
import { OtherPerson } from '../shell/other-person';
import { NoSignalGuard } from './no-signal';

export interface StaffPartsProps {
  /** Whose page the server drew, and when (`OtherPerson`). */
  person: string;
  drawnAt: number;
  /** The theme saved on the profile. */
  theme: Theme;
  /** The profile's contrast, when this device's cookie still says otherwise. */
  staleContrast?: { saved: boolean | undefined } | undefined;
}

/**
 * What every page of the BOS follows and none waits for (`StaffPartsLater`): the theme and the
 * contrast saved on another device, which the first paint had from this device's own cookie, and
 * a link pressed with no signal; and first of all whether the page is still its person's.
 */
export function StaffParts({ person, drawnAt, theme, staleContrast }: StaffPartsProps) {
  return (
    <>
      <OtherPerson person={person} drawnAt={drawnAt} />
      <ThemeSync saved={theme} />
      {staleContrast === undefined ? null : <ContrastSync saved={staleContrast.saved} />}
      <NoSignalGuard />
    </>
  );
}
