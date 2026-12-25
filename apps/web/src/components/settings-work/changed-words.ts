'use client';

import type { ChangedMeanwhile, ChangedThing } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { namesOf } from '../../screens/settings-words';

/** What was changed, each with a sentence of its own under `settingsWork.changed.setting`. */
export type ChangedSetting =
  | 'pipeline'
  | 'callResults'
  | 'score'
  | 'steps'
  | 'checklist'
  | 'paper'
  | 'paperOrder'
  | 'source'
  | 'partner';

/** More names than this are counted, so that a list made anew does not fill the page. */
const NAMES = 6;

/**
 * The sentences for a save that was refused since another person changed the setting while it was
 * open here: who did, what is different, and what to do. `fieldName` has the words for what has no
 * name of its own (a paper's rule, what a score looks at).
 */
export function useChangedWords(fieldName: (field: string) => string = (field) => field) {
  const t = useTranslations('settingsWork.changed');
  return ({ by, self, things }: ChangedMeanwhile, setting: ChangedSetting): string => {
    const who = [...by, ...(self ? [by.length === 0 ? t('you') : t('andYou')] : [])];
    const names = (how: ChangedThing['how']) => {
      const all = things
        .filter((thing) => thing.how === how)
        .map(({ name, field }) => name ?? (field === undefined ? '' : fieldName(field)));
      return all.length > NAMES
        ? [...all.slice(0, NAMES), t('more', { count: all.length - NAMES })]
        : all;
    };
    const parts = (['changed', 'added', 'removed'] as const).flatMap((how) => {
      const found = names(how);
      return found.length === 0 ? [] : [t(how, { names: namesOf(found) })];
    });
    return [
      t(`setting.${setting}`, { who: who.length === 0 ? t('someone') : namesOf(who) }),
      ...parts,
      ...(things.some((thing) => thing.how === 'order') ? [t('order')] : []),
      t(setting === 'paperOrder' ? 'moveNext' : 'next'),
    ].join(' ');
  };
}
