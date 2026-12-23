'use client';

import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';

/**
 * The answer never came: `settle()` makes such a failure itself, without the reference that every
 * unexpected failure of the server carries.
 */
export function neverAnswered(failure: CommandFailure | undefined): boolean {
  return failure?.error === 'internal' && failure.reference === undefined;
}

interface Signal {
  /** A part of the page got no answer, and how to read it again; answers what takes it back. */
  waits: (id: string, again: (() => void) | undefined) => () => void;
}

const SignalContext = createContext<Signal | undefined>(undefined);

function watchSignal(told: () => void): () => void {
  window.addEventListener('online', told);
  window.addEventListener('offline', told);
  return () => {
    window.removeEventListener('online', told);
    window.removeEventListener('offline', told);
  };
}

/**
 * Says once, at the top of a page of many parts, that there is no signal. Each part names what it
 * could not read (`PartFailure`), which is read again by one press, and by itself when the signal
 * comes back.
 */
export function SignalPlace({ children }: { children: ReactNode }) {
  const t = useTranslations('signal');
  const [parts, setParts] = useState<ReadonlyMap<string, (() => void) | undefined>>(new Map());
  const online = useSyncExternalStore(
    watchSignal,
    () => navigator.onLine,
    () => true,
  );

  const waits = useCallback((id: string, again: (() => void) | undefined) => {
    setParts((all) => new Map(all).set(id, again));
    return () => {
      setParts((all) => {
        const left = new Map(all);
        left.delete(id);
        return left;
      });
    };
  }, []);
  const signal = useMemo(() => ({ waits }), [waits]);

  const again = useCallback(() => {
    for (const read of parts.values()) read?.();
  }, [parts]);
  const latest = useRef(again);
  useEffect(() => {
    latest.current = again;
  });
  useEffect(() => {
    if (!online) return undefined;
    // The browser says so a moment before a call gets through.
    const timer = setTimeout(() => {
      latest.current();
    }, 500);
    return () => {
      clearTimeout(timer);
    };
  }, [online]);

  const missing = [...parts.values()].some((read) => read !== undefined);
  return (
    <SignalContext value={signal}>
      {online && parts.size === 0 ? null : (
        <div role="alert">
          <NoticeBand
            tone="failed"
            title={t('title')}
            detail={t('detail')}
            {...(online && missing
              ? {
                  action: (
                    <Button variant="secondary" onClick={again}>
                      {t('retry')}
                    </Button>
                  ),
                }
              : {})}
          />
        </div>
      )}
      {children}
    </SignalContext>
  );
}

/**
 * Why a part of the page could not be read. Where the answer never came and the page has a
 * `SignalPlace`, the page says it once and the part says nothing; any other failure stands here.
 */
export function PartFailure({
  failure,
  onRetry,
}: {
  failure: CommandFailure | undefined;
  /** Reads the part again. */
  onRetry?: () => void;
}) {
  const id = useId();
  const signal = use(SignalContext);
  const said = signal !== undefined && neverAnswered(failure);
  const latest = useRef(onRetry);
  useEffect(() => {
    latest.current = onRetry;
  });
  const waits = signal?.waits;
  const canRetry = onRetry !== undefined;
  useEffect(() => {
    if (!said || waits === undefined) return undefined;
    return waits(id, canRetry ? () => latest.current?.() : undefined);
  }, [said, waits, id, canRetry]);
  return said ? null : <FailureMessage failure={failure} />;
}
