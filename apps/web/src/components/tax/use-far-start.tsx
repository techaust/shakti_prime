'use client';

import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { formatDate } from '../../screens/format';
import { startsFarAhead } from '../../screens/tax';

/** What is saved, of which only the first day matters here. */
type Dated = { effectiveFrom: string } & Readonly<Record<string, unknown>>;

/**
 * Asks before a rate or a split is saved whose first day is more than a year ahead: a year typed
 * wrong, such as 2926, would leave everybody waiting for it. The answer runs what was asked.
 */
export function useFarStart<O>(
  today: string,
  run: (input: Dated, onDone: (saved: O) => void) => void,
): { ask: (input: Dated, onDone: (saved: O) => void) => void; question: ReactNode } {
  const t = useTranslations('taxSettings.farStart');
  const common = useTranslations('common');
  const [asked, setAsked] = useState<{ input: Dated; onDone: (saved: O) => void } | undefined>();
  return {
    ask: (input, onDone) => {
      if (startsFarAhead(input.effectiveFrom, today)) setAsked({ input, onDone });
      else run(input, onDone);
    },
    question:
      asked === undefined ? null : (
        <Question
          open
          onOpenChange={(open) => {
            if (!open) setAsked(undefined);
          }}
          title={t('title', { date: formatDate(asked.input.effectiveFrom) })}
          detail={t('detail')}
          confirmLabel={t('confirm')}
          keepLabel={t('keep')}
          onConfirm={() => {
            setAsked(undefined);
            run(asked.input, asked.onDone);
          }}
          failed={common('openFailed')}
        />
      ),
  };
}
