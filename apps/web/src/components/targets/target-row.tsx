'use client';

import type {
  PeriodGoneDto,
  TargetCellDto,
  TargetMetric,
  TargetsGridRowDto,
} from '@shakti/contracts';
import { Button, Input } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { LimitBar } from '@shakti/ui/limit-bar';
import { useTranslations } from 'next-intl';
import { memo, useState } from 'react';
import type { ErrorKey } from '../../i18n/types';
import { boxText, isChanged, type RowEdits } from '../../screens/target-edits';

/** Why a box was not saved: a sentence of `errors`, or that what is typed is no target. */
export type RefusedBoxes = Readonly<Partial<Record<TargetMetric, ErrorKey | 'wrong' | undefined>>>;

/** A box's id, by which a refused one takes the cursor. */
export const boxId = (rowId: string, metric: TargetMetric) => `target-${rowId}-${metric}`;

/**
 * One person or team of the grid: a box for each measure with what was done so far. On a phone the
 * measures stand under the name as a list, and those with no target wait behind "Add a target".
 */
export const TargetRow = memo(function TargetRow({
  row,
  under,
  gone,
  edits,
  refused,
  onType,
}: {
  row: TargetsGridRowDto;
  /** Under the name: how many people a team has, or a person's team. */
  under: string;
  /** How much of the period is gone, for the mark; null where nobody should be anywhere yet. */
  gone: PeriodGoneDto | null;
  edits: RowEdits | undefined;
  refused: RefusedBoxes | undefined;
  onType: (rowId: string, metric: TargetMetric, text: string) => void;
}) {
  const t = useTranslations('targets');
  const [open, setOpen] = useState(false);
  const shut = ({ metric, target }: TargetCellDto) =>
    !open && target === null && edits?.[metric] === undefined;
  const firstShut = row.cells.find(shut);
  return (
    <li className="border-border grid gap-x-5 gap-y-3 border-b py-3 md:grid-cols-[minmax(8rem,1fr)_repeat(4,minmax(0,1.25fr))]">
      <div className="min-w-0">
        <h2 className="text-body font-semibold break-words">{row.name}</h2>
        <p className="text-text-muted text-body-dense">{under}</p>
      </div>
      {row.cells.map((cell) => (
        <div key={cell.metric} className={shut(cell) ? 'max-md:hidden' : undefined}>
          <TargetBox
            row={row}
            cell={cell}
            gone={gone}
            text={edits?.[cell.metric]}
            refused={refused?.[cell.metric]}
            onType={onType}
          />
        </div>
      ))}
      {firstShut === undefined ? null : (
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('addFor', { name: row.name })}
          onClick={() => {
            setOpen(true);
            // Once the boxes are there: the cursor goes to the first of them.
            requestAnimationFrame(() => {
              document.getElementById(boxId(row.id, firstShut.metric))?.focus();
            });
          }}
          className="justify-self-start md:hidden"
        >
          <AddIcon aria-hidden />
          {t('add')}
        </Button>
      )}
    </li>
  );
});

function TargetBox({
  row,
  cell: { metric, target, actual, behind },
  gone,
  text,
  refused,
  onType,
}: {
  row: TargetsGridRowDto;
  cell: TargetCellDto;
  gone: PeriodGoneDto | null;
  text: string | undefined;
  refused: ErrorKey | 'wrong' | undefined;
  onType: (rowId: string, metric: TargetMetric, text: string) => void;
}) {
  const t = useTranslations('targets');
  const errors = useTranslations('errors');
  const id = boxId(row.id, metric);
  const changed = isChanged(text, target);
  const name = t(`metric.${metric}`);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_5rem] items-start gap-x-3 gap-y-1 md:grid-cols-[5rem_minmax(0,1fr)]">
      <span aria-hidden className="pt-2.5 md:hidden">
        {name}
      </span>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        aria-label={t('box', { name: row.name, metric: name })}
        aria-describedby={refused === undefined ? `${id}-note` : `${id}-error ${id}-note`}
        invalid={refused === undefined ? undefined : true}
        value={text ?? boxText(target)}
        onChange={(event) => {
          onType(row.id, metric, event.target.value);
        }}
        className={`px-2.5 text-right tabular-nums max-md:order-1 ${
          changed ? 'border-accent bg-accent-soft font-semibold' : ''
        }`}
      />
      <div id={`${id}-note`} className="text-body-dense min-w-0 max-md:contents md:pt-0.5">
        <div className="min-w-0 max-md:pt-1.5">
          {target === null ? (
            <p className="text-text-muted">{t('noTarget')}</p>
          ) : actual === null ? null : (
            <LimitBar
              label={t('soFar', { count: boxText(actual) || '0' })}
              text={null}
              value={actual}
              goal={target}
              metText={t('met')}
              {...(gone === null ? {} : { due: target * gone.byToday })}
              {...(behind ? { behindText: t('behind') } : {})}
            />
          )}
        </div>
        {changed && target !== null ? (
          <p className="text-text-muted max-md:order-2 max-md:col-span-3">
            {t('was', { value: boxText(target) })}
          </p>
        ) : null}
      </div>
      {refused === undefined ? null : (
        <p
          id={`${id}-error`}
          className="text-danger text-body-dense max-md:order-3 max-md:col-span-3 md:col-span-2"
        >
          {refused === 'wrong' ? t('wrong') : errors(refused)}
        </p>
      )}
    </div>
  );
}
