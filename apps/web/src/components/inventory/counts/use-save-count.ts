'use client';

import type { StockCountSheetRowDto } from '@shakti/contracts';
import { toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { recordStockCount } from '../../../actions/stock-counts';
import { useFieldFailure } from '../../screens/failure';
import { useCommand } from '../../screens/use-command';
import { useSerialFailure } from '../use-serial-failure';

/** An item in a bin as the counter counts it: one of the sheet, or one found where none was listed. */
export type Row = StockCountSheetRowDto;

export const keyOf = (row: Pick<Row, 'binId' | 'itemId'>) => `${row.binId}/${row.itemId}`;

/** The form of the item in hand, which the page's own button saves. */
export const COUNT_FORM = 'count-form';

export interface CountFormProps {
  entityId: number;
  countId: string;
  row: Row;
  /** The page's own button shows that it is saving. */
  onPending: (pending: boolean) => void;
  onSaved: () => void;
}

/** Saves what was counted of one item in one bin. What was typed stays when it fails. */
export function useSaveCount({ entityId, countId, row, onPending, onSaved }: CountFormProps) {
  const t = useTranslations('inventory.counts.sheet');
  const record = useCommand(recordStockCount, keyOf(row));
  const { fieldError, formFailure } = useFieldFailure(useSerialFailure(record.failure), [
    'qty',
    'serialNos',
  ]);
  useEffect(() => {
    onPending(record.pending);
  }, [onPending, record.pending]);
  return {
    fieldError,
    formFailure,
    save: (what: { qty: string } | { serialNos: readonly string[] }) => {
      if (record.pending) return;
      record.run({ entityId, countId, binId: row.binId, itemId: row.itemId, ...what }, (answer) => {
        onPending(false);
        // The place of another person's count is taken: that is said, never by how much.
        toast.success(t(answer.replacedAnother ? 'savedOver' : 'saved', { item: row.itemName }));
        onSaved();
      });
    },
  };
}
