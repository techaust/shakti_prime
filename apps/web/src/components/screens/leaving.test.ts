import { describe, expect, it } from 'vitest';
import { leavesFor, type ClickedLink, type LinkClick } from './leaving';

const PAGE = new URL('http://localhost:3031/admin/roles/store_manager');
const press: LinkClick = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
};
const link = (
  href: string,
  { target = '', download = false }: { target?: string; download?: boolean } = {},
): ClickedLink => {
  const { origin, pathname, search, hash } = new URL(href, PAGE);
  return { origin, pathname, search, hash, target, hasAttribute: () => download };
};

describe('leavesFor', () => {
  it('answers the path of another page of the app, with its query and place', () => {
    expect(leavesFor(press, link('/admin/roles'), PAGE)).toBe('/admin/roles');
    expect(leavesFor(press, link('/leads?view=board#new', { target: '_self' }), PAGE)).toBe(
      '/leads?view=board#new',
    );
    expect(leavesFor(press, link('/admin/roles/store_manager?company=2'), PAGE)).toBe(
      '/admin/roles/store_manager?company=2',
    );
  });

  it('lets a click that keeps this page open go through', () => {
    expect(leavesFor(press, link('#main-content'), PAGE)).toBeUndefined();
    expect(leavesFor(press, link('/leads', { target: '_blank' }), PAGE)).toBeUndefined();
    expect(leavesFor(press, link('/file.csv', { download: true }), PAGE)).toBeUndefined();
    for (const held of ['metaKey', 'ctrlKey', 'shiftKey', 'altKey'] as const) {
      expect(leavesFor({ ...press, [held]: true }, link('/leads'), PAGE)).toBeUndefined();
    }
    expect(leavesFor({ ...press, button: 1 }, link('/leads'), PAGE)).toBeUndefined();
    expect(leavesFor({ ...press, defaultPrevented: true }, link('/leads'), PAGE)).toBeUndefined();
  });

  it('leaves another site to the browser, which asks by itself', () => {
    expect(leavesFor(press, link('https://example.com/admin/roles'), PAGE)).toBeUndefined();
    expect(leavesFor(press, link('mailto:help@example.com'), PAGE)).toBeUndefined();
  });
});
