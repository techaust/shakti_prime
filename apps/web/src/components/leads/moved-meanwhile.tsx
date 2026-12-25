'use client';

import { ChangedFacts } from '@shakti/ui/changed-facts';
import { useTranslations } from 'next-intl';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

/**
 * A card that was dropped on a stage after a colleague had moved the lead: where it stood on the
 * board, and where it stands now, which is where the board shows it from then on. The board fetches
 * this with the first such answer.
 */
export function MovedMeanwhile({
  name,
  stageId,
  stageNames,
  failure,
}: {
  name: string;
  /** The stage the card was dragged from. */
  stageId: string;
  stageNames: ReadonlyMap<string, string>;
  failure: CommandFailure;
}) {
  const t = useTranslations('leadBoard.moveDialog');
  const { changed } = useAsRead({ stageId }, failure, {
    stageId: {
      label: t('stageOf', { name }),
      show: (id) => stageNames.get(id) ?? t('otherStage'),
    },
  });
  return changed === undefined ? null : <ChangedFacts {...changed} />;
}
