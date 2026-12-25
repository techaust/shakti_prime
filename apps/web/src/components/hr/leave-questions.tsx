'use client';

import { Button } from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { approveLeave, readLeaveVisits, rejectLeave } from '../../actions/hr';
import { visitsSeen } from '../../screens/leaving';
import { useAsking } from '../finance/use-asking';
import { useFactsAsked } from '../leaving/use-facts-asked';
import { VisitsAsked } from '../leaving/visits-asked';

/** The longest note an answer to leave takes. */
const NOTE_MAX = 500;

/**
 * Approve leave (`hr.leave.approve`), on its row or on its page: it asks first, saying what is then
 * left and which visits stand in the days, and takes a note for the person.
 */
export function ApproveLeave({
  id,
  person,
  days,
  detail,
  plans,
  to,
}: {
  id: string;
  person: string;
  days: number;
  /** What the question says, worded by the server. */
  detail: string;
  /** The reader plans visits, and so may give them to somebody else. */
  plans: boolean;
  /** Where the page goes after; a row stays in its list. */
  to?: Route;
}) {
  const t = useTranslations('leaveToDecide.approve');
  const common = useTranslations('common');
  const { ask, run, question, failure } = useAsking(approveLeave);
  const visits = useFactsAsked(readLeaveVisits, question.open ? { id } : undefined, failure);
  const onRow = to === undefined;
  return (
    <>
      <Button
        {...(onRow ? { size: 'sm', variant: 'secondary' } : {})}
        aria-label={onRow ? t('openLabel', { person }) : undefined}
        onClick={ask}
      >
        {onRow ? t('open') : t('openDays', { count: days })}
      </Button>
      <Question
        {...question}
        title={t('question', { count: days, person })}
        detail={
          <>
            <span className="block">{detail}</span>
            <VisitsAsked
              of="leave"
              visits={visits.facts}
              coming={visits.coming}
              unread={visits.unread}
              plans={plans}
            />
          </>
        }
        confirmLabel={t('confirm')}
        keepLabel={common('notNow')}
        reason={{
          label: t('note'),
          helper: t('noteHelper'),
          required: false,
          maxLength: NOTE_MAX,
          missingText: t('noteMissing'),
        }}
        onConfirm={(note) => {
          run(
            { id, note: note === '' ? null : note, seen: visitsSeen(visits.facts) },
            () => t('done'),
            to,
          );
        }}
      />
    </>
  );
}

/** Turn down leave (`hr.leave.reject`), with the reason the person reads. */
export function TurnDownLeave({ id, person, to }: { id: string; person: string; to: Route }) {
  const t = useTranslations('leaveToDecide.turnDown');
  const { ask, run, question } = useAsking(rejectLeave);
  return (
    <>
      <Button variant="secondary" onClick={ask}>
        {t('open')}
      </Button>
      <Question
        {...question}
        serious
        title={t('question', { person })}
        detail={t('detail')}
        confirmLabel={t('confirm')}
        keepLabel={t('keep')}
        reason={{
          label: t('reason'),
          helper: t('reasonHelper'),
          required: true,
          maxLength: NOTE_MAX,
          missingText: t('reasonMissing'),
        }}
        onConfirm={(note) => {
          run({ id, note }, () => t('done'), to);
        }}
      />
    </>
  );
}
