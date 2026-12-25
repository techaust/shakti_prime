import type { Principal } from '@shakti/contracts';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { asOpenedFor } from '../../opened-for-request';
import { sentWith } from '../../opened-for';
import { openedForHeader } from '../../opened-for-said';
import { stubBrowser } from './mount-hook';
import { PageOfProvider } from './opened-for';
import { coverPage, isCovered, thisPage } from './this-page';
import { useCommand } from './use-command';

const KEY = '0190e5a0-0000-4000-8000-000000000001';
const ASHA = 'asha';
const BIRJU = 'birju';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what a form sends beside its input', () => {
  it('is its key with whose page it is and its companies, or the key alone outside the BOS', () => {
    const page = { person: ASHA, companies: [1, 2] };
    expect(sentWith(KEY, page)).toEqual({ key: KEY, person: ASHA, openedFor: [1, 2] });
    expect(sentWith(undefined, page)).toEqual({ person: ASHA, openedFor: [1, 2] });
    expect(sentWith(KEY, undefined)).toBe(KEY);
  });

  it('stays as it was when the page is drawn again for others around it', async () => {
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
    const draw = (person: string, companies: number[], form = 'first') =>
      act(async () => {
        root.render(
          <PageOfProvider person={person} companies={companies}>
            <Form key={form} />
          </PageOfProvider>,
        );
        await Promise.resolve();
      });
    const send = () =>
      act(async () => {
        run?.();
        await new Promise((resolve) => setImmediate(resolve));
      });
    await draw(ASHA, [1]);
    expect(isCovered()).toBe(false);
    await draw(BIRJU, [2]);
    // The frame names the other person now: the page is covered before that is painted.
    expect(isCovered()).toBe(true);
    expect(thisPage()?.person).toBe(ASHA);
    // Nothing is sent from under it. Were it lifted, this is what the forms would say.
    coverPage(false);
    await send();
    // A form opened afresh is of the company in view then, and still of the person whose tab it is:
    // with the other's name on it, it would be saved as theirs.
    await draw(BIRJU, [2], 'second');
    coverPage(false);
    await send();
    expect(sent).toMatchObject([
      { person: ASHA, openedFor: [1] },
      { person: ASHA, openedFor: [2] },
    ]);
    await act(async () => {
      root.unmount();
      await Promise.resolve();
    });
  });
});

describe('what a call by fetch names', () => {
  const person = { id: ASHA, entityIds: [1, 2] } as unknown as Principal;
  const from = (companies: number[], by = ASHA) =>
    asOpenedFor(new Headers(openedForHeader({ person: by, companies })), person);
  const named = (value: string) =>
    asOpenedFor(new Headers({ 'x-shakti-opened-for': value }), person);

  it('narrows the person to the companies, and never widens', () => {
    expect(from([1])).toMatchObject({ id: ASHA, entityIds: [1] });
    expect(from([1, 2])).toMatchObject({ id: ASHA, entityIds: [1, 2] });
    expect(from([3])).toBe('company_changed');
    expect(from([1, 3])).toBe('company_changed');
  });

  it('asks for the companies, and reads them only as company numbers', () => {
    expect(from([])).toBe('company_changed');
    for (const value of ['', 'all', '1,', '1.5', '0', '-1', '1|2']) {
      expect(named(`${ASHA};${value}`)).toBe('company_changed');
    }
  });

  it('is refused for a page of somebody else, and for one that does not say whose it is', () => {
    expect(from([1], BIRJU)).toBe('person_changed');
    for (const value of ['', '1,2', ';1', `${BIRJU};1`, ` ;1`]) {
      expect(named(value)).toBe('person_changed');
    }
    expect(asOpenedFor(new Headers(), person)).toBe('person_changed');
  });
});
