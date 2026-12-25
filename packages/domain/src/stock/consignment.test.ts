import { describe, expect, it } from 'vitest';
import { fromPaise, toPaise } from '../money/paise';
import { forAllSeeded, type SeededGenerator } from '../seeded-generator';
import {
  consignmentShares,
  consignmentValue,
  returnedValue,
  type ConsignmentLine,
  type ConsignmentPart,
  type SentPart,
} from './consignment';

const part = (
  itemId: string,
  qtyNeeded: string,
  unitPrice: string | null,
  picked = '0.000',
  before: SentPart[] = [],
): ConsignmentPart => ({ itemId, qtyNeeded, unitPrice, picked, before });

/**
 * The rooftop of the walk (docs/runs/phase7/fu-goods-and-money.md, table 5): sold at ₹1,51,200.00
 * with GST, its parts ₹1,41,000.00 on the same list.
 */
const FRAME = part('a-frame', '1.000', '18000.00');
const PANELS = part('b-panels', '6.000', '13500.00');
const INVERTER = part('c-inverter', '1.000', '42000.00');
const rooftop = (...parts: ConsignmentPart[]): ConsignmentLine => ({
  qty: '1.000',
  total: '151200.00',
  parts,
});

const valueOf = (line: ConsignmentLine) => consignmentValue([consignmentShares(line)]);

/** An order line sent bit by bit, as the database keeps it: what stands of each dispatch. */
class Sending {
  private standing: { itemId: string; sent: SentPart }[] = [];

  constructor(private readonly line: ConsignmentLine) {}

  before(itemId: string): SentPart[] {
    return this.standing.filter((s) => s.itemId === itemId).map((s) => s.sent);
  }

  /** What of a part is still to go, in thousandths. */
  left(p: ConsignmentPart): number {
    const out = this.before(p.itemId).reduce(
      (sum, s) => sum + Number(s.qtyPicked) - Number(s.qtyReturned),
      0,
    );
    return Math.round((Number(p.qtyNeeded) - out) * 1000);
  }

  send(picked: Record<string, number>): string[] {
    const shares = consignmentShares({
      ...this.line,
      parts: this.line.parts.map((p) => ({
        ...p,
        picked: ((picked[p.itemId] ?? 0) / 1000).toFixed(3),
        before: this.before(p.itemId),
      })),
    });
    for (const share of shares) {
      this.standing.push({
        itemId: share.itemId,
        sent: {
          qtyPicked: ((picked[share.itemId] ?? 0) / 1000).toFixed(3),
          qtyReturned: '0.000',
          value: share.value,
        },
      });
    }
    return shares.map((s) => s.value ?? '');
  }

  /** A dispatch cancelled before it left: its goods are to send again. */
  cancel(random: SeededGenerator): void {
    const whole = this.standing.filter((s) => s.sent.qtyReturned === '0.000');
    if (whole.length === 0) return;
    const gone = random.pick(whole);
    this.standing = this.standing.filter((s) => s !== gone);
  }

  comesBack(random: SeededGenerator): void {
    if (this.standing.length === 0) return;
    const { sent } = random.pick(this.standing);
    const kept = Math.round((Number(sent.qtyPicked) - Number(sent.qtyReturned)) * 1000);
    if (kept === 0) return;
    sent.qtyReturned = (Number(sent.qtyReturned) + random.int(1, kept) / 1000).toFixed(3);
  }

  /** What the goods with the customer were valued at, in paise. */
  kept(): bigint {
    return this.standing.reduce((sum, { sent }) => {
      const value = sent.value ?? '0.00';
      const back = returnedValue({ ...sent, value, qtyReturned: '0.000' }, sent.qtyReturned);
      return sum + toPaise(value) - toPaise(back);
    }, 0n);
  }
}

function drawnLine(random: SeededGenerator): ConsignmentLine {
  const parts = Array.from({ length: random.int(1, 6) }, (_, i) =>
    part(
      `item-${String(i)}`,
      random.chance() ? `${String(random.int(1, 9))}.000` : (random.int(1, 9999) / 1000).toFixed(3),
      fromPaise(BigInt(random.int(1, random.chance() ? 500 : 9_000_000))),
    ),
  );
  return {
    qty: `${String(random.int(1, 7))}.000`,
    // A few paise among many parts now and then, since rounding is hardest there.
    total: fromPaise(BigInt(random.int(0, random.chance() ? 12 : 40_000_000))),
    parts,
  };
}

