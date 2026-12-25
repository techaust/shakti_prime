'use client';

import type { TargetCellDto, TargetMetric, TargetsGridRowDto } from '@shakti/contracts';
import { Button, Input } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import { memo, useState, type ReactNode } from 'react';
import type { ErrorKey } from '../../i18n/types';
import { useErrorWords } from '../../i18n/use-error-words';
import { boxText, isChanged, type RowEdits } from '../../screens/target-edits';
import { useCommaWords } from '../screens/use-comma-words';
import type { TargetBars } from './target-bars';

/** Why a box was not saved: a sentence of `errors`, or that what is typed is no target. */
export type RefusedBoxes = Readonly<Partial<Record<TargetMetric, ErrorKey | 'wrong' | undefined>>>;

/** A box's id, by which a refused one takes the cursor. */
export const boxId = (rowId: string, metric: TargetMetric) => `target-${rowId}-${metric}`;

/**
 * One person or team of the grid: a box for each measure with what was done so far. Where the grid
 * has no room for four measures side by side (its own width against the size of the text, never the
 * screen's), they stand under the name as a list, and those with no target wait behind "Add a
 * target".
 */
export const TargetRow = memo(function TargetRow({
  row,
  under,
  bars,
  edits,
  refused,
  onType,
}: {
  row: TargetsGridRowDto;
  /** Under the name: how many people a team has, or a person's team. */
  under: string;
  /** What was done against each target, drawn on the server. */
  bars: TargetBars[string] | undefined;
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
    <li className="border-border grid gap-x-5 gap-y-3 border-b py-3 @4xl:grid-cols-[minmax(8rem,1fr)_repeat(4,minmax(0,1.25fr))]">
      <div className="min-w-0">
        <h2 className="text-body font-semibold break-words">{row.name}</h2>
        <p className="text-text-muted text-body-dense">{under}</p>
      </div>
      {row.cells.map((cell) => (
        <div key={cell.metric} className={shut(cell) ? '@max-4xl:hidden' : undefined}>
          <TargetBox
            row={row}
            cell={cell}
            bar={bars?.[cell.metric]}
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
          className="mr-auto -ml-3 @4xl:hidden"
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
  cell: { metric, target },
  bar,
  text,
  refused,
  onType,
}: {
  row: TargetsGridRowDto;
  cell: TargetCellDto;
  bar: ReactNode;
  text: string | undefined;
  refused: ErrorKey | 'wrong' | undefined;
  onType: (rowId: string, metric: TargetMetric, text: string) => void;
}) {
  const t = useTranslations('targets');
  const commaWords = useCommaWords();
  const errorWords = useErrorWords(refused === 'wrong' ? undefined : refused);
  const id = boxId(row.id, metric);
  const changed = isChanged(text, target);
  const name = t(`metric.${metric}`);
  return (
    // With large text on a phone the measure's name takes a line of its own.
    <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-start gap-x-3 gap-y-1 @3xs:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_5rem] @4xl:grid-cols-[5rem_minmax(0,1fr)]">
      <span aria-hidden className="pt-2.5 @max-3xs:col-span-full @4xl:hidden">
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
        className={`px-2.5 text-right tabular-nums @max-4xl:[order:1] ${
          changed ? 'border-accent bg-accent-soft font-semibold' : ''
        }`}
      />
      <div id={`${id}-note`} className="text-body-dense min-w-0 @max-4xl:contents @4xl:pt-0.5">
        <div className="min-w-0 @max-4xl:pt-1.5">
          {target === null ? <p className="text-text-muted pt-1.5">{t('noTarget')}</p> : bar}
        </div>
        {changed && target !== null ? (
          <p className="text-text-muted @max-4xl:[order:2] @max-4xl:col-span-full">
            {t('was', { value: boxText(target) })}
          </p>
        ) : null}
      </div>
      {refused === undefined ? null : (
        <p
          id={`${id}-error`}
          className="text-danger text-body-dense col-span-full @max-4xl:[order:3]"
        >
          {refused === 'wrong' ? (commaWords(text ?? '') ?? t('wrong')) : errorWords(refused)}
        </p>
      )}
    </div>
  );
}
