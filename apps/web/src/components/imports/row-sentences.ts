'use client';

import type {
  ImplementedImportKind,
  ImportMapping,
  ImportRowDto,
  ImportRowErrorDto,
} from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { MORE_SITES_MAX } from '../../screens/contract-values';
import { formatCount } from '../../screens/format-count';
import { rowProblemKey, rowValue, type RowFinding } from '../../screens/import-wizard';
import { namesakeWords } from '../../screens/vendor-namesakes';
import { useCommaWords } from '../screens/use-comma-words';

type Row = Pick<ImportRowDto, 'raw'>;

/** The numbers of a file that are counted whole, so that no point is asked for in them. */
const WHOLE: ReadonlySet<string> = new Set([
  'warrantyMonths',
  'supplierWarrantyMonths',
  'paymentTermsDays',
  'leadTimeDays',
]);

/**
 * The sentence for each thing found on a row, and for each problem alone: the check step's grid and
 * the download of rows to correct say the same words.
 */
export function useRowSentences(
  kind: ImplementedImportKind,
  mapping: ImportMapping | null,
): {
  problem: (error: ImportRowErrorDto, row: Row) => string;
  finding: (found: RowFinding, row: Row) => string;
} {
  const t = useTranslations('imports');
  const commaWords = useCommaWords();

  /** What to write instead of a number whose comma is not clear, while the cell is still kept. */
  function commaSentence({ field, code }: ImportRowErrorDto, row: Row): string | undefined {
    if (code !== 'comma_unclear' || field === 'row') return undefined;
    return commaWords(rowValue(row, mapping, field), WHOLE.has(field));
  }

  function problem(error: ImportRowErrorDto, row: Row): string {
    return t('check.finding.field', {
      field: t(`fields.${error.field}`),
      sentence: commaSentence(error, row) ?? t(rowProblemKey(kind, error.field, error.code)),
    });
  }

  function finding(f: RowFinding, row: Row): string {
    switch (f.kind) {
      case 'error':
        return problem(f, row);
      case 'sameAsRow':
        return t('check.finding.sameAsRow', {
          row: formatCount(f.rowNo),
          kind,
          site: f.site ?? 'none',
          most: formatCount(MORE_SITES_MAX),
        });
      case 'linked':
        return f.name === undefined
          ? t('check.finding.linkedUnnamed', { site: f.site ?? 'none' })
          : t('check.finding.linked', { name: f.name, site: f.site ?? 'none' });
      case 'customer':
        if (f.matchedBy === 'name_village') {
          return f.name === undefined
            ? t('check.finding.customerHiddenByNameVillage')
            : t('check.finding.customerByNameVillage', { name: f.name });
        }
        return f.name === undefined
          ? t('check.finding.customerHiddenByPhone')
          : t('check.finding.customerByPhone', { name: f.name });
      case 'vendor':
        return f.vendor === undefined
          ? t('check.finding.vendorHidden')
          : t(f.vendor.archived ? 'check.finding.vendorArchived' : 'check.finding.vendor', {
              vendor: namesakeWords(f.vendor, (gstin) => t('check.finding.vendorGstin', { gstin })),
            });
      case 'updates':
        return f.vendor === undefined
          ? t('check.finding.updatesHidden')
          : t(
              f.vendor.archived
                ? 'check.finding.updatesArchived'
                : f.since
                  ? 'check.finding.updatesSince'
                  : 'check.finding.updates',
              {
                vendor: namesakeWords(f.vendor, (gstin) =>
                  t('check.finding.vendorGstin', { gstin }),
                ),
              },
            );
      case 'sameNameRow':
        return t('check.finding.sameNameRow', { row: formatCount(f.rowNo) });
    }
  }

  return { problem, finding };
}
