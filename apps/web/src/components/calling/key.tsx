import type { ReactNode } from 'react';

/** A key the person can press, as a hint; a phone has no keyboard, so none shows there (K11). */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd
      aria-hidden
      className="text-text-muted text-caption bg-surface border-border-strong rounded-sm border px-1.5 font-sans max-md:hidden pointer-coarse:hidden"
    >
      {children}
    </kbd>
  );
}
