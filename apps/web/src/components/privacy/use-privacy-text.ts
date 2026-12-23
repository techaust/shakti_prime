'use client';

import type { PrivacyErasure, PrivacyItemChoice, PrivacyItemKind } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { wordsOf } from '../../screens/words';
import {
  PRIVACY_KEPT_REASONS,
  PRIVACY_KEPT_RECORDS,
  PRIVACY_REQUEST_KINDS,
  PRIVACY_REQUEST_STATES,
  PRIVACY_SUBJECT_KINDS,
  SITE_TYPES,
  TASK_KINDS,
} from '../../screens/contract-values';
import { DOCUMENT_KINDS } from '../../screens/document-values';

function oneOf<T extends string>(values: readonly T[], value: string): value is T {
  return (values as readonly string[]).includes(value);
}

/** The words of a case's kind, person, state, and an erasure's kept records and reasons. */
export function usePrivacyText() {
  const t = useTranslations('privacy');
  const tasks = useTranslations('customers.tasks.kind');
  const papers = useTranslations('documents.kind');
  const sites = useTranslations('leads.siteType');
  const choices = useTranslations('activity.values.privacyItemChoice');
  return {
    kind: (k: string) => (oneOf(PRIVACY_REQUEST_KINDS, k) ? t(`kinds.${k}`) : wordsOf(k)),
    subject: (k: string) => (oneOf(PRIVACY_SUBJECT_KINDS, k) ? t(`subjects.${k}`) : wordsOf(k)),
    state: (s: string) => (oneOf(PRIVACY_REQUEST_STATES, s) ? t(`states.${s}`) : wordsOf(s)),
    kept: (r: string) => (oneOf(PRIVACY_KEPT_RECORDS, r) ? t(`kept.${r}`) : wordsOf(r)),
    why: (r: string) => (oneOf(PRIVACY_KEPT_REASONS, r) ? t(`why.${r}`) : wordsOf(r)),
    choice: (c: PrivacyItemChoice) => choices(c),
    /** What kind of paper, task, site or call a record to choose about is, when it says so. */
    itemDetail: (kind: PrivacyItemKind, detail: string | null): string | undefined => {
      if (detail === null) return undefined;
      if (kind === 'task' && oneOf(TASK_KINDS, detail)) return tasks(detail);
      if (kind === 'document' && oneOf(DOCUMENT_KINDS, detail)) return papers(detail);
      if (kind === 'site' && oneOf(SITE_TYPES, detail)) return sites(detail);
      if (kind === 'call') return detail === 'inbound' ? t('choices.callIn') : t('choices.callOut');
      return undefined;
    },
  };
}

/** The records and reasons said another way to the person themselves. */
const TO_THEM = ['shared_customer', 'privacy_requests', 'consents'] as const;
const WHY_TO_THEM = ['may_be_others', 'consent_proof'] as const;

/**
 * What the answer to an erasure starts with, as said to the person: that their records are erased,
 * and each kind of record kept with why. What does not fit is told as a sentence, never cut short.
 */
export function useAnswerDraft() {
  const t = useTranslations('privacy');
  const text = usePrivacyText();
  return (erasure: PrivacyErasure, max: number): string => {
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
          : text.kept(k.record),
        why: oneOf(WHY_TO_THEM, k.reason) ? t(`answerDraft.why.${k.reason}`) : text.why(k.reason),
      }),
    );
    if (lines.length === 0) return head.join('\n');
    head.push(t('answerDraft.kept'));
    const more = t('answerDraft.more');
    const fits = (n: number) =>
      [...head, ...lines.slice(0, n), ...(n < lines.length ? [more] : [])].join('\n');
    let n = lines.length;
    while (n > 0 && fits(n).length > max) n -= 1;
    return fits(n);
  };
}
