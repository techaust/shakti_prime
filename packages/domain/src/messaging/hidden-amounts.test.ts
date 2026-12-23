import { HIDDEN_AMOUNT as X } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { hideAmounts } from './hidden-amounts';

describe('hideAmounts', () => {
  it.each([
    ['₹12,34,567.50', X],
    ['-₹40.00', X],
    ['₹0.00 to pay', `${X} to pay`],
    ['Order SO/1: confirmed, ₹6,284.37', `Order SO/1: confirmed, ${X}`],
    ['Rs. 45,000 now, rs 5000 later', `${X} now, ${X} later`],
    ['INR 2.4 lakh or 3 crore', `${X} or ${X}`],
    ['500 rupees', X],
    ['upi://pay?pa=a@b&pn=C&am=6284.37&tn=PI%2F9', 'upi://pay?pa=a@b&pn=C&tn=PI%2F9'],
  ])('%s', (text, expected) => {
    expect(hideAmounts(text)).toBe(expected);
  });

  it.each([
    'QT/1/2026-27/00042',
    '31-12-2026',
    'Tuesday 24-12-2026, 10:30 am',
    '482913',
    '3 lakes and 2 crowns',
    'Before dispatch, 40%',
    'Your engineer has 12 years here',
  ])('leaves %s', (text) => {
    expect(hideAmounts(text)).toBe(text);
  });
});
