'use client';

import type { CmcRegisterLineDto, ListContractsInput } from '@shakti/contracts';
import { CardList, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { loadContracts } from '../../actions/project-board';
import { formatDate } from '../../screens/format';
import { CMC_STATE_TONE, cmcRenewable } from '../../screens/handover';
import { daysBetween } from '../../screens/ist';
import { projectHref } from '../../screens/projects';
import { LoadMore } from './load-more';
import { ProjectName, useProjectName } from './project-name';
import { RenewContract } from './renew-contract';
import { useMoreRows } from './use-more-rows';

/** Maintenance contracts, the soonest end first, each renewed here once it is due or has ended. */
export function ContractsList({
  first,
  cursor,
  read,
  today,
  canRenew,
  companies,
}: {
  first: readonly CmcRegisterLineDto[];
  cursor: string | null;
  read: ListContractsInput;
  /** Today in India, which the ends are counted from. */
  today: string;
  /** `projects.write` for the company. */
  canRenew: boolean;
  companies: Readonly<Record<number, string>> | undefined;
}) {
  const t = useTranslations('projects.contractsView');
  const words = useTranslations('projects');
  const nameOf = useProjectName();
  const list = useMoreRows({ rows: first, cursor }, async (after) => {
    const page = await loadContracts({ ...read, cursor: after });
    return page.ok
      ? { ok: true, data: { rows: page.data.items, cursor: page.data.nextCursor } }
      : page;
  });
  const named = (line: CmcRegisterLineDto) => ({
    projectNo: line.projectNo,
    customerName: line.customerName === '' ? null : line.customerName,
    village: line.village,
  });
  const titled = (line: CmcRegisterLineDto) => (
    <ProjectName
      project={named(line)}
      href={projectHref(line.entityId, line.projectId, { tab: 'handover', from: 'contracts' })}
      company={companies?.[line.entityId]}
    />
  );
  const state = (line: CmcRegisterLineDto) => (
    <StatusBadge tone={CMC_STATE_TONE[line.state]}>
      {words(`handover.cmc.states.${line.state}`)}
    </StatusBadge>
  );
  const ends = (line: CmcRegisterLineDto) => {
    const days = daysBetween(today, line.endsOn);
    return (
      <span data-dynamic>
        {formatDate(line.endsOn)}
        {line.state === 'renewed' ? null : (
          <span className="text-text-muted text-body-dense block">
            {days < 0 ? t('endedAgo', { count: -days }) : t('endsIn', { count: days })}
          </span>
        )}
      </span>
    );
  };
  const renew = (line: CmcRegisterLineDto) =>
    canRenew && cmcRenewable(line.state) ? (
      <RenewContract
        size="sm"
        variant="secondary"
        contract={line}
        name={nameOf(named(line))}
        label={t('renewFor', { name: nameOf(named(line)) })}
      />
    ) : null;
  const columns: PlainTableColumn<CmcRegisterLineDto>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: titled,
    },
    {
      id: 'state',
      header: t('columns.state'),
      cell: state,
    },
    {
      id: 'ends',
      header: t('columns.ends'),
      numeric: true,
      cell: ends,
    },
    {
      id: 'reminder',
      header: t('columns.reminder'),
      numeric: true,
      cell: (line) =>
        line.nextReminderOn === null ? (
          <span className="text-text-muted">{words('cmc.noReminder')}</span>
        ) : (
          <span data-dynamic>{formatDate(line.nextReminderOn)}</span>
        ),
    },
  ];
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-md:hidden">
        <PlainTable
          caption={words('list.caption.contracts')}
          columns={columns}
          rows={list.rows}
          rowKey={(line) => line.id}
          {...(canRenew
            ? {
                actions: {
                  label: words('list.columns.action'),
                  cell: (line: CmcRegisterLineDto) => (
                    <span className="inline-block min-w-20">{renew(line)}</span>
                  ),
                },
              }
            : {})}
        />
      </div>
      <CardList
        label={words('list.caption.contracts')}
        items={list.rows.map((line) => ({
          key: line.id,
          title: titled(line),
          fields: [
            {
              id: 'ends',
              label: t('columns.ends'),
              labelHidden: true,
              value: ends(line),
            },
            {
              id: 'state',
              label: t('columns.state'),
              labelHidden: true,
              place: 'end',
              value: state(line),
            },
          ],
          actions: renew(line),
        }))}
      />
      <LoadMore list={list} />
    </div>
  );
}
