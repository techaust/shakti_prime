'use client';

import { createContext, useContext } from 'react';
import type { ShellSettings, StaffMenu } from './staff-menu';

/**
 * The person's menu and settings, as the layout cut them to their grants, for the parts of a page
 * that show where it stands: the header's tabs and its way back. The page's header is drawn on the
 * server on some pages and in the browser on others, so it takes them from here and never from the
 * tables, which stay on the server.
 */
export interface ShellMenu {
  menu: StaffMenu;
  settings: ShellSettings;
}

const Context = createContext<ShellMenu | undefined>(undefined);
export const ShellMenuProvider = Context.Provider;

/** The person's menu; undefined outside the shell (a preview, a unit test). */
export const useShellMenu = (): ShellMenu | undefined => useContext(Context);
