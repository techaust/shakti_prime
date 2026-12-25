// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '../testing/mount';
import { KeepPageName } from './page-name';

// Next.js takes the old name off the tab before the new one is drawn. These do the same to the
// head, in the order React does it: a new name goes before the first one it finds.

const given = (words: string) => {
  const title = document.createElement('title');
  title.text = words;
  document.head.insertBefore(title, document.head.querySelector('title'));
  return title;
};
/** What the page's own work queued behind the change finds. */
const next = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

beforeEach(async () => {
  document.head.replaceChildren();
  window.history.replaceState(null, '', '/hr/incentives');
});
afterEach(async () => {
  await unmount();
});

describe('the name of the page', () => {
  it('stays while a list is searched, and gives way to the new one', async () => {
    const before = given('Incentives · Shakti Prime');
    await mount(<KeepPageName />);
    window.history.replaceState(null, '', '/hr/incentives?q=ravi');
    before.remove();
    expect(document.title).toBe('');
    // Before any other task of the page: a promise is the first that runs after the change.
    await Promise.resolve();
    expect(document.title).toBe('Incentives · Shakti Prime');
    given('Incentives of Ravi · Shakti Prime');
    expect(document.title).toBe('Incentives of Ravi · Shakti Prime');
    await next();
    expect(document.querySelectorAll('title')).toHaveLength(1);
    expect(document.title).toBe('Incentives of Ravi · Shakti Prime');
  });

  it('is the heading of another page until its own name comes', async () => {
    const before = given('Incentives · Shakti Prime');
    await mount(
      <>
        <KeepPageName />
        <h1>Salary sheets</h1>
      </>,
    );
    window.history.replaceState(null, '', '/hr/salary-sheets');
    before.remove();
    await next();
    expect(document.title).toBe('Salary sheets');
    const after = given('Salary sheets · Shakti Prime');
    await next();
    // The name of the page that is open now is the one kept from here on.
    after.remove();
    await next();
    expect(document.title).toBe('Salary sheets · Shakti Prime');
  });

  it('leaves nothing behind when the app goes', async () => {
    given('Incentives · Shakti Prime').remove();
    await mount(<KeepPageName />);
    await unmount();
    expect(document.querySelectorAll('title')).toHaveLength(0);
  });
});
