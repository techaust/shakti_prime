import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';

vi.mock('../../actions/dialling', () => ({}));

const { CallingOff } = await import('./call-bar');

const render = (allowed: boolean) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <CallingOff allowed={allowed} />
    </NextIntlClientProvider>,
  );

describe('a workspace whose calling from the screen is turned off', () => {
  const { turnedOff, dialByHand } = en.calling.bar;

  it('says how to dial by hand when every calling rule is met', () => {
    expect(render(true)).toContain(`${turnedOff} ${dialByHand}`);
  });

  it('says only that it is off while a rule stops the call, or the plan is not read yet', () => {
    expect(render(false)).toContain(turnedOff);
    expect(render(false)).not.toContain('Show number');
  });
});
