'use client';

import type { ProjectLeaversVisitsInput, VisitsAsRead, VisitsInTheWayDto } from '@shakti/contracts';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { readProjectLeaversVisits } from '../../actions/projects';
import { visitsSeen } from '../../screens/leaving';
import { useRefusal } from '../leaving/use-act';
import { useFactsAsked } from '../leaving/use-facts-asked';
import { VisitsAsked } from '../leaving/visits-asked';
import type { CommandFailure } from '../screens/use-command';

/**
 * Before people are taken off a project who are booked on a visit of it: the visits, and that each
 * stays theirs until somebody else has it (docs/runs/phase7/fu-booked-and-away.md).
 */
export function LeaversQuestion({
  names,
  input,
  first,
  plans,
  pending,
  failure,
  onClose,
  onConfirm,
}: {
  /** Whoever is taken off, as one phrase. */
  names: string;
  input: ProjectLeaversVisitsInput;
  /** The visits as they stood when the form was saved. */
  first: VisitsInTheWayDto;
  plans: boolean;
  pending: boolean;
  failure: CommandFailure | undefined;
  onClose: () => void;
  onConfirm: (seen: VisitsAsRead) => void;
}) {
  const t = useTranslations('projects.people.question');
  const common = useTranslations('common');
  const refusal = useRefusal(failure);
  const { facts, coming, unread } = useFactsAsked(readProjectLeaversVisits, input, failure, first);
  return (
    <Question
      open
      onOpenChange={onClose}
      title={t('title', { names })}
      detail={
        <VisitsAsked of="project" visits={facts} coming={coming} unread={unread} plans={plans} />
      }
      confirmLabel={t('confirm')}
      keepLabel={t('keep')}
      pending={pending}
      error={refusal}
      failed={common('openFailed')}
      onConfirm={() => {
        onConfirm(visitsSeen(facts));
      }}
    />
  );
}