describe('consignmentShares(): a kit in parts', () => {
  it('values each part by its own price on the list the order was sold from', () => {
    const picked = (p: ConsignmentPart, qty: string) => ({ ...p, picked: qty });
    expect(valueOf(rooftop(picked(FRAME, '1.000'), PANELS, INVERTER))).toBe('19302.13');
    expect(valueOf(rooftop(FRAME, picked(PANELS, '6.000'), INVERTER))).toBe('86859.57');
    expect(valueOf(rooftop(FRAME, PANELS, picked(INVERTER, '1.000')))).toBe('45038.30');
    expect(valueOf(rooftop(FRAME, picked(PANELS, '3.000'), INVERTER))).toBe('43429.79');
    expect(
      valueOf(rooftop(picked(FRAME, '1.000'), picked(PANELS, '6.000'), picked(INVERTER, '1.000'))),
    ).toBe('151200.00');
  });

  it('adds up to the line in every order of sending three parts, one of them in two halves', () => {
    const pieces: [string, number][] = [
      ['a-frame', 1000],
      ['b-panels', 3000],
      ['b-panels', 3000],
      ['c-inverter', 1000],
    ];
    const orders = pieces.flatMap((a, i) =>
      pieces.flatMap((b, j) =>
        pieces.flatMap((c, k) =>
          pieces.flatMap((d, l) => (new Set([i, j, k, l]).size === 4 ? [[a, b, c, d]] : [])),
        ),
      ),
    );
    expect(orders).toHaveLength(24);
    for (const order of orders) {
      const sending = new Sending(rooftop(FRAME, PANELS, INVERTER));
      const values = order.map(([itemId, qty]) => [itemId, ...sending.send({ [itemId]: qty })]);
      expect(sending.kept()).toBe(15_120_000n);
      // The same goods are worth the same in any order; the second half takes the paisa.
      expect(
        values
          .filter(([id]) => id !== 'b-panels')
          .map(([, v]) => v)
          .sort(),
      ).toEqual(['19302.13', '45038.30']);
      expect(values.filter(([id]) => id === 'b-panels').map(([, v]) => v)).toEqual([
        '43429.79',
        '43429.78',
      ]);
    }
  });

  it('gives what the rounding leaves to the part with the greatest share, wherever it stands', () => {
    // Three thirds of ₹100.00 each round down: one paisa is left.
    const thirds = ['a', 'b', 'c'].map((id) => part(id, '1.000', '10.00', '1.000'));
    const line = (parts: ConsignmentPart[]) => ({ qty: '1.000', total: '100.00', parts });
    const byItem = (parts: ConsignmentPart[]) =>
      Object.fromEntries(consignmentShares(line(parts)).map((s) => [s.itemId, s.value]));
    const shares = { a: '33.34', b: '33.33', c: '33.33' };
    expect(byItem(thirds)).toEqual(shares);
    expect(byItem([...thirds].reverse())).toEqual(shares);
    // Six parts, the fourth the dearest: the others keep their rounded share.
    const six = [1, 1, 1, 4, 1, 1].map((price, i) =>
      part(String(i), '1.000', `${String(price)}.00`, '1.000'),
    );
    expect(consignmentShares(line(six)).map((s) => s.value)).toEqual([
      '11.11',
      '11.11',
      '11.11',
      '44.45',
      '11.11',
      '11.11',
    ]);
  });

  it('never values a part below zero when a few paise are shared among many', () => {
    const parts = Array.from({ length: 5 }, (_, i) => part(String(i), '1.000', '1.00', '1.000'));
    const shares = consignmentShares({ qty: '1.000', total: '0.03', parts });
    expect(shares.map((s) => s.value)).toEqual(['0.03', '0.00', '0.00', '0.00', '0.00']);
  });

  it('counts several kits on a line by what the whole line needs', () => {
    // Three kits at ₹1,00,000.00 in all: two pumps of three, then the third with the pipes.
    const line = (pump: ConsignmentPart, pipe: ConsignmentPart) => ({
      qty: '3.000',
      total: '100000.00',
      parts: [pump, pipe],
    });
    const pump = part('a-pump', '3.000', '9000.00');
    const pipe = part('b-pipe', '90.000', '100.00');
    const first = consignmentShares(line({ ...pump, picked: '2.000' }, pipe));
    expect(first).toEqual([{ itemId: 'a-pump', value: '50000.00', kitValue: null }]);
    const rest = consignmentShares(
      line(
        {
          ...pump,
          picked: '1.000',
          before: [{ qtyPicked: '2.000', qtyReturned: '0.000', value: '50000.00' }],
        },
        { ...pipe, picked: '90.000' },
      ),
    );
    expect(rest.map((s) => s.value)).toEqual(['25000.00', '25000.00']);
  });
});

describe('consignmentShares(): an item alone', () => {
  it('is worth its share of the line, whatever price it has, and the last piece takes the paisa', () => {
    const line = (picked: string, before: SentPart[]) => ({
      qty: '3.000',
      total: '100.00',
      parts: [part('a', '3.000', null, picked, before)],
    });
    const sent = (value: string): SentPart => ({ qtyPicked: '1.000', qtyReturned: '0.000', value });
    expect(valueOf(line('1.000', []))).toBe('33.33');
    expect(valueOf(line('1.000', [sent('33.33')]))).toBe('33.34');
    expect(valueOf(line('1.000', [sent('33.33'), sent('33.34')]))).toBe('33.33');
    expect(valueOf(line('3.000', []))).toBe('100.00');
  });

  it('stays exact when a dispatch between is cancelled, or goods come back and go again', () => {
    const line = (before: SentPart[]) => ({
      qty: '3.000',
      total: '100.00',
      parts: [part('a', '3.000', '5.00', '1.000', before)],
    });
    const sent = (value: string, qtyReturned = '0.000'): SentPart => ({
      qtyPicked: '1.000',
      qtyReturned,
      value,
    });
    // The first, at 33.33, was cancelled; the second stands at 33.34.
    expect(valueOf(line([sent('33.34')]))).toBe('33.33');
    expect(valueOf(line([sent('33.34'), sent('33.33')]))).toBe('33.33');
    // The first came back whole: what it was worth goes out again.
    expect(valueOf(line([sent('33.33', '1.000'), sent('33.34'), sent('33.33')]))).toBe('33.33');
  });
});

