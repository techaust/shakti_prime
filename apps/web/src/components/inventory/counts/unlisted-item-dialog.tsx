'use client';

import type { ItemDto, StockCountBinDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Select,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ItemFinder } from './item-finder';
import type { Row } from './use-save-count';

/** An item that stands in a bin where the count listed none: its bin, then the item itself. */
export function UnlistedItemDialog({
  bins,
  bin,
  returnFocusTo,
  onClose,
  onChoose,
}: {
  bins: readonly StockCountBinDto[];
  /** The bin chosen at first: the one in hand. */
  bin: string;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  /** The item as a line of the sheet, to be counted like the others. */
  onChoose: (row: Row) => void;
}) {
  const t = useTranslations('inventory.counts.sheet');
  const common = useTranslations('common');
  const [chosen, setChosen] = useState(bin);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('addUnlisted')}</DialogTitle>
          <DialogDescription>{t('foundIntro')}</DialogDescription>
        </DialogHeader>
        <Field id="count-found-bin" label={t('foundBin')}>
          <Select
            value={chosen}
            onChange={(e) => {
              setChosen(e.currentTarget.value);
            }}
          >
            {bins.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </Select>
        </Field>
        <ItemFinder
          id="count-found-item"
          chooseLabel={(item) => t('countItem', { name: item.name })}
          onChoose={(item) => {
            const found = bins.find((b) => b.id === chosen);
            if (found !== undefined) onChoose(unlisted(found, item));
          }}
        />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** An item found in a bin the sheet did not list it in, to be counted like the others. */
const unlisted = (bin: StockCountBinDto, item: ItemDto): Row => ({
  binId: bin.id,
  binCode: bin.code,
  itemId: item.id,
  itemName: item.name,
  sku: item.sku,
  unit: item.unit,
  isSerialTracked: item.isSerialTracked,
  serialPattern: null,
  state: 'to_count',
  countedQty: null,
  serialNos: null,
});
