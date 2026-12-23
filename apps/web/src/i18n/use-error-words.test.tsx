// @vitest-environment jsdom
import { Field, Input } from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../messages/en.json';
import type { ActionResult } from '../actions/result';
import { ErrorFact, FailureMessage, useFieldFailure } from '../components/screens/failure';
import { useCommand } from '../components/screens/use-command';
import { firstFailure } from '../screens/result';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  mountAfter,
  settled,
  unmount,
} from '../testing/mount';
import { AddMessages } from './add-messages';
import { errorWords } from './error-words';
import { ErrorWordsFile } from './error-words-provider';
import { SHORT_ERROR_KEYS } from './short-errors';
import type { ErrorKey } from './types';
import { useSayError } from './use-error-words';

// What a person sees and hears of a failure while the file of sentences is slow, here, or not to
// be had. The page carries the short set only, as `ClientMessages` sends it.

const errors = Object.fromEntries(SHORT_ERROR_KEYS.map((key) => [key, en.errors[key]]));
/** Each test is a page of its own version, so none starts with another's file. */
let version = 0;

function Staff({ children }: { children: ReactNode }) {
  return (
    <ErrorWordsFile href={`/error-words/${String(version)}.json`}>
      <NextIntlClientProvider
        locale="en"
        messages={{ ...en, errors: errors as (typeof en)['errors'] }}
        timeZone="Asia/Kolkata"
      >
        {children}
      </NextIntlClientProvider>
    </ErrorWordsFile>
  );
}

const file = heldAction<Response>();
const here = () => Response.json(en.errors);

beforeEach(() => {
  version += 1;
  file.action.mockClear();
  vi.stubGlobal('fetch', file.action);
  // The quiet request stays out of the way: each test says when the file is asked for.
  vi.stubGlobal('requestIdleCallback', () => 0);
  vi.stubGlobal('cancelIdleCallback', () => undefined);
});
afterEach(async () => {
  await unmount();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);

const refusal = (error: ErrorKey, more: { reference?: string; field?: string } = {}) =>
  ({ ok: false, error, ...more }) as const;

let save = heldAction<ActionResult<number>>();
function SaveForm() {
  const command = useCommand(save.action);
  const { fieldError, formFailure } = useFieldFailure(command.failure, ['phone']);
  return (
    <>
      <Field id="phone" label="Phone" error={fieldError('phone')}>
        <Input name="phone" />
      </Field>
      <button
        type="button"
        onClick={() => {
          command.run({ phone: '1' }, () => undefined);
        }}
      >
        Save
      </button>
      <span>{command.pending ? 'saving' : 'still'}</span>
      <FailureMessage failure={formFailure} />
    </>
  );
}

/** The last request for the file, answered. */
const answerFile = (response: Response) => file.answer(calls() - 1, response);
let before = 0;
const calls = () => file.action.mock.calls.length + before;
beforeEach(() => {
  save = heldAction();
});
afterEach(() => {
  before = calls();
});

describe('a refused press on a form', () => {
  it('says its own sentence once the file is here, and shows nothing half-said before', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    await click(button('Save'));
    await save.answer(0, refusal('quote_expired'));
    // The answer is here and the words are not: the press still counts as on its way.
    expect(alerts()).toEqual([]);
    expect(document.body.textContent).toContain('saving');
    await answerFile(here());
    await settled();
    expect(alerts()).toEqual([en.errors.quote_expired]);
  });

  it('says that nothing was saved when the file cannot be had', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    await click(button('Save'));
    await save.answer(0, refusal('quote_expired'));
    await answerFile(new Response(null, { status: 404 }));
    await settled();
    expect(alerts()).toEqual([en.errors.not_saved]);
  });

  it('keeps the words it was read out with when the file comes after the wait', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await click(button('Save'));
    await save.answer(0, refusal('quote_expired'));
    await acted(() => {
      vi.advanceTimersByTime(4_000);
    });
    vi.useRealTimers();
    await settled();
    expect(alerts()).toEqual([en.errors.not_saved]);
    const alert = document.querySelector('[role="alert"]');
    await answerFile(here());
    await settled();
    expect(document.querySelector('[role="alert"]')).toBe(alert);
    expect(alerts()).toEqual([en.errors.not_saved]);
    // The next try has the words.
    await click(button('Save'));
    await save.answer(1, refusal('quote_expired'));
    await settled();
    expect(alerts()).toEqual([en.errors.quote_expired]);
  });

  it('puts the sentence under its field and moves there', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    await click(button('Save'));
    await save.answer(0, refusal('phone_invalid', { field: 'phone' }));
    expect(document.querySelector('#phone-error')).toBeNull();
    await answerFile(here());
    await settled();
    expect(document.querySelector('#phone-error')?.textContent).toBe(en.errors.phone_invalid);
    expect(document.activeElement?.id).toBe('phone');
  });

  it('is said at once when it is of the short set, with its reference', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    await click(button('Save'));
    await save.answer(0, refusal('internal', { reference: 'ABC123' }));
    await settled();
    expect(alerts()).toEqual([`${en.errors.internal}Reference: ABC123`]);
    expect(file.action).not.toHaveBeenCalled();
  });

  it('never claims that nothing was saved when the answer got lost', async () => {
    await mount(
      <Staff>
        <SaveForm />
      </Staff>,
    );
    save.action.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await click(button('Save'));
    await settled();
    expect(alerts()).toEqual([en.errors.connection_lost]);
    expect(en.errors.connection_lost).not.toMatch(/saved/i);
  });
});

