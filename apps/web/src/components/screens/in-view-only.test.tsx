import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawnForOthers } from './company-look';
import { InViewOnly } from './in-view-only';
import { mountHook } from './mount-hook';
import { PageOfProvider } from './opened-for';
import { PERSON_LOOK } from './this-page';

afterEach(() => {
  vi.unstubAllGlobals();
});

const page = (frame: number[], drawnFor: number[], person = 'asha') =>
  renderToStaticMarkup(
    <PageOfProvider person="asha" companies={frame}>
      <InViewOnly person={person} companies={drawnFor}>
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
    const tab = await mountHook(InViewOnly, {
      person: '',
      companies: [] as number[],
      children: 'Page',
    });
    const [waits, box] = [0, 1].map(
      (at) => () =>
        (tab.current() as ReactElement<{ children: ReactNode[] }>).props.children[
          at
        ] as ReactElement<{ className: string; children: ReactNode }> | null,
    );
    expect(waits?.()).toBeNull();
    expect(box?.()?.props).toEqual({ className: 'contents', children: 'Page' });
    expect(drawnForOthers()).toBeUndefined();

    let told = 0;
    window.addEventListener('shakti:company-look', () => {
      told += 1;
    });
    await tab.render({ person: '', companies: [2, 3], children: 'Page' });
    expect(isValidElement(waits?.())).toBe(true);
    expect(box?.()?.props).toEqual({ className: 'hidden', children: 'Page' });
    expect(drawnForOthers()).toEqual([2, 3]);
    expect(told).toBeGreaterThan(0);

    await tab.render({ person: '', companies: [], children: 'Page' });
    expect(waits?.()).toBeNull();
    expect(box?.()?.props.className).toBe('contents');
    expect(drawnForOthers()).toBeUndefined();

    // Another person's: the tab is covered, and does not take it for a change of company.
    let covered = 0;
    window.addEventListener(PERSON_LOOK, () => {
      covered += 1;
    });
    await tab.render({ person: 'birju', companies: [2], children: 'His page' });
    // Nor is it put in the place of the page kept here, with what is typed in it.
    expect(box?.()?.props).toEqual({ className: 'hidden', children: 'Page' });
    expect(drawnForOthers()).toBeUndefined();
    expect(covered).toBeGreaterThan(0);
    await tab.leave();
  });
});
