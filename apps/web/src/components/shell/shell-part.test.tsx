import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const here = vi.hoisted(() => ({ pathname: '/orders', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => here.pathname,
  useSearchParams: () => new URLSearchParams(here.search),
}));

import { ShellNotFound } from './shell-not-found';
import { PartBoundary } from './shell-part';

describe('a part of the shell that fails while it is drawn', () => {
  it('leaves its place to the fallback and says so once', () => {
    const onFail = vi.fn();
    const boundary = new PartBoundary({ onFail, fallback: 'box', children: 'bell' });
    expect(boundary.render()).toBe('bell');
    boundary.state = PartBoundary.getDerivedStateFromError();
    boundary.componentDidCatch();
    expect(boundary.render()).toBe('box');
    expect(onFail).toHaveBeenCalledTimes(1);
  });
});

describe("the shell's not-found page", () => {
  const drawn = (pathname: string, search = '') => {
    Object.assign(here, { pathname, search });
    return renderToStaticMarkup(<ShellNotFound looking="looking">not here</ShellNotFound>);
  };
  const id = '01990000-0000-7000-8000-000000000001';

  it('says that it is looking while the address of a record is looked up', () => {
    expect(drawn(`/orders/1/${id}`)).toBe('looking');
    expect(drawn('/quotes/new', `company=1&lead=${id}`)).toBe('looking');
  });

  it('says at once that any other address leads nowhere', () => {
    expect(drawn('/orders')).toBe('not here');
    expect(drawn('/admin/users')).toBe('not here');
  });
});
