'use client';

import { Button } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useOtherPerson, type Cover } from './use-other-person';

/** What parts of the page listen for on the document, a dialog left open among them. */
const TOUCHES = [
  'pointerdown',
  'mousedown',
  'touchstart',
  'touchmove',
  'wheel',
  'focusin',
  'focusout',
];

/**
 * Covers a tab that was opened for one person once somebody else has signed in on the browser, and
 * says who (docs/08-design-system.md §5). Loaded after every page (`OtherPersonLater`).
 */
export function OtherPerson(drawn: { person: string; drawnAt: number }) {
  const { cover, goOn } = useOtherPerson(drawn);
  return cover === undefined
    ? null
    : createPortal(<CoverDialog cover={cover} goOn={goOn} />, document.body);
}

/**
 * The browser's own modal dialog, over whatever the page has open: all else is out of reach of the
 * pointer, the keyboard and a screen reader, and the focus goes back where it was after. What the
 * page itself listens to hears nothing of it, so that a press here closes no dialog of the first
 * person's with their work in it, and no key is one of the page's shortcuts.
 */
function CoverDialog({ cover, goOn }: { cover: Cover; goOn: () => void }) {
  const t = useTranslations('shell.otherPerson');
  const app = useTranslations('app');
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const name = app('name');

  useLayoutEffect(() => {
    const box = dialog.current;
    if (box === null) return undefined;
    const listeners = new AbortController();
    const { signal } = listeners;
    for (const touch of TOUCHES) {
      box.addEventListener(
        touch,
        (event) => {
          event.stopPropagation();
        },
        { signal },
      );
    }
    for (const key of ['keydown', 'keypress', 'keyup']) {
      window.addEventListener(
        key,
        (event) => {
          event.stopImmediatePropagation();
          if (event instanceof KeyboardEvent && event.key === 'Escape') event.preventDefault();
        },
        { capture: true, signal },
      );
    }
    // No key and no gesture closes it; a browser that closes it all the same gets it again.
    box.setAttribute('closedby', 'none');
    box.addEventListener(
      'cancel',
      (event) => {
        event.preventDefault();
      },
      { signal },
    );
    box.addEventListener(
      'close',
      () => {
        box.showModal();
      },
      { signal },
    );
    box.showModal();
    const { title } = document;
    document.title = name;
    for (const player of document.querySelectorAll<HTMLMediaElement>('audio, video')) {
      player.pause();
    }
    return () => {
      listeners.abort();
      box.close();
      if (document.title === name) document.title = title;
    };
  }, [name]);

  // The words, not the button: a key on its way to the page must not answer.
  useEffect(() => {
    heading.current?.focus();
  }, [cover.is]);

  const title =
    cover.is === 'other'
      ? t('title', { name: cover.name })
      : t(cover.is === 'nobody' ? 'nobodyTitle' : 'askingTitle');
  return (
    <dialog
      ref={dialog}
      data-cover
      aria-labelledby="other-person"
      className="bg-ground text-text pointer-events-auto fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto p-[min(1rem,3vw)] backdrop:bg-ground"
    >
      <div className="grid min-h-full place-items-center">
        <div className="bg-surface border-border shadow-2 flex w-full max-w-lg flex-col gap-4 rounded-xl border p-[min(1.5rem,5vw)]">
          <h1
            id="other-person"
            ref={heading}
            tabIndex={-1}
            className="text-question [overflow-wrap:anywhere] focus:outline-none"
          >
            {title}
          </h1>
          {cover.is === 'asking' ? (
            <p role="status" className="text-text-muted">
              {cover.tried ? t('noAnswer') : ''}
            </p>
          ) : (
            <p className="text-text-muted">{t(cover.is === 'other' ? 'detail' : 'nobodyDetail')}</p>
          )}
          {cover.is === 'other' ? (
            <Button
              className="h-auto min-h-9 max-w-full self-end py-1.5 [overflow-wrap:anywhere] whitespace-normal"
              onClick={goOn}
            >
              {t('goOn', { name: cover.name })}
            </Button>
          ) : null}
          {cover.is === 'nobody' ? (
            <Button asChild className="self-end">
              <a href="/sign-in" target="_blank" rel="noopener">
                {t('signIn')}
              </a>
            </Button>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
