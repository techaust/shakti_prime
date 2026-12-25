'use client';

import { toast, type FocusTargets } from '@shakti/ui';
import type { MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ReactNode, type RefObject } from 'react';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCommand, useQuery, type CommandFailure } from '../screens/use-command';
import { besideRow, useRowQuestion } from './setting-lists';

/**
 * A change by another is said in a form's words, which send people back to the list. Here the row
 * is read again by itself, and the same button goes by it.
 */
const pressAgain = (failure: CommandFailure | undefined): CommandFailure | undefined =>
  failure?.error === 'hr_setting_changed_meanwhile'
    ? { ...failure, error: 'hr_setting_changed_press_again' }
    : failure;

/**
 * Takes a row of a setting out of use, once asked, or brings it back at once. A setting's command
 * takes the whole of a row, so the row is read again before it is sent: as the question opens, and
 * before a row is brought back. A press that comes before the answer waits for it, and nothing is
 * sent when it does not come. A change that lands between the two is refused by the command.
 */
export function useChangeOfUse<T extends { name: string }>({
  action,
  idOf,
  inUse,
  whole,
  list,
  onSaved,
  onAsk,
  places,
  main,
  backTo,
}: {
  action: (input: unknown, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  idOf: (row: T) => string;
  inUse: (row: T) => boolean;
  /** The row as the command takes it, out of use or not. */
  whole: (row: T, archived: boolean) => unknown;
  /** The page's rows (`useSettingRows()`), which show what was read. */
  list: {
    readRows: () => Promise<ActionResult<readonly T[]>>;
    show: (rows: readonly T[]) => void;
  };
  onSaved: (row: T) => void;
  /** What else the question goes by, read again as it opens. */
  onAsk?: () => void;
  places: FocusTargets<string>;
  main: RefObject<HTMLElement | null>;
  backTo: (...names: readonly string[]) => void;
}) {
  const t = useTranslations('hr.settings');
  const common = useTranslations('common');
  const question = useRowQuestion(places, main);
  const command = useCommand(action, question.opening);
  const again = useQuery<readonly T[]>();
  // What the last press was: a refusal is said in the question, or on the page without one.
  const [asked, setAsked] = useState(false);
  // The question's button was pressed before its row was read, which `pressed` then has done.
  const [waiting, setWaiting] = useState(false);
  const reading = useRef<{ pressed: ((now: T) => void) | undefined }>(undefined);
  const failure = pressAgain(command.failure) ?? (again.pending ? undefined : again.failure);
  const words = useErrorWords(failure?.error);

  /** Reads the rows again and shows them; `then` has the row as it is now, or none once it is gone. */
  function readAgain(id: string, then: (now: T | undefined) => void) {
    again.load(list.readRows, (rows) => {
      list.show(rows);
      then(rows.find((row) => idOf(row) === id));
    });
  }

  function change(row: T, archived: boolean, shown: readonly T[]) {
    // The row leaves the rows shown, so the keyboard goes on from the one beside it.
    const next = besideRow(shown, idOf(row), idOf);
    command.run(
      whole(row, archived),
      (saved) => {
        if (archived) question.done(next);
        else backTo(...(next === undefined ? [] : [next]));
        toast.success(t(archived ? 'takenOut' : 'usedAgain', { name: row.name }));
        onSaved(saved);
      },
      {
        subject: idOf(row),
        // Somebody changed it since: the next press goes by the row as it is now.
        onFailed: ({ error }) => {
          if (error !== 'hr_setting_changed_meanwhile') return;
          if (archived) readForQuestion(idOf(row));
          else readAgain(idOf(row), () => undefined);
        },
      },
    );
  }

  /** The row for the question; `pressed` is what its button does once the row is here. */
  function readForQuestion(id: string, pressed?: (now: T) => void) {
    const request = { pressed };
    reading.current = request;
    setWaiting(pressed !== undefined);
    readAgain(id, (now) => {
      if (reading.current === request) setWaiting(false);
      if (now === undefined) return;
      if (!inUse(now)) toast.success(t('takenOut', { name: now.name }));
      else request.pressed?.(now);
    });
  }

  return {
    /** Why a row was not brought back; a refusal to take one out stands in the question. */
    failure: asked ? undefined : failure,
    item: (row: T, shown: readonly T[]): MoreItem =>
      inUse(row)
        ? {
            id: 'takeOut',
            label: t('takeOut'),
            onSelect: () => {
              setAsked(true);
              question.ask(idOf(row));
              readForQuestion(idOf(row));
              onAsk?.();
            },
          }
        : {
            id: 'useAgain',
            label: t('useAgain'),
            onSelect: () => {
              setAsked(false);
              readAgain(idOf(row), (now) => {
                if (now === undefined) return;
                if (!inUse(now)) {
                  change(now, false, shown);
                  return;
                }
                // Another brought it back, or an answer was lost on its way: it is as wished.
                const next = besideRow(shown, idOf(now), idOf);
                backTo(...(next === undefined ? [] : [next]));
                toast.success(t('usedAgain', { name: now.name }));
              });
            },
          },
    question: (
      rows: readonly T[],
      shown: readonly T[],
      detail: (row: T) => ReactNode,
    ): ReactNode => {
      const row = rows.find((r) => idOf(r) === question.id && inUse(r));
      return (
        <Question
          open={row !== undefined}
          onOpenChange={(open) => {
            if (!open) question.close();
          }}
          title={t('takeOutTitle', { name: row?.name ?? '' })}
          detail={row === undefined ? null : detail(row)}
          confirmLabel={t('takeOut')}
          keepLabel={t('keepInUse')}
          pending={command.pending || (waiting && again.pending)}
          error={
            !asked || failure === undefined
              ? undefined
              : words(failure.error, { reference: failure.reference })
          }
          onConfirm={() => {
            if (row === undefined) return;
            const takeOut = (now: T) => {
              change(now, true, shown);
            };
            if (again.pending && reading.current !== undefined) {
              reading.current.pressed = takeOut;
              setWaiting(true);
            } else if (again.failure !== undefined) readForQuestion(idOf(row), takeOut);
            else takeOut(row);
          }}
          returnFocusTo={question.returnFocusTo}
          failed={common('openFailed')}
        />
      );
    },
  };
}
