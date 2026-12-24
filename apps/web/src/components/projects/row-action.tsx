'use client';

import type { ProjectBoardRowDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { ProjectView } from '../../screens/project-list';
import { documentQueueHref, projectFormHref, projectHref } from '../../screens/projects';
import { bookVisitHref, visitDayHref } from '../../screens/visit-links';
import type { WaitingWords } from './use-waiting-words';

// The question and its command come beside the list, not before it is shown.
const AskPapers = dynamic(() => import('./ask-papers').then((m) => m.AskPapers));

/** Where a line's button leads, for the actions that have a page of their own. */
function actionHref(row: ProjectBoardRowDto, from: ProjectView): Route | undefined {
  const { waiting, entityId, id } = row;
  switch (waiting.action) {
    case 'put_right':
    case 'send':
      return projectFormHref(entityId, id, 'send', from);
    case 'open':
    case 'sign_off':
      return projectHref(entityId, id, { tab: 'checks', from });
    case 'file_papers':
      return documentQueueHref(entityId);
    case 'file_missing':
      return projectHref(entityId, id, { tab: 'papers', from });
    case 'enter_load':
      return projectFormHref(entityId, id, 'details', from);
    case 'confirm_visit':
      return waiting.visit === null ? undefined : visitDayHref(entityId, waiting.visit.startsAt);
    case 'book_visit':
      return bookVisitHref(entityId, id);
    case 'start_flow':
    case 'complete':
      return projectHref(entityId, id, { from });
    // The project's own page has these two: the answer is not a line's to record.
    default:
      return undefined;
  }
}

/**
 * The one button of a line, for what the project waits for: nothing for somebody else's turn, or
 * for what the reader may not do. It is named for a screen reader with the project it acts on.
 */
export function RowAction({
  row,
  name,
  from,
  words,
}: {
  row: ProjectBoardRowDto;
  /** The customer and village, as the line names the project. */
  name: string;
  from: ProjectView;
  words: WaitingWords;
}) {
  const t = useTranslations('projects.waiting.button');
  const { waiting, step } = row;
  if (waiting.action === null) return null;
  if (waiting.action === 'ask') {
    return step.key === null ? null : (
      <AskPapers
        size="sm"
        variant="secondary"
        label={t('named', { action: t('ask'), name })}
        asked={{
          entityId: row.entityId,
          projectId: row.id,
          stepKey: step.key,
          customer: row.customerName,
          ...words.askWords(row),
        }}
      />
    );
  }
  const href = actionHref(row, from);
  if (href === undefined) return null;
  const action = t(waiting.action === 'start_flow' ? 'open' : waiting.action);
  return (
    <Button asChild size="sm" variant="secondary">
      <Link href={href} aria-label={t('named', { action, name })}>
        {action}
      </Link>
    </Button>
  );
}
