'use client';

import type { QueueItemDto, ScheduleQueueDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { formatDateTime } from '../../screens/format';
import { projectHref } from '../../screens/projects';
import { useVisitStepName } from './use-visit-step-name';

/**
 * The steps waiting for a visit (docs/03-roadmap-appendix/phase4.md §7.2): each project in
 * progress whose current step, or subsidy stage with work at the site, has no visit proposed or
 * booked, longest unchanged first. Book a
 * visit opens the visit form for that step.
 */
export function QueuePanel({
  entityId,
  queue,
  onBook,
}: {
  entityId: number;
  queue: ScheduleQueueDto;
  onBook: (item: QueueItemDto) => void;
}) {
  const t = useTranslations('schedule.queue');
  const stepName = useVisitStepName();
  if (queue.items.length === 0) {
    return <EmptyState message={t('empty')} />;
  }
  return (
    <div className="border-border overflow-x-auto rounded-md border">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">{t('caption')}</caption>
        <thead>
          <tr className="bg-surface-2">
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t('project')}
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t('step')}
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t('customer')}
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t('waiting')}
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              <span className="sr-only">{t('actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {queue.items.map((item) => (
            <tr key={item.projectId} className="border-border border-t">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                <Link
                  href={projectHref(entityId, item.projectId)}
                  className="text-accent-text font-medium tabular-nums hover:underline"
                >
                  {item.projectNo}
                </Link>
              </th>
              <td className="px-3 py-2">{stepName(item)}</td>
              <td className="px-3 py-2">
                <span className="flex flex-col">
                  <span>{item.customerName ?? t('noCustomer')}</span>
                  {item.village === null ? null : (
                    <span className="text-text-muted text-xs">{item.village}</span>
                  )}
                </span>
              </td>
              <td className="px-3 py-2">
                <time dateTime={item.waitingSince}>{formatDateTime(item.waitingSince)}</time>
              </td>
              <td className="px-3 py-2 text-right">
                <Button
                  variant="secondary"
                  aria-label={t('bookLabel', { projectNo: item.projectNo })}
                  onClick={() => {
                    onBook(item);
                  }}
                >
                  {t('bookVisit')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
