'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { useLoadedAhead } from './loaded-ahead';
import { whenHere } from './when-here';

const loadBand = whenHere(() =>
  import('@shakti/ui/notice-band').then((m) => ({ default: m.NoticeBand })),
);
/** Comes a moment after the page, since most pages never show it; until then its words stand alone. */
const NoticeBand = lazy(loadBand);
const SHOWN_LATER = [loadBand];

interface Signal {
  /** A part of the page got no answer, and how to read it again; answers what takes it back. */
  waits: (id: string, again: (() => void) | undefined) => () => void;
}

/** Where a part says that it got no answer; undefined on a page without a `SignalPlace`. */
export const SignalContext = createContext<Signal | undefined>(undefined);

function watchSignal(told: () => void): () => void {
  const either = ['online', 'offline'];
  for (const change of either) window.addEventListener(change, told);
  return () => {
    for (const change of either) window.removeEventListener(change, told);
  };
}

/**
 * Says once, at the top of a page of many parts, that there is no signal. Each part names what it
 * could not read (`PartFailure`), which is read again by one press, and by itself when the signal
 * comes back.
 */
export function SignalPlace({ children }: { children: ReactNode }) {
  const t = useTranslations('signal');
  useLoadedAhead(SHOWN_LATER);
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
  const title = t('title');
  const detail = t('detail');
  return (
    <SignalContext value={signal}>
      {online && parts.size === 0 ? null : (
        // In sight wherever on the page the person is: a press that got no answer is said here alone.
        <div className="top-topbar sticky z-20">
          <Suspense
            fallback={
              <p role="alert" className="bg-danger-soft text-text rounded-xl px-4 py-3.5">
                <span className="font-semibold">{title}</span> {detail}
              </p>
            }
          >
            <NoticeBand
              tone="failed"
              title={title}
              detail={detail}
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
          </Suspense>
        </div>
      )}
      {children}
    </SignalContext>
  );
}
