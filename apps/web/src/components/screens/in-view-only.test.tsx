import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InViewOnly, PageOfProvider } from './opened-for';
import { mountHook } from './mount-hook';
import { PERSON_LOOK } from './this-page';

afterEach(() => {
  vi.unstubAllGlobals();
});

const page = (frame: number[], drawnFor: number[], person = 'asha') =>
  renderToStaticMarkup(
    <PageOfProvider person="asha" companies={frame}>
      <InViewOnly person={person} companies={drawnFor.join()}>
        <h1>Customers</h1>
      </InViewOnly>
    </PageOfProvider>,
  );

describe('a page inside the frame', () => {
  it('is shown at once, with nothing that waits, when both are of the same companies', () => {
    for (const companies of [[1], [1, 2]]) {
      const drawn = page(companies, [...companies]);
      expect(drawn).toContain('<h1>Customers</h1>');
      expect(drawn).not.toContain('aria-busy');
    }
  });

  it('is not shown under the name of another company, nor of all of them', () => {
    for (const [frame, drawnFor] of [
      [[1], [2]],
      [[1, 2], [2]],
      [[1], [1, 2]],
    ] as const) {
      const drawn = page([...frame], [...drawnFor]);
      expect(drawn).not.toContain('Customers');
      expect(drawn).toContain('aria-busy');
    }
  });

  it('is not shown in the frame of another person, whatever the companies', () => {
    for (const drawnFor of [[1], [2]]) {
      const drawn = page([1], drawnFor, 'birju');
      expect(drawn).not.toContain('Customers');
      expect(drawn).toContain('aria-busy');
    }
  });

  it('tells the tab, and is only hidden when it was here already', async () => {
    // Outside the frame are nobody and no company, which stand for the frame's own here.
    const own = { person: '', companies: '', children: 'Page' };
    const tab = await mountHook(InViewOnly, own);
    const [waits, box] = [0, 1].map(
      (at) => () =>
        (tab.current() as ReactElement<{ children: ReactNode[] }>).props.children[
          at
        ] as ReactElement<{
          className: string;
          children: ReactNode;
          'data-company-wait'?: string;
        }> | null,
    );
    expect(waits?.()).toBeNull();
    expect(box?.()?.props).toEqual({ className: 'contents', children: 'Page' });

    let told = 0;
    window.addEventListener('shakti:company-look', () => {
      told += 1;
    });
    await tab.render({ ...own, companies: '2,3' });
    expect(isValidElement(waits?.())).toBe(true);
    expect(box?.()?.props).toEqual({ className: 'hidden', children: 'Page' });
    // What follows the other tabs reads the companies there (`drawnForOthers()`).
    expect(waits?.()?.props['data-company-wait']).toBe('2,3');
    expect(told).toBeGreaterThan(0);

    await tab.render(own);
    expect(waits?.()).toBeNull();
    expect(box?.()?.props.className).toBe('contents');

    // Another person's: the tab is covered, and does not take it for a change of company. Nor is it
    // put in the place of the page kept here, with what is typed in it.
    told = 0;
    let covered = 0;
    window.addEventListener(PERSON_LOOK, () => {
      covered += 1;
    });
    await tab.render({ person: 'birju', companies: '2', children: 'His page' });
    expect(box?.()?.props).toEqual({ className: 'hidden', children: 'Page' });
    expect(waits?.()?.props['data-company-wait']).toBeUndefined();
    expect(told).toBe(0);
    expect(covered).toBeGreaterThan(0);
    await tab.leave();
  });
});
