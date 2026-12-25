import type { ProjectBoardRowDto } from '@shakti/contracts';
import { Button, type ButtonProps } from '@shakti/ui';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ProjectView } from '../../screens/project-list';
import type { ProjectMove } from '../../screens/project-page';
import {
  documentQueueHref,
  projectFormHref,
  projectHref,
  type ProjectTab,
} from '../../screens/projects';
import { bookVisitHref, visitDayHref } from '../../screens/visit-links';
import { AskPapers } from './ask-papers';
import { ResumeProject } from './resume-project';
import { StepAct } from './step-act';
import { useBandWords } from './use-band-words';
import { useWaitingWords } from './use-waiting-words';

type Wait = ProjectBoardRowDto['waiting'];

/** What went wrong and has to be put right, before it can go on. */
const WENT_WRONG: ReadonlySet<Wait['kind']> = new Set(['approval_returned', 'check_returned']);

/** The band's actions that are the move itself, which the Steps tab then does not repeat. */
const MOVES: ReadonlySet<Wait['action']> = new Set(['start_flow', 'complete', 'record_subsidy']);

export const bandHoldsMove = (row: ProjectBoardRowDto | null | undefined): boolean =>
  row !== null && row !== undefined && MOVES.has(row.waiting.action);

/**
 * What the project waits for, by the one rule of the lists, with the one button that answers it
 * (docs/runs/phase7/vs-projects.md, point 8). A person who may not do it reads who does.
 */
export function ProjectBand({
  row,
  name,
  move,
  tab,
  from,
}: {
  row: ProjectBoardRowDto;
  /** The customer and village, as the page names the project. */
  name: string;
  move: ProjectMove | undefined;
  /** The open tab, whose own button is not repeated here. */
  tab: ProjectTab;
  from: ProjectView | undefined;
}) {
  const words = useBandWords();
  const { waiting } = row;
  return (
    <WaitBand
      tone={
        WENT_WRONG.has(waiting.kind)
          ? 'failed'
          : waiting.action !== null && waiting.turn !== 'others'
            ? 'you'
            : 'others'
      }
      title={words.title(row)}
      detail={<span data-dynamic>{words.detail(row)}</span>}
      who={words.who(row)}
      action={<BandAction row={row} name={name} move={move} tab={tab} from={from} />}
    />
  );
}

function BandAction({ row, name, move, tab, from }: Parameters<typeof ProjectBand>[0]): ReactNode {
  const t = useTranslations('projects.waiting.button');
  const words = useWaitingWords();
  const { waiting, entityId, id } = row;
  const project = { entityId, id, name };
  const link = (href: Route, label: string, variant?: ButtonProps['variant']) => (
    <Button asChild {...(variant === undefined ? {} : { variant })}>
      <Link href={href}>{label}</Link>
    </Button>
  );
  const check = (label: 'openCheck' | 'fillCheck' | 'lookAtCheck') =>
    tab === 'checks' ? null : link(projectHref(entityId, id, { tab: 'checks', from }), t(label));
  switch (waiting.action) {
    case null:
      return null;
    case 'resume':
      return <ResumeProject project={{ ...project, step: words.placeName(row) ?? '' }} />;
    case 'start_flow':
    case 'complete':
    case 'record_subsidy':
      return move === undefined ? null : <StepAct project={project} move={move} />;
    case 'put_right':
    case 'send':
      return link(projectFormHref(entityId, id, 'send', from), t(waiting.action));
    case 'open':
      return check(waiting.kind === 'check_to_fill' ? 'fillCheck' : 'openCheck');
    case 'sign_off':
      return check('lookAtCheck');
    case 'file_papers':
      return link(documentQueueHref(entityId), t('checkPapers'));
    case 'ask':
      return row.step.key === null ? null : (
        <AskPapers
          asked={{
            entityId,
            projectId: id,
            stepKey: row.step.key,
            customer: row.customerName,
            missing: waiting.papers,
          }}
        />
      );
    case 'file_missing':
      // The tab itself has a button beside each paper.
      return tab === 'papers'
        ? null
        : link(projectHref(entityId, id, { tab: 'papers', from }), t('file_missing'));
    case 'enter_load':
      return link(projectFormHref(entityId, id, 'details', from), t('enter_load'));
    case 'confirm_visit':
      return waiting.visit === null
        ? null
        : link(visitDayHref(entityId, waiting.visit.startsAt), t('confirmVisit'));
    case 'book_visit':
      return link(bookVisitHref(entityId, id), t('book_visit'));
    case 'record_answer':
      return link(projectFormHref(entityId, id, 'answer', from), t('record_answer'));
  }
}
