import { Field, Input } from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import { text } from 'node:stream/consumers';
import { renderToStaticMarkup } from 'react-dom/server';
import { prerenderToNodeStream } from 'react-dom/static';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { FailureMessage, useFieldFailure } from './failure';
import type { CommandFailure } from './use-command';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

function PhoneForm({ failure }: { failure: CommandFailure | undefined }) {
  const { fieldError } = useFieldFailure(failure, ['phone']);
  return (
    <Field id="lead-phone" label="Phone" error={fieldError('phone')}>
      <Input name="phone" />
    </Field>
  );
}

function render(failure: CommandFailure | undefined) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <PhoneForm failure={failure} />
    </NextIntlClientProvider>,
  );
}

describe('a failure the server gives a field (WEB-2)', () => {
  it('is read out as an alert under the field it is about', () => {
    const html = render({ error: 'phone_invalid', field: 'phone', attempt: 1 });
    expect(html).toContain(`<span role="alert">${en.errors.phone_invalid}</span>`);
    expect(html).toContain('id="lead-phone-error"');
    expect(html).toMatch(/<input[^>]*\bid="lead-phone"/);
    expect(html).toMatch(/<input[^>]*aria-invalid="true"/);
  });

  it('shows nothing when no failure belongs to the field', () => {
    expect(render(undefined)).not.toContain('role="alert"');
    expect(render({ error: 'internal', attempt: 1 })).not.toContain('role="alert"');
  });
});

describe('a page’s own read that failed (F44)', () => {
  /** The whole page, with the parts that come in a file of their own. */
  const page = async (failure: CommandFailure) => {
    const { prelude } = await prerenderToNodeStream(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <FailureMessage failure={failure} />
      </NextIntlClientProvider>,
    );
    return text(prelude);
  };
  const sentence = en.errors.internal;

  it('offers to read the page again when the fault was ours', async () => {
    const html = await page({ error: 'internal', sentence, reference: '8F3K2Q', attempt: 0 });
    expect(html).toContain(sentence);
    expect(html).toContain('8F3K2Q');
    expect(html).toMatch(new RegExp(`<button[^>]*>.*${en.shell.partRetry}.*</button>`));
  });

  it('offers nothing where asking again would be refused again, or where a form’s own button does', async () => {
    const refused = { error: 'forbidden', sentence: en.errors.forbidden, attempt: 0 };
    expect(await page(refused)).not.toContain('<button');
    // A press that failed: the button pressed is still there.
    expect(await page({ error: 'internal', reference: '8F3K2Q', attempt: 1 })).not.toContain(
      '<button',
    );
  });
});
