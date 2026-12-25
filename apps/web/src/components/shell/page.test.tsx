import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PageLayout, type PageProps } from './page-layout';

vi.mock('next/navigation', () => ({ usePathname: () => '/orders' }));

const draw = (props: Partial<PageProps>) =>
  renderToStaticMarkup(
    <PageLayout title="Sales orders" {...props}>
      <p>The list</p>
    </PageLayout>,
  );

describe('the bar of a page’s buttons', () => {
  it('stands only where there is a button to draw', () => {
    expect(draw({ primary: <button type="button">Add order</button> })).toContain(
      'data-action-bar',
    );
    expect(draw({ secondary: <button type="button">Export</button> })).toContain('data-action-bar');
    const none = draw({});
    expect(none).not.toContain('data-action-bar');
    // `may && <Button/>` for a person who may not.
    for (const nothing of [false, null, undefined, '']) {
      expect(
        draw({ primary: nothing, secondary: nothing, actions: nothing, description: nothing }),
      ).toBe(none);
    }
  });
});

describe('the bar of a phone with large text', () => {
  it('lets its buttons go one under another, and the page keep its foot clear of them', () => {
    const page = draw({
      primary: <button type="button">Add order</button>,
      secondary: <button type="button">Export</button>,
    });
    expect(page).toMatch(/data-action-bar[^>]*><div data-action-row/);
    // The bar's own width decides, in the size of the text, so it is the box that is measured.
    const styles = readFileSync(new URL('../../app/globals.css', import.meta.url), 'utf8');
    expect(styles).toMatch(/\[data-action-bar\] \{\s*@apply [^;]*foot-bar:@container /);
    expect(styles).toMatch(
      /@container \(width < 15rem\) \{\s*\[data-action-row\] \{\s*@apply flex-wrap;/,
    );
    expect(page).toContain('data-bar-page');
    // A page without a bar keeps no room for one.
    expect(draw({})).not.toContain('data-bar-page');
  });
});

describe('the page’s header', () => {
  it('has the other button, then the main one, and More last', () => {
    const page = draw({
      more: <button type="button">More</button>,
      primary: <button type="button">Add order</button>,
      secondary: <button type="button">Export</button>,
    });
    const places = ['Export', 'Add order', 'More'].map((word) => page.indexOf(`>${word}<`));
    expect(places).toEqual([...places].sort((a, b) => a - b));
    expect(places[0]).toBeGreaterThan(0);
  });

  it('keeps More beside the title where there is no other button', () => {
    const more = <button type="button">More</button>;
    expect(draw({ more })).toMatch(/justify-between[^"]*flex-nowrap/);
    expect(draw({ more, primary: more })).not.toContain(
      'justify-between gap-x-4 gap-y-3 flex-nowrap',
    );
  });

  it('keeps the way back 44 px high on a phone and as near the title as on a wide screen', () => {
    const page = draw({ back: { href: '/orders', label: 'Orders' } });
    expect(page).toMatch(/<a class="[^"]*max-md:min-h-control-phone[^"]*max-md:-mb-3/);
    // It lies over the title's empty edge, not under it, so that all of it can be pressed.
    expect(page).toMatch(/<a class="[^"]*relative/);
  });
});

describe('the bar of a form', () => {
  const form = (note?: string, failure?: string) =>
    renderToStaticMarkup(
      <PageLayout
        title="Our hours"
        primary={<button type="button">Save</button>}
        form={{ count: null, noCount: null, note, failure, headerRef: null, barRef: null }}
      >
        <p>The form</p>
      </PageLayout>,
    );

  it('has a place for a note, at the buttons', () => {
    const noted = form('Everyone sees the new hours at once');
    expect(noted).toMatch(/data-action-bar.*Everyone sees the new hours at once.*Save/);
    expect(form()).not.toContain('<p class="text-text-muted');
  });

  it('says there what a save could not do (P7)', () => {
    expect(form(undefined, 'The answer did not arrive')).toMatch(
      /data-action-bar.*The answer did not arrive.*Save/,
    );
  });
});
