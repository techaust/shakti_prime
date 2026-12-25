// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { button, click, mountAfterWhole, settled, unmount } from '../../../testing/mount';
import { SheetNotRead } from './sheet-not-read';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

afterEach(unmount);

it('says in the server’s own page that the sheet was not read, and reads it anew', async () => {
  let first = '';
  await mountAfterWhole(
    <SheetNotRead title="Not read" failure={{ error: 'internal', attempt: 1 }} />,
    () => {
      first = document.body.textContent;
    },
  );
  expect(first).toContain('Not read');
  expect(first).toContain(en.errors.internal);
  await vi.waitFor(async () => {
    await settled();
    await click(button(en.common.tryAgain));
    expect(refresh).toHaveBeenCalled();
  });
});
