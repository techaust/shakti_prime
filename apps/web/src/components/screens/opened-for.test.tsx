import type { Principal } from '@shakti/contracts';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { asOpenedFor } from '../../opened-for-request';
import { openedForHeader } from '../../opened-for';
import { stubBrowser } from './mount-hook';
import { CompaniesInViewProvider } from './opened-for';
import { sentWith, useCommand } from './use-command';

const KEY = '0190e5a0-0000-4000-8000-000000000001';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what a form sends beside its input', () => {
  it('is its key with the companies it was opened for, or the key alone outside the BOS', () => {
    expect(sentWith(KEY, [1, 2])).toEqual({ key: KEY, openedFor: [1, 2] });
    expect(sentWith(KEY, [])).toBe(KEY);
  });

  it('keeps those companies when the page is drawn again for another one around it', async () => {
    const { document } = stubBrowser();
    const sent: unknown[] = [];
    const action = (_input: unknown, beside?: unknown): Promise<ActionResult<null>> => {
      sent.push(beside);
      return Promise.resolve({ ok: true, data: null });
    };
    let run: (() => void) | undefined;
    function Form() {
      const command = useCommand(action);
      run = () => {
        command.run({}, () => undefined);
      };
      return null;
    }
    const root = createRoot(
      Object.assign(new EventTarget(), {
        nodeType: 1,
        tagName: 'DIV',
        namespaceURI: 'http://www.w3.org/1999/xhtml',
        textContent: '',
        ownerDocument: document,
      }) as unknown as Element,
    );
    const draw = (companies: number[], form = 'first') =>
      act(async () => {
        root.render(
          createElement(CompaniesInViewProvider, {
            companies,
            children: createElement(Form, { key: form }),
          }),
        );
        await Promise.resolve();
      });
    const send = () =>
      act(async () => {
        run?.();
        await new Promise((resolve) => setImmediate(resolve));
      });
    await draw([1]);
    await draw([2]);
    await send();
    // A form opened afresh is of the company in view then.
    await draw([2], 'second');
    await send();
    expect(sent).toMatchObject([{ openedFor: [1] }, { openedFor: [2] }]);
    await act(async () => {
      root.unmount();
      await Promise.resolve();
    });
  });
});

describe('the companies a call by fetch names', () => {
  const person = { entityIds: [1, 2] } as unknown as Principal;
  const from = (companies: number[]) =>
    asOpenedFor(new Headers(openedForHeader(companies)), person);

  it('narrow the person to them, and never widen', () => {
    expect(from([1])?.entityIds).toEqual([1]);
    expect(from([1, 2])?.entityIds).toEqual([1, 2]);
    expect(from([3])).toBeUndefined();
    expect(from([1, 3])).toBeUndefined();
  });

  it('are asked for, and read only as company numbers', () => {
    expect(from([])).toBeUndefined();
    for (const value of ['', 'all', '1,', '1.5', '0', '-1', '1;2']) {
      expect(asOpenedFor(new Headers({ 'x-shakti-opened-for': value }), person)).toBeUndefined();
    }
  });
});
