'use client';

import type { PrivacyErasure } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { oneOf, usePrivacyText } from './use-privacy-text';

/** The records and reasons said another way to the person themselves. */
const TO_THEM = ['shared_customer', 'privacy_requests', 'consents'] as const;
const WHY_TO_THEM = ['may_be_others', 'consent_proof'] as const;

/**
 * What the answer to an erasure starts with, as said to the person: that their records are erased,
 * and each kind of record kept with why. What does not fit is told as a sentence, never cut short.
 * Last, for a customer's person and for staff alike, where a name may still stand: the words the
 * case itself shows (`erasure.notSearched`). `askDays`: how long a question to the assistant is kept.
 */
export function useAnswerDraft() {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  return (erasure: PrivacyErasure, max: number, askDays: number): string => {
    const nothing = Object.values(erasure.erased).every((n) => n === 0);
    const head = [t(nothing ? 'answerDraft.nothing' : 'answerDraft.erased')];
    // What may be somebody else's comes first: it is the one thing the person can still answer.
    const kept = erasure.kept.toSorted(
      (a, b) => Number(b.reason === 'may_be_others') - Number(a.reason === 'may_be_others'),
    );
    const lines = kept.map((k) =>
      t('answerDraft.line', {
        record: oneOf(TO_THEM, k.record)
          ? t(`answerDraft.records.${k.record}`)
          : text.kept(k.record, k.reason),
        why: oneOf(WHY_TO_THEM, k.reason) ? t(`answerDraft.why.${k.reason}`) : text.why(k.reason),
      }),
    );
    const last = t('erasure.notSearched', { days: askDays });
    if (lines.length === 0) return [...head, last].join('\n');
    head.push(t('answerDraft.kept'));
    const more = t('answerDraft.more');
    const fits = (n: number) =>
      [...head, ...lines.slice(0, n), ...(n < lines.length ? [more] : []), last].join('\n');
    let n = lines.length;
    while (n > 0 && fits(n).length > max) n -= 1;
    return fits(n);
  };
}
