import type { Contrast, Theme } from '@shakti/tokens';
import Storage from 'expo-sqlite/kv-store';

/** How the person wants the app to look on this phone. */
export interface Look {
  /** Light or dark, or as the phone itself is set. */
  theme: 'phone' | Theme;
  contrast: Contrast;
}

const KEY = 'shakti.look';
const AS_THE_PHONE: Look = { theme: 'phone', contrast: 'standard' };

/**
 * The look this phone was given, read at once, before the first screen draws, so nothing flashes
 * white at night. It belongs to the phone and not to a person or an account: it holds on the
 * sign-in screen, with no signal and after a sign-out. A phone that cannot read it follows its own
 * light or dark setting.
 */
export function readLook(): Look {
  try {
    const kept = JSON.parse(Storage.getItemSync(KEY) ?? 'null') as Partial<Look> | null;
    return {
      theme: kept?.theme === 'light' || kept?.theme === 'dark' ? kept.theme : 'phone',
      contrast: kept?.contrast === 'high' ? 'high' : 'standard',
    };
  } catch {
    return AS_THE_PHONE;
  }
}

/** Keeps the look on the phone. A full phone cannot: the look then holds until the app closes. */
export function keepLook(look: Look): void {
  try {
    Storage.setItemSync(KEY, JSON.stringify(look));
  } catch {
    // Shown all the same; there is nothing for the person to do about it here.
  }
}

/** The phone is emptied: the look goes with the rest. Answers whether nothing is left here. */
export function forgetLook(): boolean {
  Storage.clearSync();
  return Storage.getAllKeysSync().length === 0;
}
