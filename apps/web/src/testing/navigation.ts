import { useSyncExternalStore } from 'react';
import { vi } from 'vitest';

// Stands for `next/navigation` in jsdom, for a screen that keeps its choice in the address: what it
// writes with the browser's own history is read back, as the framework does.
//   vi.mock('next/navigation', () => import('../../testing/navigation'));

const readers = new Set<() => void>();
const tell = () => {
  for (const read of readers) read();
};
for (const how of ['pushState', 'replaceState'] as const) {
  const real = window.history[how].bind(window.history);
  window.history[how] = (...args: Parameters<History['pushState']>) => {
    real(...args);
    tell();
  };
}
window.addEventListener('popstate', tell);

const watch = (read: () => void) => {
  readers.add(read);
  return () => {
    readers.delete(read);
  };
};

export const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() };
export const useRouter = () => router;
export const usePathname = () => window.location.pathname;
export const useSearchParams = () =>
  new URLSearchParams(
    useSyncExternalStore(
      watch,
      () => window.location.search,
      () => window.location.search,
    ),
  );

/** Opens the page at an address, before the screen is mounted. */
export const goTo = (address: string) => {
  window.history.replaceState(null, '', address);
};
