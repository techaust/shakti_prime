'use client';

import { LoaderCircle } from 'lucide-react';
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';

/**
 * The code of a question, fetched once somebody asks it: `asked` says that one is open. Until it
 * is here the page shows `AskedComing`; Escape, or a fetch that failed, calls the question off
 * through `onGone`, so that the next press asks, and fetches, again.
 */
export function useAskedPart<T>(
  load: () => Promise<T>,
  asked: boolean,
  onGone: (failed: boolean) => void,
): { part: T | undefined; coming: boolean } {
  // An object, since what is fetched may itself be a function.
  const [here, setHere] = useState<{ part: T }>();
  const coming = asked && here === undefined;
  const fetchPart = useEffectEvent(load);
  const gone = useEffectEvent(onGone);
  useEffect(() => {
    if (!coming) return undefined;
    let current = true;
    const leave = (event: KeyboardEvent) => {
      if (event.key === 'Escape') gone(false);
    };
    document.addEventListener('keydown', leave);
    fetchPart().then(
      (part) => {
        if (current) setHere({ part });
      },
      () => {
        if (current) gone(true);
      },
    );
    return () => {
      current = false;
      document.removeEventListener('keydown', leave);
    };
  }, [coming]);
  return { part: here?.part, coming };
}

/** The darkened page while a question is on its way; `label` is what a screen reader is told. */
export function AskedComing({ label }: { label: ReactNode }) {
  return (
    <div role="status" className="bg-bg/70 fixed inset-0 z-50 grid place-items-center">
      <LoaderCircle
        aria-hidden
        className="text-text size-6 animate-spin motion-reduce:animate-none"
      />
      <span className="sr-only">{label}</span>
    </div>
  );
}
