import { resolve, type Contrast, type Theme } from '@shakti/tokens';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { vars } from 'nativewind';
import { createContext, use, useEffect, useState, type ReactNode } from 'react';
import { useColorScheme, View } from 'react-native';
import { keepLook, readLook, type Look } from './look-store';

type Colors = ReturnType<typeof resolve>;
export type ColorName = keyof Colors;

/**
 * The token colours of a theme and a contrast (docs/08-design-system.md §2), as the CSS variables
 * every class name of tailwind.config.js reads.
 */
export function themeVariables(theme: Theme, contrast: Contrast = 'standard') {
  return Object.fromEntries(
    Object.entries(resolve(theme, contrast)).map(([name, value]) => [`--${name}`, value]),
  );
}

const made = (theme: Theme, contrast: Contrast) => ({
  colors: resolve(theme, contrast),
  variables: vars(themeVariables(theme, contrast)),
});
const LOOKS = {
  light: { standard: made('light', 'standard'), high: made('light', 'high') },
  dark: { standard: made('dark', 'standard'), high: made('dark', 'high') },
} as const;

interface ThemeHandle {
  look: Look;
  /** Changes how the app looks, at once and on this phone from now on. */
  choose: (change: Partial<Look>) => void;
  colors: Colors;
}

const ThemeContext = createContext<ThemeHandle>({
  look: { theme: 'phone', contrast: 'standard' },
  choose: () => undefined,
  colors: LOOKS.light.standard.colors,
});

/** The app in the look chosen on this phone, its status bar and the ground behind it with it. */
export function ThemeRoot({ children }: { children: ReactNode }) {
  const phone = useColorScheme();
  const [look, setLook] = useState(readLook);
  const theme = look.theme === 'phone' ? (phone === 'dark' ? 'dark' : 'light') : look.theme;
  const { colors, variables } = LOOKS[theme][look.contrast];
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.surface).catch(() => undefined);
  }, [colors.surface]);
  const choose = (change: Partial<Look>) => {
    const next = { ...look, ...change };
    setLook(next);
    keepLook(next);
  };
  return (
    <ThemeContext value={{ look, choose, colors }}>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <View style={variables} className="flex-1 bg-surface">
        {children}
      </View>
    </ThemeContext>
  );
}

/**
 * A part that is dark in every look, as the camera is: what is seen through it is bright, and the
 * words round it are read against black. The chosen contrast holds.
 */
export function DarkGround({ children }: { children: ReactNode }) {
  const handle = use(ThemeContext);
  const { colors, variables } = LOOKS.dark[handle.look.contrast];
  return (
    <ThemeContext value={{ ...handle, colors }}>
      <StatusBar style="light" />
      <View style={variables} className="flex-1 bg-bg">
        {children}
      </View>
    </ThemeContext>
  );
}

/** How the app looks, and the way to change it. */
export function useLook(): Pick<ThemeHandle, 'look' | 'choose'> {
  return use(ThemeContext);
}

/** The colours now, for what takes a colour and no class: an icon's tint, a spinner. */
export function useColors(): Colors {
  return use(ThemeContext).colors;
}