describe('consignmentShares(): a part without a price', () => {
  const picked = (p: ConsignmentPart, qty: string) => ({ ...p, picked: qty });

  it('sends every part at the worth of the whole kit, counted once a dispatch', () => {
    for (const none of [null, '0.00']) {
      const frame = { ...FRAME, unitPrice: none };
      expect(consignmentShares(rooftop(frame, picked(PANELS, '1.000'), INVERTER))).toEqual([
        { itemId: 'b-panels', value: null, kitValue: '151200.00' },
      ]);
      expect(valueOf(rooftop(picked(frame, '1.000'), picked(PANELS, '2.000'), INVERTER))).toBe(
        '151200.00',
      );
    }
  });

  it('counts the kits the parts can belong to, never more than the line holds', () => {
    const line = (pumps: string, pipes: string) => ({
      qty: '4.000',
      total: '100000.00',
      parts: [part('a-pump', '4.000', '9000.00', pumps), part('b-pipe', '120.000', null, pipes)],
    });
    expect(valueOf(line('1.000', '0.000'))).toBe('25000.00');
    // Thirty-one metres reach into a second kit.
    expect(valueOf(line('1.000', '31.000'))).toBe('50000.00');
    expect(valueOf(line('4.000', '120.000'))).toBe('100000.00');
  });

  it('never values a dispatch below what its parts are worth', () => {
    forAllSeeded(20_261_225, 500, (random) => {
      const drawn = drawnLine(random);
      if (drawn.parts.length === 1) return;
      const parts = drawn.parts.map((p) => ({
        ...p,
        qtyNeeded: `${String(Number(drawn.qty) * random.int(1, 6))}.000`,
      }));
      const carried = parts.map((p) => ({
        ...p,
        picked: `${String(random.int(0, Number(p.qtyNeeded)))}.000`,
      }));
      const own = toPaise(valueOf({ ...drawn, parts: carried }));
      const whole = toPaise(
        valueOf({
          ...drawn,
          parts: carried.map((p, i) => (i === 0 ? { ...p, unitPrice: null } : p)),
        }),
      );
      // A paisa a part, since each share is rounded.
      expect(whole + BigInt(parts.length)).toBeGreaterThanOrEqual(own);
    });
  });
});

describe('the parts of a line always add up to the line', () => {
  it('in any order and any pieces, with dispatches cancelled and goods sent back between', () => {
    forAllSeeded(5, 1_000, (random) => {
      const line = drawnLine(random);
      const sending = new Sending(line);
      for (let step = random.int(0, 12); step > 0; step -= 1) {
        const act = random.int(1, 6);
        if (act === 1) sending.cancel(random);
        else if (act === 2) sending.comesBack(random);
        else {
          const some = Object.fromEntries(
            line.parts
              .filter(() => random.chance())
              .map((p) => [p.itemId, random.int(0, sending.left(p))]),
          );
          for (const value of sending.send(some)) expect(toPaise(value)).toBeGreaterThanOrEqual(0n);
        }
        expect(sending.kept()).toBeLessThanOrEqual(toPaise(line.total));
      }
      // The rest, a part at a time from a drawn one on.
      const from = random.int(0, line.parts.length - 1);
      for (const p of [...line.parts.slice(from), ...line.parts.slice(0, from)]) {
        const left = sending.left(p);
        if (left > 0) sending.send({ [p.itemId]: left });
      }
      expect(sending.kept()).toBe(toPaise(line.total));
    });
  });
});

describe('returnedValue()', () => {
  it('takes off what the pieces went out at, the last piece the rest', () => {
    const sent = (qtyReturned: string) => ({ qtyPicked: '3.000', qtyReturned, value: '100.00' });
    expect(returnedValue(sent('0.000'), '1.000')).toBe('33.33');
    expect(returnedValue(sent('1.000'), '1.000')).toBe('33.34');
    expect(returnedValue(sent('2.000'), '1.000')).toBe('33.33');
    expect(returnedValue(sent('0.000'), '3.000')).toBe('100.00');
  });

  it('refuses more than was sent', () => {
    expect(() =>
      returnedValue({ qtyPicked: '1.000', qtyReturned: '1.000', value: '10.00' }, '1.000'),
    ).toThrow(expect.objectContaining({ code: 'internal' }));
  });
});
