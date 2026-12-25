'use client';

import type { ContractorsDto, CostLineDto, ProjectCostsDto } from '@shakti/contracts';
import { Button, StatusBadge } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { reverseCostLine } from '../../actions/project-qc';
import { formatDate, formatRupees } from '../../screens/format';
import { quantityShown } from '../../screens/project-qc';
import { ActButton } from './act-question';

// The form loads when a charge is added.
const ChargeForm = dynamic(() => import('./charge-form').then((m) => m.ChargeForm));

/**
 * The project's own charges on the Costs tab (docs/03-roadmap-appendix/phase4.md §7.3, PRD
 * PRJ-05), for a holder of `finance.cost.read` alone: labour, contractors and other direct costs,
 * the newest first, with the total of every charge as the database added it up. A holder of
 * `projects.cost.write` adds one, or reverses one after a question; none is ever changed.
 */
export function CostsTab({
  entityId,
  projectId,
  costs,
  contractors,
  canWrite,
}: {
  entityId: number;
  projectId: string;
  costs: ProjectCostsDto;
  contractors: ContractorsDto['contractors'];
  canWrite: boolean;
}) {
  const t = useTranslations('projects.costs');
  const [adding, setAdding] = useState(false);
  const names = Object.fromEntries(costs.people.map((person) => [person.id, person.name]));
  const nameOf = (line: CostLineDto) =>
    line.vendorName === null
      ? t(`kinds.${line.kind}`)
      : t('kindOf', { kind: t(`kinds.${line.kind}`), name: line.vendorName });

  const columns: PlainTableColumn<CostLineDto>[] = [
    {
      id: 'kind',
      header: t('columns.kind'),
      primary: true,
      cell: (line) => (
        <span className="flex min-w-0 flex-col items-start gap-1 break-words">
          <span className="font-medium">{nameOf(line)}</span>
          {line.note === null ? null : (
            <span className="text-text-muted text-body-dense font-normal">{line.note}</span>
          )}
          {line.reversesId === null ? null : (
            <span className="text-text-muted text-body-dense font-normal">{t('reversal')}</span>
          )}
          {line.reversedById === null ? null : (
            <StatusBadge tone="neutral">{t('reversed')}</StatusBadge>
          )}
        </span>
      ),
    },
    {
      id: 'date',
      header: t('columns.date'),
      cell: (line) => (
        <span data-dynamic>
          {formatDate(line.createdAt)}
          <span className="text-text-muted text-body-dense block">
            {names[line.createdBy] ?? ''}
          </span>
        </span>
      ),
    },
    {
      id: 'quantity',
      header: t('columns.quantity'),
      align: 'end',
      numeric: true,
      cell: (line) => quantityShown(line.quantity),
    },
    {
      id: 'rate',
      header: t('columns.rate'),
      align: 'end',
      numeric: true,
      cell: (line) => formatRupees(line.rate),
    },
    {
      id: 'amount',
      header: t('columns.amount'),
      align: 'end',
      numeric: true,
      cell: (line) => <span className="font-medium">{formatRupees(line.amount)}</span>,
    },
  ];

  return (
    <Section title={t('title')} note={costs.lineCount}>
      <div className="flex min-w-0 flex-col items-stretch gap-4">
        {canWrite && !adding ? (
          <div>
            <Button
              variant="secondary"
              onClick={() => {
                setAdding(true);
              }}
            >
              {t('addCharge')}
            </Button>
          </div>
        ) : null}
        {adding ? (
          <ChargeForm
            entityId={entityId}
            projectId={projectId}
            contractors={contractors}
            onDone={() => {
              setAdding(false);
            }}
          />
        ) : null}
        {costs.lines.length === 0 ? (
          <p className="text-text-muted">{t('empty')}</p>
        ) : (
          <PlainTable
            caption={t('caption')}
            columns={columns}
            rows={costs.lines}
            rowKey={(line) => line.id}
            {...(canWrite
              ? {
                  actions: {
                    label: t('reverse'),
                    cell: (line: CostLineDto) => (
                      <span className="inline-block min-w-20">
                        {line.reversesId === null && line.reversedById === null ? (
                          <ActButton
                            size="sm"
                            variant="secondary"
                            label={t('reverseNamed', {
                              charge: nameOf(line),
                              amount: formatRupees(line.amount),
                            })}
                            action={reverseCostLine}
                            input={(reason) => ({
                              entityId,
                              lineId: line.id,
                              note: reason === '' ? null : reason,
                            })}
                            title={t('reverseTitle')}
                            detail={t('reverseIntro', {
                              charge: nameOf(line),
                              amount: formatRupees(line.amount),
                            })}
                            reason={{
                              label: t('reverseNote'),
                              required: false,
                              maxLength: 300,
                              missingText: '',
                            }}
                            serious
                            confirmLabel={t('reverseCharge')}
                            done={t('reversedToast')}
                          >
                            {t('reverse')}
                          </ActButton>
                        ) : null}
                      </span>
                    ),
                  },
                }
              : {})}
          />
        )}
        {costs.lineCount > costs.lines.length ? (
          <p className="text-text-muted" data-dynamic>
            {t('cut', { shown: costs.lines.length, count: costs.lineCount })}
          </p>
        ) : null}
        <p className="font-semibold tabular-nums" data-dynamic>
          {t('total', { amount: formatRupees(costs.total) })}
        </p>
      </div>
    </Section>
  );
}
