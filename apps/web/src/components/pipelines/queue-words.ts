'use client';

import { useTranslations } from 'next-intl';
import type { QueueChange, QueueMove } from '../../screens/caller-queue';
import { namesOf } from '../../screens/settings-words';

/**
 * What saving the pipeline does to the callers' queue, a sentence for each thing: said at the
 * Qualified row as soon as it is so, and again in the question before the save.
 */
export function useQueueWords() {
  const t = useTranslations('pipelineSettings.queue');
  const side = (which: 'leaves' | 'joins', { stages, leads }: QueueMove) => {
    const names = namesOf(stages);
    if (leads !== null) return t(which, { stages: names, count: leads });
    return t(which === 'leaves' ? 'leavesUnknown' : 'joinsUnknown', { stages: names });
  };
  return ({ leaves, joins, newLeads }: QueueChange): string[] => [
    ...(leaves === undefined ? [] : [side('leaves', leaves)]),
    ...(joins === undefined ? [] : [side('joins', joins)]),
    ...(newLeads === undefined ? [] : [t(newLeads === 'lost' ? 'newLost' : 'newBack')]),
  ];
}
