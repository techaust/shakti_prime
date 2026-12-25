import { describe, expect, it } from 'vitest';
import { oneParam, settingHref } from './setting-address';
import { inSentence, listed } from './settings-words';

describe('settingHref', () => {
  it('holds only the choices that are made', () => {
    expect(settingHref('/settings/checklists', { company: 2, line: 'farmer_pumps' })).toBe(
      '/settings/checklists?company=2&line=farmer_pumps',
    );
    expect(settingHref('/settings/checklists', { company: undefined })).toBe(
      '/settings/checklists',
    );
  });
  it('reads one value, and none of a name given twice', () => {
    expect(oneParam('2')).toBe('2');
    expect(oneParam(['2', '3'])).toBeUndefined();
    expect(oneParam(undefined)).toBeUndefined();
  });
});

describe('names in a sentence', () => {
  it('start small, but for one that is letters', () => {
    expect(inSentence('Farmer pumps')).toBe('farmer pumps');
    expect(inSentence('PIN code')).toBe('PIN code');
    expect(listed(['Village', 'Pump depth', 'PIN code'])).toBe('Village, pump depth and PIN code');
    expect(listed(['PIN code', 'Village'], 'disjunction')).toBe('PIN code or village');
    expect(listed([])).toBe('');
  });
});
