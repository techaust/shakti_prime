'use client';

import type { ReturnLineDto, ReturnLinesAsRead } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { plainQty } from '../../screens/dispatch';
import { useAsRead } from '../screens/use-as-read';
import type { CommandFailure } from '../screens/use-command';

/** A line of a return as its page shows it, with the name its question says it by. */
export type ShownLine = Pick<
  ReturnLineDto,
  'id' | 'itemId' | 'itemName' | 'qty' | 'binCode' | 'serials'
>;

type SeenLines = ReturnLinesAsRead['lines'];

/**
 * The goods a return's question was opened with, sent with its answer, and what to show when a
 * colleague changed them meanwhile. An item that came on since has no name here: the page is then
 * opened again to read it.
 */
export function useReturnAsRead(lines: readonly ShownLine[], failure: CommandFailure | undefined) {
  const t = useTranslations('returns.ask');
  const [opened] = useState<ReturnLinesAsRead>(() => ({
    lines: lines.map(({ itemId, qty, binCode, serials }) => ({
      itemId,
      qty,
      binCode,
      serialNos: serials.map((s) => s.serialNo),
    })),
  }));
  const names = new Map(lines.map((line) => [line.itemId, line.itemName]));
  const now = (failure?.asRead?.now.lines ?? []) as SeenLines;
  const goods = (all: SeenLines) => (
    <ul>
      {all.map(({ itemId, qty, binCode, serialNos }, i) => (
        <li key={i}>
          {[
            names.get(itemId),
            ...(serialNos.length === 0 ? [plainQty(qty)] : serialNos),
            ...(binCode === null ? [] : [t('fromBin', { bin: binCode })]),
          ].join(', ')}
        </li>
      ))}
    </ul>
  );
  return useAsRead<ReturnLinesAsRead>(opened, failure, {
    lines: {
      label: t('goods'),
      ...(now.every((line) => names.has(line.itemId)) ? { show: goods } : {}),
    },
  });
}
