import { useIsFocused, type Tabs } from 'expo-router';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Keyboard } from 'react-native';
import { Bar } from '../components/bar';
import type { IconName } from '../components/icon';
import { BarBelowContext } from '../components/page';
import { t, type MessageKey } from '../i18n';
import { useSyncStatus } from '../sync/sync-context';
import { ShownContext } from './shown';

/** The five places of the bar, in their order; a job and its work belong to Today. */
const PLACES = [
  { route: 'index', label: 'tabs.today', icon: 'today' },
  { route: 'check-in', label: 'tabs.checkIn', icon: 'checkIn' },
  { route: 'expenses', label: 'tabs.expenses', icon: 'claims' },
  { route: 'conflicts', label: 'tabs.conflicts', icon: 'needsYou' },
  { route: 'settings', label: 'tabs.settings', icon: 'settings' },
] as const satisfies readonly { route: string; label: MessageKey; icon: IconName }[];

/** The places that open what the phone keeps, beside Today: its way back leads to the one it came from. */
export type KeptFrom = 'settings' | 'conflicts';
export const keptFrom = (params: unknown): KeptFrom | undefined => {
  const from = (params as { from?: unknown } | undefined)?.from;
  return from === 'settings' || from === 'conflicts' ? from : undefined;
};

/** The place a route belongs to: a job is Today's, and what the phone keeps is of where it opened. */
export const placeOf = (route: string, params?: unknown): string =>
  route.startsWith('job/') ? 'index' : route === 'kept' ? (keptFrom(params) ?? 'index') : route;

interface Hiding {
  /** The screens that need the whole phone now, by their route's key, each with how many parts ask. */
  hidden: Readonly<Record<string, number>>;
  change: (routeKey: string, by: 1 | -1) => void;
}
const HidingContext = createContext<Hiding>({ hidden: {}, change: () => undefined });
const RouteKeyContext = createContext<string | undefined>(undefined);

/** Round the tabs: which of them asks for the bar to go. */
export function BarProvider({ children }: { children: ReactNode }) {
  const [hidden, setHidden] = useState<Readonly<Record<string, number>>>({});
  const change = useCallback((routeKey: string, by: 1 | -1) => {
    setHidden((now) => ({ ...now, [routeKey]: (now[routeKey] ?? 0) + by }));
  }, []);
  const value = useMemo<Hiding>(() => ({ hidden, change }), [hidden, change]);
  return <HidingContext value={value}>{children}</HidingContext>;
}

/** Round each screen of the tabs: what it hides is hidden for it alone, and whether it shows. */
export function BarSlot({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const { hidden } = use(HidingContext);
  return (
    <RouteKeyContext value={routeKey}>
      <ShownContext value={useIsFocused()}>
        <BarBelowContext value={(hidden[routeKey] ?? 0) === 0}>{children}</BarBelowContext>
      </ShownContext>
    </RouteKeyContext>
  );
}

/**
 * Takes the bar away while the part that calls it is on its screen: the camera, and the pad the
 * customer signs on. The router keeps a screen when another is opened over it, so it holds for that
 * screen only: a camera left open does not hide the bar of the next one.
 */
export function useWithoutBar(): void {
  const routeKey = use(RouteKeyContext);
  const { change } = use(HidingContext);
  useEffect(() => {
    if (routeKey === undefined) return;
    change(routeKey, 1);
    return () => {
      change(routeKey, -1);
    };
  }, [routeKey, change]);
}

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

/** The app's own bar, given to the router's tabs in place of its default one. */
export function FieldTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const { hidden } = use(HidingContext);
  const { toCheck } = useSyncStatus();
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    // Over the keyboard there is room for the box and the page's own button, not for the bar too.
    const listeners = [
      Keyboard.addListener('keyboardDidShow', () => {
        setTyping(true);
      }),
      Keyboard.addListener('keyboardDidHide', () => {
        setTyping(false);
      }),
    ];
    return () => {
      for (const listener of listeners) listener.remove();
    };
  }, []);
  const route = state.routes[state.index];
  if (route === undefined || typing || (hidden[route.key] ?? 0) > 0) return null;
  const here = placeOf(route.name, route.params);
  return (
    <Bar
      below={insets.bottom}
      items={PLACES.map(({ route: name, label, icon }) => ({
        key: name,
        label: t(label),
        icon,
        count:
          name === 'conflicts' && toCheck > 0
            ? { shown: toCheck, words: t('tabs.waiting', { count: toCheck }) }
            : undefined,
        selected: name === here,
        onPress: () => {
          const target = state.routes.find((r) => r.name === name);
          if (target === undefined) return;
          const event = emitter.emit({
            type: 'tabPress',
            target: target.key,
            canPreventDefault: true,
          });
          if (route.key !== target.key && !event.defaultPrevented) navigateToTab(target.key);
        },
      }))}
    />
  );
}
