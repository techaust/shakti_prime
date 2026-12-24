'use client';

import { toast, type FocusTargets } from '@shakti/ui';
import type { MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import type { ReactNode, RefObject } from 'react';
import type { ActionResult } from '../../actions/result';
import { useErrorWords } from '../../i18n/use-error-words';
import { useCommand } from '../screens/use-command';
import { besideRow, useRowQuestion } from './setting-lists';

/**
 * Takes a row of a setting out of use, once asked, or brings it back at once. A setting's command
 * takes the whole of a row, so the row goes as the list has it now: the list is read again as the
 * question opens, and the question follows it.
 */
export function useChangeOfUse<T extends { name: string }>({
  action,
  idOf,
  inUse,
  whole,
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
  onSaved: (row: T) => void;
  onAsk: () => void;
  places: FocusTargets<string>;
  main: RefObject<HTMLElement | null>;
  backTo: (...names: readonly string[]) => void;
}) {
  const t = useTranslations('hr.settings');
  const common = useTranslations('common');
  const question = useRowQuestion(places, main);
  const command = useCommand(action, question.opening);
  const words = useErrorWords(command.failure?.error);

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
      { subject: idOf(row) },
    );
  }

  return {
    /** Why a row was not brought back; a refusal to take one out stands in the question. */
    failure: question.id === undefined ? command.failure : undefined,
    item: (row: T, shown: readonly T[]): MoreItem =>
      inUse(row)
        ? {
            id: 'takeOut',
            label: t('takeOut'),
            onSelect: () => {
              question.ask(idOf(row));
              onAsk();
            },
          }
        : {
            id: 'useAgain',
            label: t('useAgain'),
            onSelect: () => {
              change(row, false, shown);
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
          pending={command.pending}
          error={
            command.failure === undefined
              ? undefined
              : words(command.failure.error, { reference: command.failure.reference })
          }
          onConfirm={() => {
            if (row !== undefined) change(row, true, shown);
          }}
          returnFocusTo={question.returnFocusTo}
          failed={common('openFailed')}
        />
      );
    },
  };
}
