'use client';

import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from 'react';
import type { ActionResult } from '../../actions/result';
import { formatDateTime } from '../../screens/format';
import { lookUp } from './press-outcome';
import { usePress } from './use-press';

/** What the page knows of its record: as it is, being read again, or not known. */
type Standing = 'known' | 'reading' | 'unsure';

interface Watch {
  standing: Standing;
  /** The record is no longer the one that was pressed on, and the page's notice says so. */
  moved: boolean;
  readAgain: () => void;
  /** A press is made: what was said of the last one goes. */
  pressed: () => void;
  /** It was refused, or not saved: the record is read again before anything is offered. */
  refused: () => void;
  /** Nobody knows whether it was saved: the page looks for it by its key, and offers nothing. */
  lost: (key: string, then: (data: unknown) => void) => void;
  alert: ReactNode;
  news: ReactNode;
}

const WatchContext = createContext<Watch | undefined>(undefined);

/**
 * A page of one record that says what is stored, or that it does not know (docs/08-design-system.md
 * §6). Around the page's parts, it holds what `useRecordCommand()` finds out:
 *
 * - after every refusal the page is read again, and when the record is no longer the one that was
 *   shown, a notice says what it is now and who changed it (`version` tells the two apart);
 * - while nobody knows whether a press was saved, a notice says that and offers one thing, to look
 *   again. `useRecord()` tells the page to offer nothing meanwhile.
 */
export function RecordWatch({
  version,
  now,
  lastChange,
  children,
}: {
  /** The record as it was read: its state and its last change. */
  version: string;
  /** What it is now, in a sentence: "This order is now confirmed". */
  now: string;
  lastChange: { at: string; byName: string | null };
  children: ReactNode;
}) {
  const t = useTranslations('common.record');
  const router = useRouter();
  const [reading, startReading] = useTransition();
  const [looking, startLooking] = useTransition();
  const [shown, setShown] = useState<string>();
  const [notSaved, setNotSaved] = useState(false);
  const [doubt, setDoubt] = useState<{ key: string; then: (data: unknown) => void }>();
  const at = useRef(version);

  const readAgain = useCallback(() => {
    startReading(() => {
      router.refresh();
    });
  }, [router]);
  const pressed = useCallback(() => {
    // The record as the person reads it when they press.
    at.current = version;
    setShown(undefined);
    setNotSaved(false);
  }, [version]);
  const refused = useCallback(() => {
    setShown(at.current);
    readAgain();
  }, [readAgain]);
  const lost = useCallback((key: string, then: (data: unknown) => void) => {
    setShown(at.current);
    setDoubt({ key, then });
  }, []);

  function lookAgain() {
    if (doubt === undefined || looking) return;
    startLooking(async () => {
      const outcome = await lookUp<unknown>(doubt.key);
      if (outcome.state === 'unknown') return;
      setDoubt(undefined);
      if (outcome.state === 'saved') {
        setShown(undefined);
        doubt.then(outcome.answer);
      } else {
        setNotSaved(true);
        readAgain();
      }
    });
  }

  const standing: Standing = doubt !== undefined ? 'unsure' : reading ? 'reading' : 'known';
  const moved = standing === 'known' && shown !== undefined && shown !== version;
  const when = formatDateTime(lastChange.at);
  const alert =
    doubt !== undefined ? (
      <NoticeBand
        tone="failed"
        title={t('unsure')}
        detail={t('unsureNext')}
        action={
          <Button variant="secondary" pending={looking} onClick={lookAgain}>
            {t('lookAgain')}
          </Button>
        }
      />
    ) : notSaved ? (
      <NoticeBand tone="failed" title={t('notSaved')} detail={t('notSavedNext')} />
    ) : null;
  const news = moved ? (
    <NoticeBand
      tone="plain"
      title={now}
      detail={
        lastChange.byName === null
          ? t('changedAt', { when })
          : t('changedBy', { when, name: lastChange.byName })
      }
    />
  ) : null;
  return (
    <WatchContext value={{ standing, moved, readAgain, pressed, refused, lost, alert, news }}>
      {children}
    </WatchContext>
  );
}

/** Where the page says what it found out: first in the page, and read out as it lands. */
export function RecordNotice() {
  const watch = useContext(WatchContext);
  return (
    <>
      {watch?.alert ?? null}
      <div role="status" className={watch?.news == null ? 'sr-only' : undefined}>
        {watch?.news}
      </div>
    </>
  );
}

const nothing = () => undefined;

/**
 * Whether the page may offer a step of its record now (not while it is read again or not known),
 * whether its notice says already why the last one was refused, and how it is read again.
 */
export function useRecord(): Pick<Watch, 'standing' | 'moved' | 'readAgain'> {
  return useContext(WatchContext) ?? { standing: 'known', moved: false, readAgain: nothing };
}

/**
 * A command on the page's record: `usePress()`, whose refusals and lost answers the page's
 * `RecordWatch` hears of. `onUnsure` closes the question, since the page looks on from then. Outside
 * a `RecordWatch` it reads the page again after a refusal and looks for its own lost press.
 */
export function useRecordCommand<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
  {
    onUnsure,
    ...where
  }: {
    onUnsure?: () => void;
    place?: string | undefined;
    onEarlier?: (data: T) => void;
  } = {},
) {
  const watch = useContext(WatchContext);
  const router = useRouter();
  const press = usePress<T, I>(action, where);
  const run = (input: I, onDone: (data: T) => void) => {
    watch?.pressed();
    press.run(input, onDone, {
      onFailed: (failure) => {
        const key = press.unsureKey();
        if (failure.error === 'answer_unknown') {
          if (watch === undefined || key === undefined) return;
          watch.lost(key, onDone as (data: unknown) => void);
          onUnsure?.();
        } else if (watch === undefined) {
          router.refresh();
        } else {
          watch.refused();
        }
      },
    });
  };
  return { ...press, run, pending: press.pending || watch?.standing === 'reading' };
}
