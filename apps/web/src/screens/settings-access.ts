import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { currentSession } from '../auth/current-principal';
import type { StaffSettingsGroup } from '../components/shell/staff-menu';
import { screenAccess } from './access';
import { staffSettings } from './menu-access';

/**
 * The guard of the settings' list and what it shows: the settings the caller's grants open. There
 * is no grant of its own, so a caller whose grants open none gets the not-found screen, as for any
 * screen that is not theirs; each setting's own page checks its grants again.
 */
export async function settingsAccess(): Promise<StaffSettingsGroup[]> {
  const { principal } = await screenAccess();
  const groups = staffSettings(principal.permissions);
  if (groups.length === 0) notFound();
  return groups;
}

/** The list's browser-tab title, left out like `screenTitle()`'s for a caller it does not open for. */
export async function settingsTitle(title: string): Promise<Metadata> {
  const principal = (await currentSession())?.principal;
  return principal && staffSettings(principal.permissions).length > 0 ? { title } : {};
}
