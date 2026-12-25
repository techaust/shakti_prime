import type { CompositeRuleListRowDto, TaxRateListRowDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import type { ReactNode } from 'react';
import { byForce } from '../../screens/tax';

/** What applies now, then what is to come, and what has ended folded under them. */
export function RowsByForce<T extends TaxRateListRowDto | CompositeRuleListRowDto>({
  rows,
  columns,
  takeBack,
  today,
  caption,
  none,
  noneNow,
  now,
  toCome,
  toComeCaption,
  earlier,
  earlierCaption,
}: {
  rows: readonly T[];
  columns: readonly PlainTableColumn<T>[];
  takeBack: { label: string; cell: (row: T) => ReactNode };
  today: string;
  caption: string;
  none: string;
  noneNow: string;
  now: string;
  toCome: string;
  toComeCaption: string;
  earlier: string;
  earlierCaption: string;
}) {
  if (rows.length === 0) return <EmptyState message={none} />;
  const split = byForce(rows, today);
  const table = (some: readonly T[], words: string) => (
    <PlainTable
      caption={words}
      columns={columns}
      rows={some}
      rowKey={(row) => row.id}
      {...(some.some((row) => row.takeBack !== null) ? { actions: takeBack } : {})}
    />
  );
  return (
    <>
      <Section title={now}>
        {split.inForce.length === 0 ? (
          <p className="text-text-muted">{noneNow}</p>
        ) : (
          table(split.inForce, caption)
        )}
      </Section>
      {split.toCome.length === 0 ? null : (
        <Section title={toCome}>{table(split.toCome, toComeCaption)}</Section>
      )}
      {split.earlier.length === 0 ? null : (
        <Fold title={earlier} count={split.earlier.length}>
          {table(split.earlier, earlierCaption)}
        </Fold>
      )}
    </>
  );
}
