'use client';

import { useTranslations } from 'next-intl';
import { formatDate, formatRupees } from '../../screens/format';
import { typedTotal, type OfficeLines } from './claim-lines';

/**
 * A claim's spends as the notice says them beside another version of the claim: each one that is
 * not the same in both, whole, then how many are, and the sum of them all. They are sentences, so
 * they begin where their heading does, not at the far side as the notice's short values stand.
 */
export function ChangedSpends({
  lines,
  same,
  receipts,
  jobName,
}: {
  lines: OfficeLines;
  /** The spends that are the same in both versions. */
  same: ReadonlySet<string>;
  /** The receipt this page has for each spend: another one looks the same, so it is said. */
  receipts: ReadonlyMap<string, string | null>;
  jobName: (id: string) => string;
}) {
  const t = useTranslations('expenses');
  const words = useTranslations('expenses.changed');
  const receiptOf = ({ id, receiptFileId }: OfficeLines[number]) => {
    if (receiptFileId === null) return words('noReceipt');
    const had = receipts.get(id) ?? null;
    return words(had === null || had === receiptFileId ? 'receipt' : 'otherReceipt');
  };
  const others = lines.filter((line) => !same.has(line.id));
  const unchanged = lines.length - others.length;
  return (
    <span className="flex flex-col gap-1 text-start">
      {others.map((line) => (
        <span key={line.id}>
          {words('spend', {
            category: t(`categories.${line.category}`),
            what: line.description,
            amount: formatRupees(line.amount),
            day: formatDate(line.spentOn),
            job: line.projectId === null ? t('overhead') : jobName(line.projectId),
            receipt: receiptOf(line),
          })}
        </span>
      ))}
      {unchanged === 0 ? null : <span>{words('same', { count: unchanged })}</span>}
      <span>
        {lines.length === 0
          ? t('noSpends')
          : words('total', { total: formatRupees(typedTotal(lines)) })}
      </span>
    </span>
  );
}
