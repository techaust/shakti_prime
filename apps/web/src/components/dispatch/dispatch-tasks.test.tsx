// @vitest-environment jsdom
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mountAfter, settled, unmount } from '../../testing/mount';
import type { DispatchFacts } from './dispatch-dialogs';
import { DispatchTasks } from './dispatch-tasks';

vi.mock('./dispatch-dialogs', () => ({ DepartDialog: () => <p>The form</p> }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/inventory/dispatch/1',
}));
vi.mock('../files/use-open-file', () => ({
  useOpenFile: () => ({ open: vi.fn(), opening: false, failure: undefined }),
}));

const page = (
  <DispatchTasks
    dispatch={{ id: 'd', entityId: 1, dispatchNo: 41, state: 'ready' } as unknown as DispatchFacts}
    packageIds={[]}
    photoLimit={{ contentTypes: [], maxBytes: 0 }}
    start="depart"
  >
    <p>The page</p>
  </DispatchTasks>
);

afterEach(unmount);

describe('a form the address asks for', () => {
  it('opens in the browser alone, so the page the server drew is the one React finds', async () => {
    const drawn = renderToString(
      <NextIntlClientProvider locale="en" messages={en}>
        {page}
      </NextIntlClientProvider>,
    );
    expect(drawn).toContain('The page');
    expect(drawn).not.toContain('The form');
    await mountAfter(page, () => undefined);
    await settled();
    expect(document.body.textContent).toContain('The form');
  });
});
