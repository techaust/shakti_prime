// @vitest-environment jsdom
import type * as Kit from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { acted, button, click, mount, press, settled, unmount } from '../../../testing/mount';
import { CountMore } from './count-more';
import { CountFailure } from './count-tasks';
import { PostCountButton } from './review-buttons';
import { ReviewTasks } from './review-tasks';

// The forms that cancel and post a count are fetched when they are asked for: a slow line loses no
// press, and none at all is said, with the page and the keyboard's place kept.

const actions = vi.hoisted(() => ({
  getStockCountReview: vi.fn(),
  cancelStockCount: vi.fn(),
  postStockCount: vi.fn(),
  recountStockCount: vi.fn(),
}));
vi.mock('../../../actions/stock-counts', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
const said = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
const signal = vi.hoisted(() => ({ until: Promise.resolve() }));
vi.mock('@shakti/ui', async (original) => {
  const kit = await original<typeof Kit>();
  return {
    ...kit,
    toast: said,
    useDeferredPart: <T,>(load: () => Promise<T>) =>
      kit.useDeferredPart(async () => {
        await signal.until;
        return load();
      }),
  };
});

const words = en.inventory.counts;
const more = () => {
  const found = document.querySelector<HTMLButtonElement>('button[aria-label="More"]');
  if (found === null) throw new Error('no More');
  return found;
};
const dialog = () => document.querySelector('[role=dialog], [role=alertdialog]');
const shows = (text: string) =>
  vi.waitFor(async () => {
    await settled();
    expect(dialog()?.textContent).toContain(text);
  });
const noSignal = () => {
  signal.until = Promise.reject(new Error('offline'));
  signal.until.catch(() => undefined);
};

const show = (state: 'open' | 'counting' = 'counting') =>
  mount(
    <ReviewTasks entityId={1} countId="c" state={state} changes={1} itemsDiffer={1} missing={[]}>
      <CountFailure />
      <CountMore label="More" links={[]} cancels />
      <PostCountButton>Post it</PostCountButton>
    </ReviewTasks>,
  );
/** Opens the menu, then chooses Cancel the count from it. */
async function chooseCancel(): Promise<void> {
  await click(more());
  await settled();
  // Once the menu is here, its own button opens it, by the keyboard as by the pointer.
  if (document.querySelector('[role=menuitem]') === null) await press('Enter');
  const item = await vi.waitFor(async () => {
    await settled();
    const found = document.querySelector<HTMLElement>('[role=menuitem]');
    if (found === null) throw new Error('the menu is not open');
    return found;
  });
  await click(item);
}

beforeEach(() => {
  signal.until = Promise.resolve();
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('cancelling a count', () => {
  it('opens its form when it arrives, however late', async () => {
    await show();
    let back: () => void = () => undefined;
    signal.until = new Promise<void>((resolve) => {
      back = resolve;
    });
    await chooseCancel();
    await settled();
    expect(dialog()).toBeNull();
    await acted(back);
    await shows(words.review.cancel.intro);
  });

  it('says so with no signal, and opens on the next press', async () => {
    await show();
    noSignal();
    await chooseCancel();
    await settled();
    expect(said.error).toHaveBeenCalledWith(en.common.openFailed);
    expect(document.activeElement).toBe(more());
    signal.until = Promise.resolve();
    await chooseCancel();
    await shows(words.review.cancel.intro);
  });
});

describe('cancelling a count that nobody had started when the page was read', () => {
  it('reads it again, then asks', async () => {
    actions.getStockCountReview.mockResolvedValue({ ok: true, data: { count: { state: 'open' } } });
    await show('open');
    await chooseCancel();
    await shows(words.review.cancel.intro);
  });

  it('says that someone has started since, and asks nothing', async () => {
    actions.getStockCountReview.mockResolvedValue({
      ok: true,
      data: { count: { state: 'counting' } },
    });
    await show('open');
    await chooseCancel();
    await vi.waitFor(async () => {
      await settled();
      expect(said.error).toHaveBeenCalledWith(words.cancelMovedOn);
    });
    expect(dialog()).toBeNull();
  });

  it('says on the page why it could not be read, and reads it again on the next press', async () => {
    actions.getStockCountReview.mockResolvedValue({ ok: false, error: 'connection_lost' });
    await show('open');
    await chooseCancel();
    const alert = () => document.querySelector('[role="alert"]')?.textContent;
    await vi.waitFor(async () => {
      await settled();
      expect(alert()).toBe(en.errors.answer_lost);
    });
    expect(dialog()).toBeNull();
    actions.getStockCountReview.mockResolvedValue({ ok: true, data: { count: { state: 'open' } } });
    await chooseCancel();
    await shows(words.review.cancel.intro);
    expect(alert()).toBeUndefined();
  });
});

describe('posting a count', () => {
  const post = () => button('Post it');

  it('waits at its button, and opens when the form arrives', async () => {
    await show();
    let back: () => void = () => undefined;
    signal.until = new Promise<void>((resolve) => {
      back = resolve;
    });
    await click(post());
    expect(post().getAttribute('aria-busy')).toBe('true');
    await acted(back);
    await shows(words.review.post.title);
  });

  it('says so with no signal, and opens on the next press', async () => {
    await show();
    noSignal();
    await click(post());
    await settled();
    expect(said.error).toHaveBeenCalledWith(en.common.openFailed);
    expect(document.activeElement).toBe(post());
    signal.until = Promise.resolve();
    await click(post());
    await shows(words.review.post.title);
  });
});
