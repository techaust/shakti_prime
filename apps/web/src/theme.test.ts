import { describe, expect, it } from 'vitest';
import { chosenContrast, contrastCookie, CONTRAST_COOKIE, themeCookie } from './theme';

describe('themeCookie', () => {
  it('keeps the choice for a year, site-wide', () => {
    expect(themeCookie('dark', true)).toBe(
      'theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
  });

  it('is sent over plain http only on a local machine', () => {
    expect(themeCookie('light', false)).not.toContain('Secure');
  });

  it('clears the cookie when there is no choice to keep', () => {
    expect(themeCookie(undefined, true)).toBe('theme=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  });
});

describe('contrastCookie', () => {
  it('keeps the choice for a year on this device, off too, and clears itself without one', () => {
    expect(contrastCookie('high', true)).toBe(
      `${CONTRAST_COOKIE}=high; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
    );
    // Turned off is a choice as well: it wins over a device set to more contrast.
    expect(contrastCookie('standard', false)).toBe(
      `${CONTRAST_COOKIE}=standard; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
    expect(contrastCookie(undefined, false)).toBe(
      `${CONTRAST_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`,
    );
  });

  it('reads only its own two values as a choice', () => {
    expect(chosenContrast('high')).toBe('high');
    expect(chosenContrast('standard')).toBe('standard');
    for (const none of [undefined, null, '', 'dark']) expect(chosenContrast(none)).toBeUndefined();
  });
});
