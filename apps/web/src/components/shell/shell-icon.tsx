'use client';

import { createContext, useContext } from 'react';
import { MenuIcon, shellIconId, type ShellIconName } from './menu-icon';

const Sprite = createContext('');

/** Hands the shell's parts the address of the menu's sprite (`menuIconsHref()`). */
export const ShellIconSprite = Sprite.Provider;

/**
 * An icon of the bars and of the menu's own buttons, from the same sprite as the menu's lines: they
 * stand on every staff page, so their drawings stay out of its JavaScript.
 */
export function ShellIcon({ name, className }: { name: ShellIconName; className?: string }) {
  return <MenuIcon sprite={useContext(Sprite)} id={shellIconId(name)} className={className} />;
}
