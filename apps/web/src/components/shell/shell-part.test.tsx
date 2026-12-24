import type * as Navigation from 'next/navigation';
import { redirect } from 'next/navigation';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const here = vi.hoisted(() => ({ pathname: '/orders', search: '' }));
vi.mock('next/navigation', async (original) => ({
  ...(await original<typeof Navigation>()),
  usePathname: () => here.pathname,
  useSearchParams: () => new URLSearchParams(here.search),
}));

import { ShellNotFound } from './shell-not-found';
import { PartBoundary } from './shell-part';

describe('a part of the shell that fails while it is drawn', () => {
  it('is drawn no more and says so once', () => {
    const onFail = vi.fn();
    const boundary = new PartBoundary({ onFail, children: 'panel' });
    expect(boundary.render()).toBe('panel');
    boundary.state = PartBoundary.getDerivedStateFromError(new Error('no such chunk'));
    boundary.componentDidCatch();
    expect(boundary.render()).toBeNull();
    expect(onFail).toHaveBeenCalledTimes(1);
  });
});

describe('a redirect out of a part of the shell', () => {
  it('is left to Next.js, as a change of company ends in one', () => {
    let thrown: unknown;
    try {
      redirect('/home');
    } catch (error) {
      thrown = error;
    }
    expect(() => PartBoundary.getDerivedStateFromError(thrown)).toThrow('NEXT_REDIRECT');
  });
});

describe("the shell's not-found page", () => {
  const drawn = (pathname: string, search = '') => {
    Object.assign(here, { pathname, search });
    return renderToStaticMarkup(<ShellNotFound looking="looking">not here</ShellNotFound>);
  };
  const id = '01990000-0000-7000-8000-000000000001';

  it('says that it is looking, in the region that then says the answer', () => {
    for (const page of [drawn(`/orders/1/${id}`), drawn('/quotes/new', `company=1&lead=${id}`)]) {
      expect(page).toMatch(/^<div role="status" class="[^"]*">looking<\/div>$/);
    }
  });

  it('says at once that any other address leads nowhere', () => {
    expect(drawn('/orders')).toBe('not here');
    expect(drawn('/admin/users')).toBe('not here');
  });
});
