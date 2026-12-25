import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { LeadCall } from './use-lead-call';

vi.mock('../../actions/dialling', () => ({}));

const { HowItGoes } = await import('./call-area');

/** Only what these words are chosen by. */
const call = (allowed: boolean) =>
  ({ dialling: { turnedOff: true }, way: allowed ? 'hand' : 'none' }) as unknown as LeadCall;

const render = (allowed: boolean) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <HowItGoes call={call(allowed)} />
    </NextIntlClientProvider>,
  );

describe('a workspace whose calling from the screen is turned off', () => {
  const { turnedOff, dialByHand } = en.calling.bar;

  it('says how to dial by hand when every calling rule is met', () => {
    expect(render(true)).toContain(`${turnedOff} ${dialByHand}`);
  });

  it('says only that it is off while a rule stops the call, or the plan is not read yet', () => {
    expect(render(false)).toContain(turnedOff);
    expect(render(false)).not.toContain(dialByHand);
  });
});
