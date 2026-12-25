'use client';

import { Question } from '@shakti/ui/question';
import { keepDates } from '@shakti/ui/keep-dates';
import { useTranslations } from 'next-intl';
import { useRef, useState, type ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { startsFarAhead } from '../../screens/tax';

/** What is saved, of which only the first day matters here. */
type Dated = { effectiveFrom: string } & Readonly<Record<string, unknown>>;

/**
 * Asks before a rate or a split is saved whose first day has passed, or is more than a year ahead:
 * a year typed wrong, such as 2926, would leave everybody waiting for it. The answer runs what was
 * asked, or goes back to the box of the date (`dateBox`, its id) to change it.
 */
export function useStartQuestion<O>(
  today: string,
  dateBox: string,
  run: (input: Dated, onDone: (saved: O) => void) => void,
): { ask: (input: Dated, onDone: (saved: O) => void) => void; question: ReactNode } {
  const t = useTranslations('taxSettings.startQuestion');
  const common = useTranslations('common');
  const [asked, setAsked] = useState<{ input: Dated; onDone: (saved: O) => void } | undefined>();
  const saves = useRef(false);
  return {
    ask: (input, onDone) => {
      saves.current = false;
      if (input.effectiveFrom < today || startsFarAhead(input.effectiveFrom, today)) {
        setAsked({ input, onDone });
      } else run(input, onDone);
    },
    question:
      asked === undefined ? null : (
        <Question
          open
          onOpenChange={(open) => {
            if (!open) setAsked(undefined);
          }}
          title={keepDates(t('title', { date: formatDate(asked.input.effectiveFrom) }))}
          detail={t(asked.input.effectiveFrom < today ? 'past' : 'far')}
          confirmLabel={t('confirm')}
          keepLabel={t('keep')}
          focusAfter={() => (saves.current ? [] : [document.getElementById(dateBox)])}
          onConfirm={() => {
            saves.current = true;
            setAsked(undefined);
            run(asked.input, asked.onDone);
          }}
          failed={common('openFailed')}
        />
      ),
  };
}
