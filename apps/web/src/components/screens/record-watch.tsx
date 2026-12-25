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
import type { Outcome } from './press-outcome';
import type { CommandFailure } from './use-command';
import { usePress, type Landed } from './use-press';

/** What the page knows of its record: as it is, being read again, or not known. */
type Standing = 'known' | 'reading' | 'unsure';

/** A press in doubt: how it is looked for, which settles it, and what it goes on to do. */
interface Doubt {
  look: () => Promise<Outcome<unknown>>;
  then: (data: unknown) => void;
}

interface Watch {
  standing: Standing;
  /** The record is no longer the one that was pressed on, and the page's notice says so. */
  moved: boolean;
  readAgain: () => void;
  /** A press is made: what was said of the last one goes. */
  pressed: () => void;
  /**
   * It was refused, or not saved: the record is read again before anything is offered. `untold`: the
   * page's notice says that nothing was saved, since no question is open to say it.
   */
  refused: (untold?: boolean) => void;
  /** Nobody knows whether it was saved: the page looks on through the press, and offers nothing. */
  lost: (doubt: Doubt) => void;
  /** The reasons typed for presses whose answer was lost, by what each was for. */
  typed: Readonly<Record<string, string>>;
  keepTyped: (name: string, reason: string) => void;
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
  const [doubt, setDoubt] = useState<Doubt>();
  const [typed, setTyped] = useState<Readonly<Record<string, string>>>({});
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
  const refused = useCallback(
    (untold = false) => {
      setShown(at.current);
      setNotSaved(untold);
      readAgain();
    },
    [readAgain],
  );
  const lost = useCallback((of: Doubt) => {
    setShown(at.current);
    setDoubt(of);
  }, []);

  const keepTyped = useCallback((name: string, reason: string) => {
    setTyped((all) => ((all[name] ?? '') === reason ? all : { ...all, [name]: reason }));
  }, []);

  function lookAgain() {
    if (doubt === undefined || looking) return;
    startLooking(async () => {
      const outcome = await doubt.look();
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
    <WatchContext
      value={{ standing, moved, readAgain, pressed, refused, lost, typed, keepTyped, alert, news }}
    >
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
 * `RecordWatch` hears of. `onUnsure` closes the question, since the page looks on from then, through
 * the press itself, which is settled with it. Outside
 * a `RecordWatch` it reads the page again after a refusal and looks for its own lost press.
 */
export function useRecordCommand<T, I = unknown>(
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>,
  {
    onUnsure,
    reasonFor,
    ...where
  }: {
    onUnsure?: () => void;
    /**
     * What the question is of (`cancel:<order>`), where it asks for a reason. The reason of a press
     * whose answer was lost is kept while the page is open, until the press is saved: the question
     * opens with it again (`typed`).
     */
    reasonFor?: string | undefined;
    place?: string | undefined;
    onEarlier?: (data: T) => void;
  } = {},
) {
  const watch = useContext(WatchContext);
  const router = useRouter();
  const press = usePress<T, I>(action, {
    ...where,
    onEarlierFailed: (failure) => {
      hear(failure, (data) => where.onEarlier?.(data), true);
    },
  });
  /** What became of a press that has no answer to go on with. */
  function hear(failure: CommandFailure, then: Landed<T>, atOpening = false) {
    if (watch === undefined) {
      if (failure.error !== 'answer_unknown') router.refresh();
      return;
    }
    if (failure.error !== 'answer_unknown') {
      watch.refused(atOpening && failure.error === 'answer_not_saved');
      return;
    }
    watch.lost({
      look: press.look,
      then: (data) => {
        then(data as T, false);
      },
    });
    onUnsure?.();
  }
  const run = (input: I, then: Landed<T>) => {
    const reason = (input as { reason?: unknown } | null)?.reason;
    const keepTyped = (words: string) => {
      if (reasonFor !== undefined) watch?.keepTyped(reasonFor, words);
    };
    const onDone: Landed<T> = (data, earlier) => {
      keepTyped('');
      then(data, earlier);
    };
    watch?.pressed();
    press.run(input, onDone, {
      onFailed: (failure) => {
        if (failure.error === 'answer_unknown' && typeof reason === 'string') keepTyped(reason);
        hear(failure, onDone);
      },
    });
  };
  return {
    ...press,
    run,
    typed: reasonFor === undefined ? '' : (watch?.typed[reasonFor] ?? ''),
    // What nobody knows yet the page's notice says, once.
    failure: watch !== undefined && press.unsure ? undefined : press.failure,
    pending: press.pending || watch?.standing === 'reading',
  };
}
