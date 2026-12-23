import { describe, expect, it } from 'vitest';
import type { ActionResult } from '../../actions/result';
import {
  createPicture,
  openInTab,
  RESIGN_AFTER_MS,
  stepOfKey,
  viewOf,
  type SignFile,
  type TabBrowser,
} from './picture';

type Signed = Awaited<ReturnType<SignFile>>;

/** A picture's place whose every signing is answered by the test. */
function setUp(kind = 'image/jpeg') {
  let now = 1_000;
  const signed: { id: string; answer: (result: Signed) => Promise<void> }[] = [];
  const refusals: string[] = [];
  const sign: SignFile = (id) =>
    new Promise((resolve) => {
      signed.push({
        id,
        answer: async (result) => {
          resolve(result);
          await settled();
        },
      });
    });
  const picture = createPicture(
    sign,
    () => now,
    (error) => refusals.push(error),
  );
  return {
    picture,
    sign,
    signed,
    refusals,
    ids: () => signed.map((s) => s.id),
    pass: (ms: number) => {
      now += ms;
    },
    view: () => picture.shown().view,
    /** Answers the last signing with an address of its own; gives the address. */
    async open() {
      const url = `https://files/${String(signed.length)}`;
      await signed.at(-1)?.answer({
        ok: true,
        data: { url, contentType: kind },
      });
      return url;
    },
  };
}

