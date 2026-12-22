'use client';

import type { CmcRegisterLineDto, CmcRegisterPageDto, CmcState } from '@shakti/contracts';
import { Button, CardList, StatusBadge, toast } from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listCmcRegister } from '../../actions/project-handover';
import { formatDate } from '../../screens/format';
import { CMC_STATE_TONE, cmcRenewable } from '../../screens/handover';
import { projectHref } from '../../screens/projects';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { CmcRenewDialog } from './cmc-renew-dialog';

/**
 * The CMC register's list (docs/03-roadmap-appendix/phase4.md §9.1, PRD PRJ-07): one company's
 * maintenance contracts in one state, the soonest end first, fifty at a time, each with its
 * project, customer, village, dates, state and next reminder; Renew on a contract due or ended,
 * for a holder of `projects.write` for the company.
 */
export function CmcRegister({
  entityId,
  state,
  initial,
  canRenew,
}: {
  entityId: number;
  state: CmcState;
  initial: CmcRegisterPageDto;
  canRenew: boolean;
}) {
  const t = useTranslations('projects.cmc');
  const states = useTranslations('projects.handover.cmc.states');
  const router = useRouter();
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [renewing, setRenewing] = useState<CmcRegisterLineDto | undefined>();
  const more = useQuery<CmcRegisterPageDto>();

  if (items.length === 0) return <p className="text-text-muted">{t('empty')}</p>;

  const renewButton = (line: CmcRegisterLineDto) =>
    canRenew && cmcRenewable(line.state) ? (
      <Button
        size="sm"
        variant="secondary"
        aria-label={`${t('renewButton')} ${line.projectNo}`}
        onClick={() => {
          setRenewing(line);
        }}
      >
        {t('renewButton')}
      </Button>
    ) : null;
  const projectLink = (line: CmcRegisterLineDto) => (
    <Link
      href={`${projectHref(entityId, line.projectId)}?tab=handover` as Route}
      className="text-accent-text hover:underline"
    >
      {line.projectNo}
    </Link>
  );
  const customer = (line: CmcRegisterLineDto) =>
    line.customerName === '' ? t('noCustomer') : line.customerName;
  const reminder = (line: CmcRegisterLineDto) =>
    line.nextReminderOn === null ? (
      t('noReminder')
    ) : (
      <span data-dynamic>{formatDate(line.nextReminderOn)}</span>
    );
  const badge = (line: CmcRegisterLineDto) => (
    <StatusBadge tone={CMC_STATE_TONE[line.state]}>{states(line.state)}</StatusBadge>
  );

  return (
    <div className="flex flex-col gap-3">
      {/* On a phone each contract is a card with Renew in view (docs/08-design-system.md §5). */}
      <CardList
        label={t('caption')}
        items={items.map((line) => {
          const action = renewButton(line);
          return {
            key: line.id,
            title: projectLink(line),
            fields: [
              { id: 'customer', label: t('columns.customer'), value: customer(line) },
              ...(line.village === null
                ? []
                : [{ id: 'village', label: t('columns.village'), value: line.village }]),
              {
                id: 'starts',
                label: t('columns.startsOn'),
                value: <span data-dynamic>{formatDate(line.startsOn)}</span>,
              },
              {
                id: 'ends',
                label: t('columns.endsOn'),
                value: <span data-dynamic>{formatDate(line.endsOn)}</span>,
              },
              { id: 'state', label: t('columns.state'), value: badge(line) },
              { id: 'reminder', label: t('columns.nextReminder'), value: reminder(line) },
            ],
            ...(action === null ? {} : { actions: action }),
          };
        })}
      />
      <div className="border-border bg-surface hidden overflow-x-auto rounded-lg border md:block">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t('caption')}</caption>
          <thead className="text-text-muted">
            <tr className="border-border border-b">
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.project')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.customer')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.startsOn')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.endsOn')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.state')}
              </th>
              <th scope="col" className="px-4 py-2 font-medium">
                {t('columns.nextReminder')}
              </th>
              {canRenew ? (
                <th scope="col" className="px-4 py-2 font-medium">
                  <span className="sr-only">{t('columns.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((line) => (
              <tr key={line.id} className="border-border border-b last:border-b-0">
                <th scope="row" className="px-4 py-2 font-medium">
                  {projectLink(line)}
                </th>
                <td className="px-4 py-2">
                  {customer(line)}
                  {line.village === null ? null : (
                    <span className="text-text-muted block">{line.village}</span>
                  )}
                </td>
                <td className="px-4 py-2" data-dynamic>
                  {formatDate(line.startsOn)}
                </td>
                <td className="px-4 py-2" data-dynamic>
                  {formatDate(line.endsOn)}
                </td>
                <td className="px-4 py-2">{badge(line)}</td>
                <td className="px-4 py-2">{reminder(line)}</td>
                {canRenew ? <td className="px-4 py-2">{renewButton(line)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cursor === null ? null : (
        <div>
          <Button
            variant="secondary"
            pending={more.pending}
            onClick={() => {
              more.load(
                () => listCmcRegister({ entityId, state, cursor }),
                (page) => {
                  setItems((now) => [...now, ...page.items]);
                  setCursor(page.nextCursor);
                },
              );
            }}
          >
            {t('loadMore')}
          </Button>
        </div>
      )}
      <FailureMessage failure={more.failure} />
      {renewing === undefined ? null : (
        <CmcRenewDialog
          entityId={entityId}
          cmcId={renewing.id}
          projectNo={renewing.projectNo}
          endsOn={renewing.endsOn}
          expired={renewing.state === 'expired'}
          onClose={() => {
            setRenewing(undefined);
          }}
          onDone={() => {
            setItems((now) => now.filter((line) => line.id !== renewing.id));
            setRenewing(undefined);
            toast.success(t('renewed'));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
