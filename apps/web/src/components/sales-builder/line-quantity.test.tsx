// @vitest-environment jsdom
import type { QuoteChoiceDto } from '@shakti/contracts';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { acted, click, mount, unmount } from '../../testing/mount';
import { lineOf } from './draft-lines';
import { LineEditor } from './line-editor';

const words = en.salesBuilder;
const choice = (unit: QuoteChoiceDto['unit']): QuoteChoiceDto => ({
  kind: 'item',
  id: '01990000-0000-7000-8000-000000000001',
  sku: 'PMP-05',
  name: 'Pump 5 HP',
  unit,
  price: '12000.00',
});

/** What the line was last given, which the document would be made of. */
let given: string | undefined;

function Line({ unit, checked }: { unit: QuoteChoiceDto['unit']; checked: boolean }) {
  const [held, setHeld] = useState(() => lineOf(1, choice(unit), '1'));
  return (
    <LineEditor
      form="f"
      line={held}
      worksContractOffered={false}
      checked={checked}
      answer={undefined}
      stock={undefined}
      old={false}
      onChange={(change) => {
        given = change.qty;
        setHeld((before) => ({ ...before, ...change }));
      }}
      onRemove={() => undefined}
    />
  );
}

const box = () => {
  const found = document.querySelector('input');
  if (found === null) throw new Error('no box');
  return found;
};

/** Types into the box in place of what it held; React listens to its own setter. */
const typeIn = (text: string) =>
  acted(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box(), text);
    box().dispatchEvent(new Event('input', { bubbles: true }));
  });

/** What the box says of itself: the sentence of its field. */
const said = () => (box().getAttribute('aria-invalid') === 'true' ? document.body.textContent : '');

const press = async (name: string) => {
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  if (found === null) throw new Error(`no button "${name}"`);
  await click(found);
};

afterEach(unmount);

describe('the quantity of a line', () => {
  it('stays in the box and in the line as it was typed, and is judged as it stands', async () => {
    await mount(<Line unit="nos" checked />);
    for (const [typed, sentence] of [
      ['2.5', words.wholeOnly],
      ['10,00', words.numberWhole],
      ['2,5', words.numberWhole],
      ['12 pumps', words.numberWhole],
    ] as const) {
      await typeIn(typed);
      expect(box().value, typed).toBe(typed);
      expect(given, typed).toBe(typed);
      expect(said(), typed).toContain(sentence);
    }
    for (const typed of ['1,000', '1,00,000', '3']) {
      await typeIn(typed);
      expect(box().value, typed).toBe(typed);
      expect(said(), typed).toBe('');
    }
  });

  it('is not spoken of while the person still types', async () => {
    await mount(<Line unit="nos" checked={false} />);
    await typeIn('2.5');
    expect(said()).toBe('');
    await acted(() => {
      box().focus();
      box().blur();
    });
    expect(said()).toContain(words.wholeOnly);
    expect(box().value).toBe('2.5');
  });

  it('goes on from what was typed with the plus and the minus', async () => {
    await mount(<Line unit="nos" checked />);
    await typeIn('1,000');
    await press(words.more.replace('{name}', 'Pump 5 HP'));
    expect([box().value, given]).toEqual(['1001', '1001']);
    await typeIn('2.5');
    await press(words.less.replace('{name}', 'Pump 5 HP'));
    expect([box().value, given]).toEqual(['2', '2']);
  });

  it('says of a length how many decimals it takes', async () => {
    await mount(<Line unit="metre" checked />);
    for (const typed of ['1.2345', '2,5']) {
      await typeIn(typed);
      expect(box().value).toBe(typed);
      expect(said()).toContain(words.numberParts);
    }
    await typeIn('1,250.5');
    expect(said()).toBe('');
  });
});
