'use client';

import { toast } from '@shakti/ui';
import { withoutCommas } from '@shakti/ui/commas';
import { useTranslations } from 'next-intl';
import type { DraftLine } from './draft-lines';

/** A line of a document that is made, as far as it is told apart from a line of the form. */
interface MadeLine {
  itemId: string | null;
  kitId: string | null;
  description: string;
  qty: string;
}

export interface Difference {
  name: string;
  /** How many the document that is made has; undefined where it has none. */
  made: number | undefined;
  /** How many the form asks for; undefined where it has none. */
  asked: number | undefined;
}

/** Where a document made by an earlier press differs from the lines that were pressed now. */
export function differences(made: readonly MadeLine[], chosen: readonly DraftLine[]): Difference[] {
  const all = new Map<string, Difference>();
  const count = (id: string, name: string, qty: string, of: 'made' | 'asked') => {
    const line = all.get(id) ?? { name, made: undefined, asked: undefined };
    all.set(id, { ...line, [of]: (line[of] ?? 0) + Number(withoutCommas(qty) ?? 0) });
  };
  for (const line of made)
    count(line.itemId ?? line.kitId ?? '', line.description, line.qty, 'made');
  for (const { choice, qty } of chosen) count(choice.id, choice.name, qty, 'asked');
  return [...all.values()].filter((line) => line.made !== line.asked);
}

/** Named in the notice; the page under it shows the rest. */
const NAMED = 3;

/**
 * Says that the page which opens is of an earlier press, whose answer had not arrived, and what
 * differs from the lines pressed now. It stays until the person closes it: they pressed for
 * something else than what they see.
 */
export function useSayEarlier(kind: 'quote' | 'order') {
  const t = useTranslations('salesBuilder.earlier');
  return (
    { number, lines }: { number: string; lines: readonly MadeLine[] },
    chosen?: readonly DraftLine[],
  ) => {
    const differ = chosen === undefined ? [] : differences(lines, chosen);
    const said = differ
      .slice(0, NAMED)
      .map(({ name, made, asked }) =>
        made === undefined
          ? t('missing', { name })
          : asked === undefined
            ? t('extra', { name, made })
            : t('other', { name, made, asked }),
      );
    if (differ.length > NAMED) said.push(t('more', { count: differ.length - NAMED }));
    const id = `earlier-${number}`;
    toast(t(kind, { number }), {
      id,
      description: said.length === 0 ? t('shown') : `${t('shown')} ${said.join(' ')}`,
      duration: Infinity,
      action: {
        label: t('close'),
        onClick: () => {
          toast.dismiss(id);
        },
      },
    });
  };
}
