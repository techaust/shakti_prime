import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DayLine, type DayLane } from './day-line';
import { LEAST_WIDTH, placeMarks, placeOf } from './day-line-layout';

const at = (hour: number, minute = 0) => hour * 60 + minute;

describe('placeMarks', () => {
  it('puts a mark at its share of the day', () => {
    expect(placeOf(at(13), at(8), at(18))).toBe(50);
    expect(placeMarks([{ from: at(13), to: at(15) }], at(8), at(18))).toEqual({
      placed: [{ item: { from: at(13), to: at(15) }, row: 0, left: 50, width: 20 }],
      rows: 1,
    });
  });

  it('never lets one mark cover another, however short they are', () => {
    const items = [
      { from: at(9), to: at(9, 10) },
      { from: at(9, 15) },
      { from: at(9), to: at(12) },
      { from: at(9, 5) },
      { from: at(14), to: at(15) },
    ];
    const { placed, rows } = placeMarks(items, at(8), at(18));
    expect(rows).toBe(4);
    for (const a of placed) {
      expect(a.width).toBeGreaterThanOrEqual(LEAST_WIDTH);
      for (const b of placed) {
        if (a === b || a.row !== b.row) continue;
        expect(a.left + a.width <= b.left || b.left + b.width <= a.left).toBe(true);
      }
    }
    // The first row is free again in the afternoon.
    expect(placed.at(-1)?.row).toBe(0);
  });

  it('keeps what starts before the line or ends after it inside the line', () => {
    const { placed } = placeMarks(
      [{ from: at(6), to: at(9) }, { from: at(17, 50) }, { from: at(20), to: at(22) }],
      at(8),
      at(18),
    );
    for (const { left, width } of placed) {
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + width).toBeLessThanOrEqual(100);
    }
  });

  it('gives an empty lane one row', () => {
    expect(placeMarks([], at(8), at(18))).toEqual({ placed: [], rows: 1 });
  });
});

const lanes: DayLane[] = [
  {
    id: 'visits',
    name: 'Visits',
    items: [
      {
        id: 'v2',
        text: 'Install at Bassi',
        from: at(14),
        to: at(16),
        state: 'next',
        stateText: 'To come',
        timeText: '14:00 to 16:00',
        href: '/projects/2',
      },
      {
        id: 'v1',
        text: 'Survey at Chomu',
        from: at(9),
        to: at(10),
        state: 'late',
        stateText: 'Late',
        timeText: '9:00 to 10:00',
      },
    ],
    more: 'and 3 more',
  },
  {
    id: 'papers',
    name: 'Papers',
    items: [
      {
        id: 'p1',
        text: 'Send the pack',
        state: 'done',
        stateText: 'Done',
        timeText: 'All day',
      },
    ],
  },
];

const draw = (given: Partial<Parameters<typeof DayLine>[0]> = {}) =>
  renderToStaticMarkup(
    <DayLine
      label="Your day"
      from={at(8)}
      to={at(18)}
      hours={[
        { at: at(8), text: '8:00' },
        { at: at(13), text: '13:00' },
      ]}
      now={{ at: at(11, 20), text: 'Now 11:20' }}
      lanes={lanes}
      emptyText="Nothing has a time today."
      {...given}
    />,
  );
const words = (markup: string) =>
  markup
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ,/g, ',')
    .trim();

describe('DayLine', () => {
  const [wide = '', phone = ''] = draw().split('<div class="flex flex-col gap-2 @2xl:hidden">');

  it('is plain markup with no script: a named group with both forms', () => {
    expect(wide).toMatch(/^<div role="group" aria-label="Your day" /);
    expect(wide).toContain('hidden @2xl:block');
    expect(phone).not.toBe('');
  });

  it('names every mark with its time and its state, and makes one with a page a link', () => {
    expect(words(wide)).toContain('Survey at Chomu, 9:00 to 10:00, Late');
    expect(words(wide)).toContain('Send the pack, All day, Done');
    expect(wide).toMatch(/<a href="\/projects\/2"[^>]*title="Install at Bassi, 14:00 to 16:00"/);
    expect(wide.match(/<a /g)).toHaveLength(1);
    expect(words(wide)).toContain('and 3 more');
  });

  it('names each lane for its marks', () => {
    const id = /<p id="([^"]+)"[^>]*>Visits<\/p>/.exec(wide)?.[1] ?? '-';
    expect(wide).toContain(`<ul aria-labelledby="${id}"`);
  });

  it('says the present hour once to a screen reader in each form', () => {
    expect(wide.match(/<p class="sr-only">Now 11:20<\/p>/g)).toHaveLength(1);
    // The one above the hours is for the eye.
    expect(wide.match(/Now 11:20/g)).toHaveLength(2);
    expect(phone.match(/Now 11:20/g)).toHaveLength(1);
  });

  it('has no list for a lane with nothing in it', () => {
    const [form = ''] = draw({ lanes: [...lanes, { id: 'e', name: 'Checks', items: [] }] }).split(
      '@2xl:hidden">',
    );
    expect(form).toContain('>Checks</p>');
    expect(form).not.toMatch(/<ul[^>]*><\/ul>/);
  });

  it('makes the whole row the link on a phone, so that a finger finds it', () => {
    const link = /<a href="\/projects\/2"[^>]*>.*?<\/a>/.exec(phone)?.[0] ?? '';
    expect(words(link)).toBe('14:00 to 16:00 · Visits Install at Bassi To come');
  });

  it('runs down the hours on a phone, with the sun between what has begun and what has not', () => {
    expect(words(phone)).toBe(
      [
        'All day · Papers Send the pack Done',
        '9:00 to 10:00 · Visits Survey at Chomu Late',
        'Now 11:20',
        '14:00 to 16:00 · Visits Install at Bassi To come',
        'Visits: and 3 more',
      ].join(' '),
    );
  });

  it('stands the sun first before the day starts and last after it, and nowhere on another day', () => {
    const only = (now: number) =>
      words(
        draw({ now: { at: now, text: 'Now' }, lanes: lanes.slice(0, 1) }).split(
          '@2xl:hidden">',
        )[1] ?? '',
      );
    expect(only(at(7))).toMatch(/^Now 9:00/);
    expect(only(at(19))).toMatch(/To come Now Visits: and 3 more$/);
    const other = renderToStaticMarkup(
      <DayLine label="Tomorrow" from={at(8)} to={at(18)} hours={[]} lanes={lanes} emptyText="" />,
    );
    expect(other).not.toContain('bg-sun');
  });

  it('says so when the day is empty, with the hour', () => {
    expect(words(draw({ lanes: [{ id: 'a', name: 'Visits', items: [] }] }))).toBe(
      'Now 11:20. Nothing has a time today.',
    );
  });
});
