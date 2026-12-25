'use client';

import type { LineToPutAwayDto } from '@shakti/contracts';
import { Button, Field, Select, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { putAwayReceipt } from '../../actions/inventory';
import { SaveFailure } from '../screens/save-failure';
import { useCommand } from '../screens/use-command';

/** A line as the form shows it: how much of it stands in receiving, in words too. */
export type LineToShelve = Pick<
  LineToPutAwayDto,
  'receiptLineId' | 'itemName' | 'qty' | 'shelfId'
> & { words: string };

const boxOf = (lineId: string) => `put-away-${lineId}`;

/**
 * What a receipt left in receiving, a shelf for each line and one button for all of it (W8). The
 * shelf that holds the item already is chosen; one the hub keeps nowhere yet has to be named, so
 * no shelf is guessed. The lines are sent as they are shown, and the page is read anew after.
 */
export function PutAwayForm({
  entityId,
  receiptId,
  lines: shown,
  shelves,
}: {
  entityId: number;
  receiptId: string;
  lines: readonly LineToShelve[];
  shelves: readonly { id: string; code: string }[];
}) {
  const t = useTranslations('putAway');
  const router = useRouter();
  // As the page showed them, whatever it is read again beneath: that is what is sent.
  const [lines] = useState(shown);
  const [chosen, setChosen] = useState<Readonly<Record<string, string>>>(() =>
    Object.fromEntries(lines.map((line) => [line.receiptLineId, line.shelfId ?? ''])),
  );
  const [checked, setChecked] = useState(false);
  const { run, pending, failure } = useCommand(putAwayReceipt);
  const [saved, setSaved] = useState(false);
  const missing = (line: LineToShelve) => (chosen[line.receiptLineId] ?? '') === '';

  function submit(event: SyntheticEvent) {
    event.preventDefault();
    if (pending || saved) return;
    setChecked(true);
    const first = lines.find(missing);
    if (first !== undefined) {
      document.getElementById(boxOf(first.receiptLineId))?.focus();
      return;
    }
    run(
      {
        entityId,
        receiptId,
        lines: lines.map(({ receiptLineId, qty }) => ({
          receiptLineId,
          qty,
          binId: chosen[receiptLineId],
        })),
      },
      () => {
        setSaved(true);
        toast.success(t('done', { count: lines.length }));
        // This form goes with what it did; the keyboard is then at the page's own content.
        document.getElementById('main-content')?.focus();
        router.refresh();
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <ul className="border-border divide-border flex flex-col divide-y border-y">
        {lines.map((line) => (
          <li
            key={line.receiptLineId}
            className="grid grid-cols-1 items-center gap-x-6 gap-y-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)]"
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-semibold break-words">{line.itemName}</span>
              <span className="text-text-muted tabular-nums">{line.words}</span>
            </span>
            <Field
              id={boxOf(line.receiptLineId)}
              label={
                <>
                  {t('shelf')}
                  <span className="sr-only"> {t('shelfFor', { item: line.itemName })}</span>
                </>
              }
              error={checked && missing(line) ? t('shelfMissing') : undefined}
            >
              <Select
                value={chosen[line.receiptLineId] ?? ''}
                onChange={(event) => {
                  const { value } = event.target;
                  setChosen((now) => ({ ...now, [line.receiptLineId]: value }));
                }}
              >
                <option value="">{t('chooseShelf')}</option>
                {shelves.map((shelf) => (
                  <option key={shelf.id} value={shelf.id}>
                    {shelf.code}
                  </option>
                ))}
              </Select>
            </Field>
          </li>
        ))}
      </ul>
      {failure === undefined ? null : <SaveFailure failure={failure} />}
      <div>
        <Button type="submit" pending={pending || saved}>
          {t('putAway')}
        </Button>
      </div>
    </form>
  );
}
