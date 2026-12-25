import type { PressOutcomeDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { mountHook } from './mount-hook';

const { pressOutcome, refresh } = vi.hoisted(() => ({
  pressOutcome: vi.fn<(input: { key: string }) => Promise<ActionResult<PressOutcomeDto>>>(),
  refresh: vi.fn(),
}));
vi.mock('../../actions/press', () => ({ pressOutcome }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const { RecordNotice, RecordWatch, useRecord, useRecordCommand } = await import('./record-watch');

const words = en.common.record;
interface Page {
  version: string;
  now: string;
}
const draft: Page = { version: 'draft', now: 'This order is not confirmed yet' };
const cancelled: Page = { version: 'cancelled', now: 'This order is now cancelled' };

beforeEach(() => {
  pressOutcome.mockReset();
  refresh.mockReset();
  vi.stubGlobal('setTimeout', (then: () => void) => setImmediate(then));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** A page with one step, in the watch every record's page has around it. */
async function record(action: (input: unknown, key?: unknown) => Promise<ActionResult<string>>) {
  const onUnsure = vi.fn();
  const done = vi.fn();
  const inWords = (part: ReactNode) => (
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {part}
    </NextIntlClientProvider>
  );
  const usePage = () => ({
    standing: useRecord().standing,
    step: useRecordCommand<string>(action, { onUnsure, reasonFor: 'cancel:1' }),
    // What the notice would draw, as an element: this page draws nothing.
    notice: RecordNotice(),
  });
  const page = await mountHook<Page, ReturnType<typeof usePage>>(
    usePage,
    draft,
    (part, { version, now }) =>
      inWords(
        <RecordWatch
          version={version}
          now={now}
          lastChange={{ at: '2026-12-24T04:45:00.000Z', byName: 'Meera' }}
        >
          {part}
        </RecordWatch>,
      ),
  );
  const drawn = async (what: () => void) => {
    await page.act(what);
    for (let n = 0; n < 12; n += 1) await page.act(() => undefined);
  };
  return {
    page,
    done,
    onUnsure,
    press: () =>
      drawn(() => {
        page.current().step.run({ reason: 'Not wanted' }, (data) => {
          done(data);
        });
      }),
    said: () =>
      renderToStaticMarkup(inWords(page.current().notice))
        .replaceAll('&#x27;', "'")
        .replace(/<[^>]*>/g, ' '),
    /** The one button of the notice, pressed. */
    lookAgain: () =>
      drawn(() => {
        buttonOf(page.current().notice)?.props.onClick();
      }),
  };
}

type Pressable = ReactElement<{ onClick: () => void; children?: ReactNode; action?: ReactNode }>;
function buttonOf(node: ReactNode): Pressable | undefined {
  if (Array.isArray(node)) return node.map(buttonOf).find((found) => found !== undefined);
  if (!isValidElement(node)) return undefined;
  const element = node as Pressable;
  if (typeof element.props.onClick === 'function') return element;
  return buttonOf(element.props.action) ?? buttonOf(element.props.children);
}

const lost = () => Promise.reject<ActionResult<string>>(new TypeError('Failed to fetch'));

describe('the page of a record after a step that was refused', () => {
  it('is read again, and says what the record is now and who changed it', async () => {
    const refused = () => Promise.resolve({ ok: false as const, error: 'conflict' as const });
    const { page, press, said } = await record(refused);
    await press();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(said()).not.toContain('Last changed');
    await page.render(cancelled);
    expect(said()).toContain(cancelled.now);
    expect(said()).toContain('24-12-2026');
    expect(said()).toContain('by Meera');
    await page.leave();
  });

  it('says nothing of a record that is as it was, nor of one its own step moved', async () => {
    const answers: ActionResult<string>[] = [
      { ok: false, error: 'forbidden' },
      { ok: true, data: 'cancelled' },
    ];
    const { page, press, done, said } = await record(() =>
      Promise.resolve(answers.shift() ?? { ok: false, error: 'internal', reference: 'A' }),
    );
    await press();
    expect(said().trim()).toBe('');
    await press();
    expect(done).toHaveBeenCalledWith('cancelled');
    await page.render(cancelled);
    expect(said().trim()).toBe('');
    await page.leave();
  });
});

describe('the page of a record after an answer that was lost', () => {
  it('says that it does not know, offers nothing but to look again, and then goes on', async () => {
    pressOutcome.mockImplementation(() => lost() as never);
    const action = vi.fn(lost);
    const { page, press, done, onUnsure, said, lookAgain } = await record(action);
    await press();
    expect(onUnsure).toHaveBeenCalledTimes(1);
    expect(page.current().standing).toBe('unsure');
    expect(said()).toContain(words.unsure);
    expect(refresh).not.toHaveBeenCalled();
    await lookAgain();
    expect(page.current().standing).toBe('unsure');
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'saved', answer: 'cancelled' } });
    await lookAgain();
    expect(done).toHaveBeenCalledExactlyOnceWith('cancelled');
    expect(page.current().standing).toBe('known');
    expect(action).toHaveBeenCalledTimes(1);
    await page.leave();
  });

  it('says that nothing was saved once it has looked, and reads the record again', async () => {
    pressOutcome.mockImplementationOnce(() => lost() as never);
    pressOutcome.mockImplementationOnce(() => lost() as never);
    pressOutcome.mockImplementationOnce(() => lost() as never);
    pressOutcome.mockImplementationOnce(() => lost() as never);
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'none' } });
    const { page, press, done, said, lookAgain } = await record(vi.fn(lost));
    await press();
    await lookAgain();
    expect(said()).toContain(words.notSaved);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(page.current().standing).toBe('known');
    expect(done).not.toHaveBeenCalled();
    await page.leave();
  });

  it('keeps the reason that was typed while nobody knows, and lets it go once it was saved', async () => {
    pressOutcome.mockImplementation(() => lost() as never);
    const answers = [lost, () => Promise.resolve({ ok: true as const, data: 'cancelled' })];
    const { page, press, lookAgain } = await record(() => (answers.shift() ?? lost)());
    expect(page.current().step.typed).toBe('');
    await press();
    expect(page.current().step.typed).toBe('Not wanted');
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'none' } });
    await lookAgain();
    expect(page.current().step.typed).toBe('Not wanted');
    await press();
    expect(page.current().step.typed).toBe('');
    await page.leave();
  });

  it('has one owner of the doubt: once it was found, the next press is a press of its own', async () => {
    pressOutcome.mockImplementation(() => lost() as never);
    const keys: unknown[] = [];
    const answers = [lost, () => Promise.resolve({ ok: true as const, data: 'PI-2' })];
    const { page, press, done, lookAgain } = await record((_input, key) => {
      keys.push(key);
      return (answers.shift() ?? lost)();
    });
    await press();
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'saved', answer: 'PI-1' } });
    await lookAgain();
    expect(done.mock.calls.map(([said]) => said as string)).toEqual(['PI-1']);
    // The red line of the lost answer goes with the doubt.
    expect(page.current().step.failure).toBeUndefined();
    expect(page.current().step.unsure).toBe(false);
    await press();
    expect(done.mock.calls.map(([said]) => said as string)).toEqual(['PI-1', 'PI-2']);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
    await page.leave();
  });

  it('sends the next press anew after nothing was saved, and says only what that one did', async () => {
    pressOutcome.mockImplementation(() => lost() as never);
    const keys: unknown[] = [];
    const answers = [lost, () => Promise.resolve({ ok: true as const, data: 'PI-2' })];
    const { page, press, done, lookAgain } = await record((_input, key) => {
      keys.push(key);
      return (answers.shift() ?? lost)();
    });
    await press();
    pressOutcome.mockResolvedValue({ ok: true, data: { state: 'none' } });
    await lookAgain();
    expect(page.current().step.failure).toBeUndefined();
    await press();
    expect(done.mock.calls.map(([said]) => said as string)).toEqual(['PI-2']);
    expect(keys).toHaveLength(2);
    expect(keys[1]).not.toBe(keys[0]);
    await page.leave();
  });
});
