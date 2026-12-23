import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Page, type PageProps } from './page';

vi.mock('next/navigation', () => ({ usePathname: () => '/orders' }));

const draw = (props: Partial<PageProps>) =>
  renderToStaticMarkup(
    <Page title="Sales orders" {...props}>
      <p>The list</p>
    </Page>,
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
