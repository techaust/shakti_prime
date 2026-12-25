import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { drawnForOthers } from './company-look';
import { InViewOnly } from './in-view-only';
import { mountHook } from './mount-hook';
import { CompaniesInViewProvider } from './opened-for';

afterEach(() => {
  vi.unstubAllGlobals();
});

const page = (frame: number[], drawnFor: number[]) =>
  renderToStaticMarkup(
    <CompaniesInViewProvider companies={frame}>
      <InViewOnly companies={drawnFor}>
        <h1>Customers</h1>
      </InViewOnly>
    </CompaniesInViewProvider>,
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

  it('tells the tab, and is only hidden when it was here already', async () => {
    // Outside the frame no company is in view, which stands for the frame's own here.
    const tab = await mountHook(InViewOnly, { companies: [] as number[], children: 'Page' });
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
    await tab.render({ companies: [2, 3], children: 'Page' });
    expect(isValidElement(waits?.())).toBe(true);
    expect(box?.()?.props).toEqual({ className: 'hidden', children: 'Page' });
    expect(drawnForOthers()).toEqual([2, 3]);
    expect(told).toBeGreaterThan(0);

    await tab.render({ companies: [], children: 'Page' });
    expect(waits?.()).toBeNull();
    expect(box?.()?.props.className).toBe('contents');
    expect(drawnForOthers()).toBeUndefined();
    await tab.leave();
  });
});