async function settled(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

const refused: ActionResult<never> = { ok: false, error: 'file_missing' };

describe('a picture’s place', () => {
  it('signs nothing before a file is shown, then that file alone', async () => {
    const t = setUp();
    expect(t.ids()).toEqual([]);
    t.picture.show('one');
    expect(t.ids()).toEqual(['one']);
    expect(t.view()).toEqual({ step: 'signing' });
    const url = await t.open();
    expect(t.view()).toEqual({ step: 'picture', url, drawn: false });
    t.picture.drawn(url);
    expect(t.view()).toEqual({ step: 'picture', url, drawn: true });
    expect(t.ids()).toEqual(['one']);
  });

  it('is not signed again when the screen writes its action anew', async () => {
    const t = setUp();
    t.picture.show('one');
    await t.open();
    t.picture.signWith((id) => t.sign(id));
    expect(t.ids()).toEqual(['one']);
    expect(t.view().step).toBe('picture');
  });

  it('forgets the address when it closes, and an answer that comes after', async () => {
    const t = setUp();
    const close = t.picture.show('one');
    await t.open();
    close();
    expect(t.picture.shown()).toEqual({ id: undefined, view: { step: 'signing' } });
    const closeAgain = t.picture.show('one');
    closeAgain();
    await t.open();
    expect(JSON.stringify(t.picture.shown())).not.toContain('https://');
  });

  it('shows the file asked for last, whichever answer comes first', async () => {
    const t = setUp();
    t.picture.show('one')();
    t.picture.show('two');
    const url = await t.open();
    await t.signed[0]?.answer({ ok: true, data: { url: 'https://files/late' } });
    expect(t.picture.shown()).toEqual({
      id: 'two',
      view: { step: 'picture', url, drawn: false },
    });
  });

  it('never lends one file’s picture to another', async () => {
    const t = setUp();
    t.picture.show('one');
    await t.open();
    expect(viewOf(t.picture.shown(), 'one').step).toBe('picture');
    expect(viewOf(t.picture.shown(), 'two')).toEqual({ step: 'signing' });
  });

  it('tells its readers of each change until they stop', async () => {
    const t = setUp();
    let changes = 0;
    const stop = t.picture.subscribe(() => {
      changes += 1;
    });
    t.picture.show('one');
    const url = await t.open();
    expect(changes).toBe(2);
    t.picture.drawn(url);
    t.picture.drawn(url);
    expect(changes).toBe(3);
    stop();
    t.picture.again();
    expect(changes).toBe(3);
  });
});

describe('a picture that does not open', () => {
  it('is signed once more, then says so', async () => {
    const t = setUp();
    t.picture.show('one');
    t.picture.broken(await t.open());
    expect(t.ids()).toEqual(['one', 'one']);
    expect(t.view()).toEqual({ step: 'signing' });
    t.picture.broken(await t.open());
    expect(t.view()).toEqual({ step: 'failed', mayBeDocument: false });
    expect(t.ids()).toHaveLength(2);
  });

  it('counts one failure for one address, drawn on the page and in the dialog', async () => {
    const t = setUp();
    t.picture.show('one');
    const url = await t.open();
    t.picture.broken(url);
    t.picture.broken(url);
    expect(t.ids()).toHaveLength(2);
    await t.open();
    t.picture.broken(url);
    t.picture.drawn(url);
    expect(t.view()).toMatchObject({ step: 'picture', drawn: false });
  });

  it('may lapse again once it has been drawn', async () => {
    const t = setUp();
    t.picture.show('one');
    t.picture.broken(await t.open());
    const url = await t.open();
    t.picture.drawn(url);
    t.picture.broken(url);
    expect(t.ids()).toHaveLength(3);
    expect(t.view().step).toBe('signing');
  });

  it('is signed once for each Try again', async () => {
    const t = setUp();
    t.picture.show('one');
    t.picture.broken(await t.open());
    t.picture.broken(await t.open());
    t.picture.again();
    expect(t.ids()).toHaveLength(3);
    t.picture.broken(await t.open());
    expect(t.view().step).toBe('failed');
    expect(t.ids()).toHaveLength(3);
    t.picture.again();
    const url = await t.open();
    t.picture.drawn(url);
    expect(t.view()).toEqual({ step: 'picture', url, drawn: true });
  });

  it('says our side failed, with its reference, when that is what the action answers', async () => {
    const t = setUp();
    t.picture.show('one');
    await t.signed[0]?.answer({ ok: false, error: 'internal', reference: '8F3K2Q' });
    expect(t.view()).toEqual({
      step: 'failed',
      failure: { error: 'internal', reference: '8F3K2Q', attempt: 1 },
      mayBeDocument: false,
    });
  });

  it('says why its action refused, and counts the refusals', async () => {
    const t = setUp();
    t.picture.show('one');
    await t.signed[0]?.answer(refused);
    expect(t.view()).toEqual({
      step: 'failed',
      failure: { error: 'file_missing', reference: undefined, attempt: 1 },
      mayBeDocument: false,
    });
    t.picture.again();
    await t.signed[1]?.answer({ ok: false, error: 'unauthorized' });
    expect(t.view()).toMatchObject({ failure: { attempt: 2 } });
    expect(t.refusals).toEqual(['file_missing', 'unauthorized']);
  });

  it('says it is the connection when no answer comes at all, not our side', async () => {
    const picture = createPicture(
      () => Promise.reject(new Error('the connection dropped')),
      () => 0,
      () => undefined,
    );
    picture.show('one');
    await settled();
    expect(picture.shown().view).toEqual({ step: 'failed', lost: true, mayBeDocument: false });
  });
});

describe('a file that is no picture', () => {
  it('is offered as a document when its kind says so, and never tried', async () => {
    const t = setUp('application/pdf');
    t.picture.show('receipt');
    await t.open();
    expect(t.view()).toEqual({ step: 'document' });
    expect(t.ids()).toEqual(['receipt']);
  });

  it('is tried when nobody named its kind, and offered at its first failure', async () => {
    const t = setUp();
    t.picture.show('paper');
    await t.signed[0]?.answer({ ok: true, data: { url: 'https://files/paper' } });
    t.picture.broken('https://files/paper');
    expect(t.view()).toEqual({ step: 'failed', mayBeDocument: true });
    // Each signing of a customer's paper is recorded: one look is one signing.
    expect(t.ids()).toEqual(['paper']);
  });

  it('is no document once it was drawn: a later failure says the picture did not open', async () => {
    const t = setUp();
    t.picture.show('paper');
    await t.signed[0]?.answer({ ok: true, data: { url: 'https://files/paper' } });
    t.picture.drawn('https://files/paper');
    t.picture.broken('https://files/paper');
    expect(t.view()).toEqual({ step: 'failed', mayBeDocument: false });
    // Still one look, and one signing on record.
    expect(t.ids()).toEqual(['paper']);
    // The next file has not been drawn yet.
    t.picture.show('other');
    await t.signed[1]?.answer({ ok: true, data: { url: 'https://files/other' } });
    t.picture.broken('https://files/other');
    expect(t.view()).toEqual({ step: 'failed', mayBeDocument: true });
  });

  it('of an unnamed kind is signed again when its address may have lapsed', async () => {
    const t = setUp();
    t.picture.show('paper');
    await t.signed[0]?.answer({ ok: true, data: { url: 'https://files/paper' } });
    t.pass(RESIGN_AFTER_MS);
    t.picture.broken('https://files/paper');
    expect(t.ids()).toEqual(['paper', 'paper']);
  });
});

describe('See it larger', () => {
  it('draws the same address while it is young, and signs again after ten minutes', async () => {
    const t = setUp();
    t.picture.show('one');
    const url = await t.open();
    t.pass(RESIGN_AFTER_MS - 1);
    t.picture.reopen();
    expect(t.ids()).toHaveLength(1);
    expect(t.view()).toMatchObject({ url });
    t.pass(1);
    t.picture.reopen();
    expect(t.ids()).toHaveLength(2);
    await t.open();
    t.picture.reopen();
    expect(t.ids()).toHaveLength(2);
  });

  it('asks for nothing while the picture is on its way or did not open', async () => {
    const t = setUp();
    t.picture.show('one');
    t.pass(RESIGN_AFTER_MS);
    t.picture.reopen();
    await t.signed[0]?.answer(refused);
    t.picture.reopen();
    expect(t.ids()).toHaveLength(1);
  });
});

describe('Open the file', () => {
  /** A browser that opens a tab, or blocks it. */
  function testBrowser(blocks = false) {
    const steps: string[] = [];
    const tab = {
      opener: 'this page' as unknown,
      location: { href: 'about:blank' },
      close: () => steps.push('closed'),
    };
    const browser: TabBrowser = {
      open: (url, target) => {
        steps.push(`${url} ${target}`);
        return blocks ? null : tab;
      },
      location: { assign: (url) => steps.push(`here ${url}`) },
    };
    return { browser, tab, steps };
  }
  const paper: SignFile = (id) =>
    Promise.resolve({ ok: true, data: { url: `https://files/${id}` } });

  it('opens a tab at the press, with no way back to this page, by the screen’s own action', async () => {
    const { browser, tab, steps } = testBrowser();
    const opening = openInTab('paper', paper, browser);
    expect(steps).toEqual(['about:blank _blank']);
    expect(tab.opener).toBeNull();
    expect(await opening).toBeUndefined();
    expect(tab.location.href).toBe('https://files/paper');
  });

  it('opens here when the browser blocks the tab', async () => {
    const { browser, steps } = testBrowser(true);
    await openInTab('paper', paper, browser);
    expect(steps).toEqual(['about:blank _blank', 'here https://files/paper']);
  });

  it('closes the tab again and says why when it is refused', async () => {
    const { browser, tab, steps } = testBrowser();
    const failure = await openInTab('paper', () => Promise.resolve(refused), browser);
    expect(failure).toEqual({ error: 'file_missing', reference: undefined });
    expect(steps.at(-1)).toBe('closed');
    expect(tab.location.href).toBe('about:blank');
  });
});

describe('the keys of the dialog', () => {
  const bare = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

  it('Left goes back and Right goes on', () => {
    expect(stepOfKey({ ...bare, key: 'ArrowLeft' })).toBe(-1);
    expect(stepOfKey({ ...bare, key: 'ArrowRight' })).toBe(1);
    expect(stepOfKey({ ...bare, key: 'ArrowUp' })).toBe(0);
  });

  it.each(['altKey', 'ctrlKey', 'metaKey', 'shiftKey'])(
    'with %s they stay the browser’s own, as Alt and Left is Back',
    (held) => {
      expect(stepOfKey({ ...bare, [held]: true, key: 'ArrowLeft' })).toBe(0);
    },
  );
});
