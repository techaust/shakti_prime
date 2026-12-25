'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { visitBookedCheck } from '../../actions/schedule';
import { CustomerToldSentence, ToldLine } from '../projects/customer-told';

/**
 * Whether the customer is told on WhatsApp of a visit booked or moved now, or is to be called: said
 * before it is saved, as the question before a cancel says it. When it cannot be read, whoever books
 * gets a notice if the customer is not told.
 */
export function BookedToldLine({ entityId, projectId }: { entityId: number; projectId: string }) {
  const t = useTranslations('schedule.form');
  const read = useCallback(() => visitBookedCheck({ entityId, projectId }), [entityId, projectId]);
  return (
    <ToldLine read={read}>
      {(told) =>
        // A template not chosen and one WhatsApp has not approved are the same to whoever books.
        told === 'not_mapped' || told === 'held' ? (
          t('notMapped')
        ) : (
          <CustomerToldSentence told={told} />
        )
      }
    </ToldLine>
  );
}
