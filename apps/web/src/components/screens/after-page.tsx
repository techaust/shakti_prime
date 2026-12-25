'use client';

import { useEffect, useState, type ComponentType } from 'react';

const OTHER_PERSON = () => import('../shell/other-person').then((m) => m.OtherPerson);
const NO_SIGNAL = () => import('./no-signal').then((m) => m.NoSignalGuard);

/**
 * A part that every page needs and none waits for: its code is asked for once the page works, so
 * that no page's first load carries it. With no signal it does not come, and is asked for again
 * when there is one, or when the tab comes back to the front. `load` stands outside the component that draws this, so
 * that it is the same one each time.
 *
 * It is loaded in an effect, not through `next/dynamic` with `ssr: false`: that puts a Suspense
 * boundary in the shell which shows its fallback while hydrating, and React then holds back every
 * later Suspense retry's commit (the bell's, the page's own deferred parts) for its 300 ms fallback
 * throttle, so a press in that time on any of them was lost (the bell, a button that opens a
 * dialog).
 */
export function AfterPage<P extends object>({
  load,
  ...props
}: P & { load: () => Promise<ComponentType<P>> }) {
  const [Part, setPart] = useState<ComponentType<P>>();
  useEffect(() => {
    if (Part !== undefined) return undefined;
    const ask = () => {
      load().then(
        (loaded) => {
          setPart(() => loaded);
        },
        () => undefined,
      );
    };
    ask();
    window.addEventListener('online', ask);
    document.addEventListener('visibilitychange', ask);
    return () => {
      window.removeEventListener('online', ask);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [Part, load]);
  return Part === undefined ? null : <Part {...(props as unknown as P)} />;
}

/** `NoSignalGuard`, for every page of the BOS, once the page works. */
export function NoSignalLater() {
  return <AfterPage load={NO_SIGNAL} />;
}

/** `OtherPerson`, for every page of the BOS: whose it is, and when the server drew it. */
export function OtherPersonLater(drawn: { person: string; drawnAt: number }) {
  return <AfterPage load={OTHER_PERSON} {...drawn} />;
}
