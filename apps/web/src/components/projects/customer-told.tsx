'use client';

import type { VisitCancelAnswer } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { visitCancelCheck } from '../../actions/schedule';
import { settle } from '../screens/settle';

/** What the line can say: the queue's own answer, that it is being read, or that it could not be. */
export type CustomerTold = VisitCancelAnswer | 'reading' | 'unknown';

/** Whether the customer of a cancelled visit is told on WhatsApp, or is to be called. */
export function CustomerToldSentence({ told }: { told: CustomerTold }) {
  const t = useTranslations('projects.customerTold');
  // A template not chosen and one WhatsApp has not approved are the same to whoever cancels.
  return t(told === 'held' ? 'not_mapped' : told);
}

/**
 * The line of a question that cancels a confirmed visit still to come, read when the question
 * opens. It never holds the answer back: while it is read, and when it cannot be, the visit can be
 * cancelled all the same, and whoever cancels gets a notice when the customer is not told. So it
 * is read outside `useQuery()`, whose transition keeps every other one of the page pending until
 * the slowest has its answer. A reader hears the answer when it comes.
 */
export function CustomerToldLine({
  entityId,
  projectId,
  slotId = null,
}: {
  entityId: number;
  projectId: string;
  /** The visit about to be cancelled; none when the project ends with its visits. */
  slotId?: string | null;
}) {
  const [told, setTold] = useState<CustomerTold>('reading');
  useEffect(() => {
    let gone = false;
    void settle(() => visitCancelCheck({ entityId, projectId, slotId })).then((result) => {
      if (!gone) setTold(result.ok ? result.data.answer : 'unknown');
    });
    return () => {
      gone = true;
    };
  }, [entityId, projectId, slotId]);
  return (
    <p role="status" className="text-sm">
      <CustomerToldSentence told={told} />
    </p>
  );
}
