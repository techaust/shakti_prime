import { describe, expect, it } from 'vitest';
import { placeText, readPlace } from './office-place';

// HR › Offices (docs/03-roadmap-appendix/phase5.md §7.4): the box a place is pasted into. The
// numbers are test values, no office of anyone's.

const PLACE = { kind: 'place', lat: 28.0229, lng: 73.3119 };

describe('readPlace', () => {
  it.each([
    ['as a map app copies them', '28.022900, 73.311900'],
    ['no space after the comma', '28.0229,73.3119'],
    ['a space and no comma', '28.0229 73.3119'],
    ['spaces all round', '  28.0229  ,   73.3119  '],
    ['on two lines', '28.0229\n73.3119'],
    ['a space that does not break', '28.0229,\u00a073.3119'],
    ['in brackets', '(28.0229, 73.3119)'],
    ['degree signs', '28.0229°, 73.3119°'],
    ['degree signs and letters', '28.0229° N, 73.3119° E'],
    ['letters alone, small', '28.0229n 73.3119e'],
    ['letters that say which is which', '73.3119° E, 28.0229° N'],
    ['a plus sign', '+28.0229, +73.3119'],
    ['unseen marks of direction', '\u200e28.0229, 73.3119\u200f'],
  ])('reads the two numbers: %s', (_how, typed) => {
    expect(readPlace(typed)).toEqual(PLACE);
  });

  it('keeps six decimals, as the place is stored', () => {
    expect(readPlace('28.022934567891, 73.311912345678')).toEqual({
      kind: 'place',
      lat: 28.022935,
      lng: 73.311912,
    });
    expect(readPlace('28, 73')).toEqual({ kind: 'place', lat: 28, lng: 73 });
  });

  it('sees the two numbers the wrong way round, and gives them put right', () => {
    expect(readPlace('73.311900, 28.022900')).toEqual({ ...PLACE, kind: 'swapped' });
    // Over 90, so it could be no latitude at all: still the wrong way round, not a wrong number.
    expect(readPlace('94.5, 27.1')).toEqual({ kind: 'swapped', lat: 27.1, lng: 94.5 });
  });

  it('holds India’s bounds to their edges', () => {
    expect(readPlace('6, 68').kind).toBe('place');
    expect(readPlace('38, 98').kind).toBe('place');
    expect(readPlace('5.999999, 68').kind).toBe('outside_india');
    expect(readPlace('38, 98.000001').kind).toBe('outside_india');
    expect(readPlace('68, 6').kind).toBe('swapped');
    expect(readPlace('98, 38').kind).toBe('swapped');
    expect(readPlace('67.999999, 6').kind).toBe('outside_india');
  });

  it('a place outside India is read, to be asked about', () => {
    expect(readPlace('51.5, -0.12')).toEqual({ kind: 'outside_india', lat: 51.5, lng: -0.12 });
    expect(readPlace('33.8° S, 151.2° E')).toEqual({
      kind: 'outside_india',
      lat: -33.8,
      lng: 151.2,
    });
    expect(readPlace('0, 0')).toEqual({ kind: 'outside_india', lat: 0, lng: 0 });
  });

  it('two numbers that are no place on Earth', () => {
    expect(readPlace('91, 5').kind).toBe('no_such_place');
    expect(readPlace('28.0229, 181').kind).toBe('no_such_place');
    expect(readPlace('-90.5, 73').kind).toBe('no_such_place');
  });

  it('says when a number is missing', () => {
    for (const typed of ['28.0229', '28.0229°', ' 73.3119 E ', '28.0229, ', ', 73.3119']) {
      expect(readPlace(typed)).toEqual({ kind: 'one_number' });
    }
    for (const typed of ['', '   ', '()']) expect(readPlace(typed)).toEqual({ kind: 'empty' });
  });

  it('does not open a link', () => {
    for (const typed of [
      'https://maps.example.com/?q=28.0229,73.3119',
      'maps.example.com/abc',
      'www.example.com',
      'geo:28.0229,73.3119',
    ]) {
      expect(readPlace(typed)).toEqual({ kind: 'link' });
    }
  });

  it('never makes a place out of words, three numbers, or degrees with minutes', () => {
    for (const typed of [
      'Head office',
      '28.0229, office',
      '28.0229, 73.3119, 12',
      '28,0229',
      '28.0229,, 73.3119',
      '28.022973.3119',
      '28.0229; 73.3119',
      `28°01'22.4"N 73°18'42.8"E`,
      '28.0229 N, 73.3119 N',
      '1e1, 73',
    ]) {
      expect(readPlace(typed)).toEqual({ kind: 'unreadable' });
    }
  });
});

describe('placeText', () => {
  it('writes six decimals, read back to the same place', () => {
    expect(placeText({ lat: 28.0229, lng: 73.3119 })).toBe('28.022900, 73.311900');
    for (const [lat, lng] of [
      [28.022935, 73.311912],
      [6, 68],
      [38, 98],
    ] as const) {
      expect(readPlace(placeText({ lat, lng }))).toEqual({ kind: 'place', lat, lng });
    }
  });
});
