import type { QuoteDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { mountHook } from '../screens/mount-hook';

const { getQuote } = vi.hoisted(() => ({
  getQuote: vi.fn<(input: unknown) => Promise<ActionResult<QuoteDto>>>(),
}));
vi.mock('../../actions/quotes', () => ({ getQuote }));
const { PDF_POLL_MS, PDF_POLL_TRIES, useQuoteDocument } = await import('./use-quote-document');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  getQuote.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const draft = { entityId: 2, id: 'q', state: 'draft', pdfFileId: null } as unknown as QuoteDto;
const mount = (arrived: (quote: QuoteDto) => void) =>
  mountHook((quote: QuoteDto) => useQuoteDocument(quote, arrived), draft);

describe('waiting for the document of a quote', () => {
  it('reads the quote again until its document is there', async () => {
    const ready = { ...draft, pdfFileId: 'file' };
    getQuote.mockResolvedValue({ ok: true, data: ready });
    const arrived = vi.fn();
    const page = await mount(arrived);
    expect(getQuote).not.toHaveBeenCalled();
    await page.act(() => vi.advanceTimersByTime(PDF_POLL_MS));
    expect(arrived).toHaveBeenCalledWith(ready);
    await page.render(ready);
    await page.act(() => vi.advanceTimersByTime(PDF_POLL_MS * 2));
    expect(getQuote).toHaveBeenCalledTimes(1);
    await page.leave();
  });

  it('drops an answer that comes after the quote moved on', async () => {
    let answer!: (result: ActionResult<QuoteDto>) => void;
    getQuote.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const arrived = vi.fn();
    const page = await mount(arrived);
    await page.act(() => vi.advanceTimersByTime(PDF_POLL_MS));
    await page.render({ ...draft, state: 'withdrawn' });
    await page.act(() => {
      answer({ ok: true, data: draft });
    });
    expect(arrived).not.toHaveBeenCalled();
    await page.leave();
  });

  it('says after a while that it takes too long, and asks no more', async () => {
    getQuote.mockResolvedValue({ ok: true, data: draft });
    const page = await mount(vi.fn());
    for (let n = 0; n < PDF_POLL_TRIES; n += 1) {
      expect(page.current()).toBe(false);
      await page.act(() => vi.advanceTimersByTime(PDF_POLL_MS));
    }
    expect(page.current()).toBe(true);
    await page.act(() => vi.advanceTimersByTime(PDF_POLL_MS));
    expect(getQuote).toHaveBeenCalledTimes(PDF_POLL_TRIES);
    await page.leave();
  });
});