describe('a failure that is on the page from the start', () => {
  it('comes with its sentence from the server, and waits for no file', async () => {
    const page = (
      <Staff>
        <FailureMessage failure={firstFailure(refusal('quote_expired'))} />
      </Staff>
    );
    await mountAfter(page, () => {
      expect(alerts()).toEqual([en.errors.quote_expired]);
    });
    expect(alerts()).toEqual([en.errors.quote_expired]);
    expect(file.action).not.toHaveBeenCalled();
  });

  it('asks for the file itself when nothing brought its sentence, two at once by one request', async () => {
    const failure = (error: string) => ({ error, attempt: 0 });
    const page = (
      <Staff>
        <FailureMessage failure={failure('quote_expired')} />
        <FailureMessage failure={failure('not_found')} />
      </Staff>
    );
    await mountAfter(page, () => undefined);
    expect(alerts()).toEqual([]);
    expect(file.action).toHaveBeenCalledTimes(1);
    await answerFile(here());
    await settled();
    expect(alerts()).toEqual([en.errors.quote_expired, en.errors.not_found]);
  });

  it('never shows a key: one nobody has words for reads as the general sentence', async () => {
    await mount(
      <Staff>
        <FailureMessage failure={{ error: 'reason_of_a_later_release', attempt: 0 }} />
      </Staff>,
    );
    await answerFile(here());
    await settled();
    expect(alerts()).toEqual([en.errors.internal]);
  });
});

describe('a fact a record gives in the same words', () => {
  it('is on the page with the sentences the page brought', () => {
    const own = { errors: { knowledge_file_rejected: 'We could not read it.' } };
    const html = renderToStaticMarkup(
      <Staff>
        <AddMessages messages={own}>
          <ErrorFact reason="knowledge_file_rejected" />
          <ErrorFact reason="internal" />
        </AddMessages>
      </Staff>,
    );
    expect(html).toContain('We could not read it.');
    expect(html).toContain(en.errors.internal);
  });

  it('never says that nothing was saved: no press was refused', async () => {
    await mount(
      <Staff>
        <p id="fact">
          <ErrorFact reason="quote_expired" />
        </p>
      </Staff>,
    );
    await answerFile(new Response(null, { status: 404 }));
    await settled();
    expect(document.querySelector('#fact')?.textContent).toBe(en.errors.internal);
  });
});

describe('a failure said in a toast', () => {
  function Toasting() {
    const sayError = useSayError();
    const [said, setSaid] = useState('');
    return (
      <>
        <button
          type="button"
          onClick={() => {
            void errorWords.ready('quote_expired').then(() => {
              setSaid(sayError('quote_expired'));
            });
          }}
        >
          Say
        </button>
        <output>{said}</output>
      </>
    );
  }

  it('has the words that came after the press', async () => {
    await mount(
      <Staff>
        <Toasting />
      </Staff>,
    );
    await click(button('Say'));
    await answerFile(here());
    await settled();
    expect(document.querySelector('output')?.textContent).toBe(en.errors.quote_expired);
  });
});
