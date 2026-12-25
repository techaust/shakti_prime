// @vitest-environment jsdom
import { runInNewContext } from 'node:vm';
import { act, createRef, useEffect, useRef, useState, type ReactNode } from 'react';
import { hydrateRoot, createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from './button';
import { earlyPressScript } from './early-press';
import { FormReady } from './form-ready';
import { Input, Select, Textarea } from './input';

// A page as a slow phone meets it: the server's HTML with the first script of every page, a person
// who types and presses, and only then React.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** How the script marks the button of a held press; the look of it is in `styles.css`. */
const PRESSED = 'data-pressed-early';

const WORDS = {
  waits: 'Still loading',
  escape: 'Escape stops it',
  stop: 'Do not send',
  stopped: 'Called off',
  changed: 'The form changed',
  freed: 'Nothing was sent </script>',
};
const SCRIPT = earlyPressScript(WORDS);

/** The forms the browser itself would have sent: jsdom, too, sends none that is held back. */
const sentByBrowser = vi.fn();
let root: Root | undefined;
let page: HTMLElement;

beforeAll(() => {
  // jsdom lays nothing out and scrolls nowhere.
  Element.prototype.scrollIntoView = () => undefined;
  // In the page it is an inline script, the first thing of its body.
  runInNewContext(SCRIPT, {
    window,
    document,
    location,
    Element,
    HTMLFormElement,
    scrollX: 0,
    scrollY: 0,
    // Read at each use, for the tests that put the clock on.
    get Date() {
      return Date;
    },
    clearInterval: (id: number) => {
      clearInterval(id);
    },
    addEventListener: window.addEventListener.bind(window),
    queueMicrotask,
    get setTimeout() {
      return setTimeout;
    },
    Event,
  });
  window.addEventListener('submit', (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    sentByBrowser(event.target);
  });
});

beforeEach(() => {
  page = document.body.appendChild(document.createElement('div'));
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  page.remove();
  for (const at of document.querySelectorAll('[data-beside]')) at.remove();
  // A step back ends what waits, and a letter takes the sentence away.
  window.dispatchEvent(new PopStateEvent('popstate'));
  document.body.dispatchEvent(new Event('input', { bubbles: true }));
  sentByBrowser.mockClear();
});

function draw(screen: ReactNode) {
  page.innerHTML = renderToString(screen);
}

const settled = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

/** The page's code arrives. */
async function ready(screen: ReactNode) {
  await act(async () => {
    root = hydrateRoot(page, screen);
    await Promise.resolve();
  });
  await settled();
}

const box = (name: string) => {
  const found = page.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (found === null) throw new Error(`no box ${name}`);
  return found;
};
const save = () => {
  const button = page.querySelector('button');
  if (button === null) throw new Error('no button');
  return button;
};

/** The sentence the page shows, without the word about Escape that stands beside it. */
const said = () => document.querySelector('[data-early-note] output span')?.textContent ?? '';
const stopButton = () => document.querySelector<HTMLButtonElement>('[data-early-note] button');

/** Runs with a clock the test puts on. */
async function withClock(work: () => void | Promise<void>) {
  vi.useFakeTimers();
  try {
    await work();
  } finally {
    vi.useRealTimers();
  }
}

const key = (name: string) =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
  );

/** Something else on the page, beside what React draws. */
function beside(html: string) {
  const at = document.body.appendChild(document.createElement('div'));
  at.setAttribute('data-beside', '');
  at.innerHTML = html;
  return at;
}

/** Types as a person does: the box changes, and then the page is told. */
function type(name: string, value: string) {
  const at = box(name);
  at.value = value;
  at.dispatchEvent(new Event('input', { bubbles: true }));
}

/** A form whose state is behind its boxes, which draws itself again as soon as it is ready. */
function Lead({ onSave }: { onSave: (what: object) => void }) {
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [note, setNote] = useState('Call first');
  const [agreed, setAgreed] = useState(false);
  const [kind, setKind] = useState('home');
  const [pending, setPending] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        setPending(true);
        const village = new FormData(event.currentTarget).get('village');
        onSave({ name, company, note, agreed, kind, village });
      }}
    >
      <Input
        name="name"
        value={name}
        onChange={(e) => {
          setName(e.currentTarget.value);
        }}
      />
      <Select
        name="company"
        value={company}
        onChange={(e) => {
          setCompany(e.currentTarget.value);
        }}
      >
        <option value="">Choose</option>
        <option value="2">Second</option>
      </Select>
      <Textarea
        name="note"
        value={note}
        onChange={(e) => {
          setNote(e.currentTarget.value);
        }}
      />
      <input
        type="checkbox"
        name="agreed"
        checked={agreed}
        onChange={(e) => {
          setAgreed(e.currentTarget.checked);
        }}
      />
      {['home', 'farm'].map((k) => (
        <input
          key={k}
          type="radio"
          name="kind"
          id={k}
          checked={kind === k}
          onChange={() => {
            setKind(k);
          }}
        />
      ))}
      <Input name="village" />
      <Button type="submit" pending={pending}>
        Save
      </Button>
    </form>
  );
}

const TYPED = {
  name: 'Kamla Devi Meena',
  company: '2',
  note: 'Call after five',
  agreed: true,
  kind: 'farm',
  village: 'Chomu',
};

function typeAll() {
  type('name', TYPED.name);
  type('note', TYPED.note);
  type('village', TYPED.village);
  type('company', '2');
  box('agreed').click();
  document.getElementById('farm')?.click();
}

const shown = () => ({
  name: box('name').value,
  company: box('company').value,
  note: box('note').value,
  agreed: box('agreed').checked,
  kind: page.querySelector('[name="kind"]:checked')?.id,
  village: box('village').value,
});

describe('a form pressed before the page is ready', () => {
  it('is never sent by the browser, and goes once the page is ready, once', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    save().click();
    save().click();
    expect(sentByBrowser).not.toHaveBeenCalled();
    expect(save().hasAttribute(PRESSED)).toBe(true);
    // What is typed after the press goes too.
    type('village', 'Chomu');

    await ready(<Lead onSave={saved} />);
    expect(saved.mock.calls).toEqual([[TYPED]]);
    expect(save().hasAttribute(PRESSED)).toBe(false);
    expect(shown()).toEqual(TYPED);

    // And a press now, while it is on its way, makes no second one.
    await act(async () => {
      save().click();
      await Promise.resolve();
    });
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it('is not pressed again when the person pressed as the page became ready', async () => {
    const saved = vi.fn();
    /** The person presses again in the moment React has taken over. */
    function PressNow() {
      useEffect(() => {
        queueMicrotask(() => {
          save().click();
        });
      }, []);
      return null;
    }
    // A form that does not look whether it is being saved already.
    const screen = (moment: ReactNode) => (
      <>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saved(new FormData(event.currentTarget).get('title'));
          }}
        >
          <Input name="title" />
          <Button type="submit">Save</Button>
        </form>
        {moment}
      </>
    );
    draw(screen(null));
    type('title', 'Rate contract');
    save().click();
    await ready(screen(<PressNow />));
    expect(saved.mock.calls).toEqual([['Rate contract']]);
  });

  it('keeps and counts what was typed when nothing was pressed', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    await ready(<Lead onSave={saved} />);
    expect(saved).not.toHaveBeenCalled();
    expect(shown()).toEqual(TYPED);
    await act(async () => {
      save().click();
      await Promise.resolve();
    });
    expect(saved.mock.calls).toEqual([[TYPED]]);
  });

  it('keeps the last of a set of choices when nothing was pressed', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    document.getElementById('farm')?.click();
    document.getElementById('home')?.click();
    await ready(<Lead onSave={saved} />);
    expect(shown().kind).toBe('home');
    await act(async () => {
      save().click();
      await Promise.resolve();
    });
    expect(saved.mock.calls[0]?.[0]).toMatchObject({ kind: 'home' });
  });

  it('is pressed for a button that stands outside its form', async () => {
    const saved = vi.fn();
    const screen = (
      <>
        <Button type="submit" form="paper">
          Save
        </Button>
        <form
          id="paper"
          onSubmit={(event) => {
            event.preventDefault();
            saved(new FormData(event.currentTarget).get('title'));
          }}
        >
          <Input name="title" />
        </form>
      </>
    );
    draw(screen);
    type('title', 'Rate contract');
    save().click();
    await ready(screen);
    expect(saved.mock.calls).toEqual([['Rate contract']]);
    expect(sentByBrowser).not.toHaveBeenCalled();
  });

  it('says that it waits, and is free again with a word when the page does not come', async () => {
    const saved = vi.fn();
    vi.useFakeTimers();
    try {
      draw(<Lead onSave={saved} />);
      typeAll();
      for (const press of ['first', 'second']) {
        save().click();
        expect(said(), press).toBe('');
        vi.advanceTimersByTime(1_000);
        expect(said(), press).toBe(WORDS.waits);
        expect(stopButton()?.hidden, press).toBe(false);
        vi.advanceTimersByTime(18_000);
        expect(save().hasAttribute(PRESSED), press).toBe(true);
        vi.advanceTimersByTime(1_000);
        expect(said(), press).toBe(WORDS.freed);
        expect(stopButton()?.hidden, press).toBe(true);
        expect(save().hasAttribute(PRESSED), press).toBe(false);
        expect(sentByBrowser).not.toHaveBeenCalled();
        expect(shown()).toEqual(TYPED);
      }
    } finally {
      vi.useRealTimers();
    }
    // It comes after all: the press that was given up is not made for the person.
    await ready(<Lead onSave={saved} />);
    expect(saved).not.toHaveBeenCalled();
    expect(shown()).toEqual(TYPED);
    await act(async () => {
      save().click();
      await Promise.resolve();
    });
    expect(saved.mock.calls).toEqual([[TYPED]]);
  });

  it('goes from a page that is one form, whose Save is no part of the form', async () => {
    const saved = vi.fn();
    const page = createRef<HTMLDivElement>();
    const screen = (
      <div data-form-page="">
        <div ref={page}>
          <Button>Save</Button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saved(new FormData(event.currentTarget).get('title'));
          }}
        >
          <Input name="title" />
        </form>
        <FormReady inside={page} />
      </div>
    );
    draw(screen);
    type('title', 'Rate contract');
    // Enter in its one box.
    box('title').form?.requestSubmit();
    await ready(screen);
    expect(saved.mock.calls).toEqual([['Rate contract']]);
    expect(sentByBrowser).not.toHaveBeenCalled();
  });

  it('counts the last of a set of choices, the first one again too', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    document.getElementById('home')?.click();
    save().click();
    await ready(<Lead onSave={saved} />);
    expect(saved.mock.calls).toEqual([[{ ...TYPED, kind: 'home' }]]);
    expect(shown()).toEqual({ ...TYPED, kind: 'home' });
  });

  it('counts what the browser put in a box without a word, before the press', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    // As a password manager may, or a page brought back: the boxes change and nothing tells of it.
    box('name').value = 'Kamla Devi';
    box('note').value = '';
    const home = document.getElementById('home') as HTMLInputElement;
    home.checked = true;
    save().click();
    await ready(<Lead onSave={saved} />);
    const filled = { ...TYPED, name: 'Kamla Devi', note: '', kind: 'home' };
    expect(shown()).toEqual(filled);
    expect(saved.mock.calls).toEqual([[filled]]);
  });

  it('goes when the page only tidies what was typed, its spaces and capitals', async () => {
    const saved = vi.fn();
    function Tidy() {
      const [pin, setPin] = useState('');
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saved(pin);
          }}
        >
          <Input
            name="pin"
            value={pin}
            onChange={(e) => {
              setPin(e.currentTarget.value.replaceAll(' ', '').toUpperCase());
            }}
          />
          <Button type="submit">Save</Button>
        </form>
      );
    }
    draw(<Tidy />);
    type('pin', ' 303 702 a');
    save().click();
    await ready(<Tidy />);
    expect(box('pin').value).toBe('303702A');
    expect(saved.mock.calls).toEqual([['303702A']]);
  });

  it('leaves a button dimmed that the page itself had dimmed', () => {
    page.innerHTML = '<form><input name="name"><button aria-disabled="true">Save</button></form>';
    save().click();
    save().click();
    expect(save().hasAttribute(PRESSED)).toBe(true);
    key('Escape');
    expect(save().hasAttribute(PRESSED)).toBe(false);
    expect(save().getAttribute('aria-disabled')).toBe('true');
  });

  it('says its sentence again when the page was drawn anew and took it away', () => {
    draw(<Lead onSave={vi.fn()} />);
    document.querySelector('[data-early-note]')?.remove();
    save().click();
    key('Escape');
    expect(said()).toBe(WORDS.stopped);
    expect(document.querySelectorAll('[data-early-note]')).toHaveLength(1);
  });

  it('is not pressed when a box then holds something else, and says so', async () => {
    const saved = vi.fn();
    /** A form that puts its own word in a box as it becomes ready. */
    function Own({ title }: { title: string }) {
      const at = useRef<HTMLInputElement>(null);
      useEffect(() => {
        if (at.current !== null && title !== '') at.current.value = title;
      }, [title]);
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            saved(new FormData(event.currentTarget).get('title'));
          }}
        >
          <Input ref={at} name="title" />
          <Button type="submit">Save</Button>
        </form>
      );
    }
    draw(<Own title="" />);
    type('title', 'Rate contract');
    save().click();
    await ready(<Own title="An older one" />);
    expect(saved).not.toHaveBeenCalled();
    expect(said()).toBe(WORDS.changed);
    expect(save().hasAttribute(PRESSED)).toBe(false);
    // Looked at, and pressed again.
    type('title', 'Rate contract');
    expect(said()).toBe('');
    save().click();
    expect(saved.mock.calls).toEqual([['Rate contract']]);
  });

  it.each<[string, () => void]>([
    ['Escape', () => key('Escape')],
    ['Enter in the search box of the page', () => key('Enter')],
    [
      'a link',
      () => {
        beside('<a href="#top"><b>Orders</b></a>').querySelector('b')?.click();
      },
    ],
    [
      'any other button',
      () => {
        beside('<button type="button">Menu</button>').querySelector('button')?.click();
      },
    ],
    [
      'a line of a menu',
      () => {
        beside('<div role="menuitem">Sign out</div>').querySelector('div')?.click();
      },
    ],
    ['a step back', () => window.dispatchEvent(new PopStateEvent('popstate'))],
    ['another address', () => window.dispatchEvent(new Event('beforeunload'))],
    ['a page that goes', () => window.dispatchEvent(new Event('pagehide'))],
  ])('is over after %s, however late the page comes', async (_what, leave) => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    save().click();
    leave();
    expect(save().hasAttribute(PRESSED)).toBe(false);
    expect(said()).toBe(WORDS.stopped);
    await ready(<Lead onSave={saved} />);
    expect(saved).not.toHaveBeenCalled();
    expect(shown()).toEqual(TYPED);
  });

  it('is over after "Do not send", and the focus is on the button again', async () => {
    const saved = vi.fn();
    await withClock(() => {
      draw(<Lead onSave={saved} />);
      typeAll();
      save().click();
      vi.advanceTimersByTime(1_000);
      stopButton()?.focus();
      stopButton()?.click();
      expect(said()).toBe(WORDS.stopped);
      expect(document.activeElement).toBe(save());
    });
    await ready(<Lead onSave={saved} />);
    expect(saved).not.toHaveBeenCalled();
  });

  it('leaves Escape, a link and the rest as they are when nothing waits', () => {
    page.innerHTML = '<a href="#top">Orders</a>';
    const heard = vi.fn();
    window.addEventListener('keydown', heard);
    key('Escape');
    window.removeEventListener('keydown', heard);
    expect(heard).toHaveBeenCalledTimes(1);
    expect((heard.mock.calls[0]?.[0] as Event).defaultPrevented).toBe(false);
    page.querySelector('a')?.click();
    expect(said()).toBe('');
  });

  it('is given up when more than the time went by on the wall, as in a phone that slept', async () => {
    const saved = vi.fn();
    draw(<Lead onSave={saved} />);
    typeAll();
    const pressed = Date.now();
    save().click();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(pressed + 3_600_000);
    try {
      await ready(<Lead onSave={saved} />);
    } finally {
      clock.mockRestore();
    }
    expect(saved).not.toHaveBeenCalled();
    expect(said()).toBe(WORDS.freed);
  });

  it('is freed in its time though another form is sent meanwhile, and is not sent after', async () => {
    const saved = vi.fn();
    await withClock(() => {
      draw(<Lead onSave={saved} />);
      typeAll();
      save().click();
      vi.advanceTimersByTime(1_000);
      expect(said()).toBe(WORDS.waits);
      // A form whose own code is here takes its press.
      const other = beside('<form><button>Find</button></form>');
      other.querySelector('form')?.addEventListener('submit', (event) => {
        event.preventDefault();
      });
      other.querySelector('button')?.click();
      expect(said()).toBe(WORDS.waits);
      vi.advanceTimersByTime(19_000);
      expect(save().hasAttribute(PRESSED)).toBe(false);
      expect(said()).toBe(WORDS.freed);
    });
    await ready(<Lead onSave={saved} />);
    expect(saved).not.toHaveBeenCalled();
  });

  it('keeps its sentence while it waits, when another held press has gone', async () => {
    const saved = vi.fn();
    await withClock(() => {
      draw(<Lead onSave={saved} />);
      const other = beside('<form><input name="q"><button>Find</button></form>');
      save().click();
      other.querySelector('button')?.click();
      vi.advanceTimersByTime(1_000);
      // The other one's code is here.
      other.querySelector('form')?.addEventListener('submit', (event) => {
        event.preventDefault();
      });
      window.formReady?.(other.querySelector('button'));
      vi.advanceTimersByTime(250);
      expect(other.querySelector('button')?.hasAttribute(PRESSED)).toBe(false);
      expect(save().hasAttribute(PRESSED)).toBe(true);
      expect(said()).toBe(WORDS.waits);
    });
    await ready(<Lead onSave={saved} />);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(said()).toBe('');
  });

  it('says each sentence once, whatever is typed, and the next typing takes the last one away', async () => {
    await withClock(() => {
      const heard: (string | null)[] = [];
      draw(<Lead onSave={vi.fn()} />);
      save().click();
      const out = document.querySelector('[data-early-note] output');
      const watch = new MutationObserver(() => undefined);
      if (out !== null) watch.observe(out, { childList: true, subtree: true, characterData: true });
      const changes = () => watch.takeRecords().length;
      vi.advanceTimersByTime(1_000);
      expect(changes()).toBeGreaterThan(0);
      for (const word of ['C', 'Ch', 'Cho']) {
        type('village', word);
        vi.advanceTimersByTime(1_000);
        heard.push(said());
      }
      expect(heard).toEqual([WORDS.waits, WORDS.waits, WORDS.waits]);
      expect(changes()).toBe(0);
      vi.advanceTimersByTime(16_000);
      expect(said()).toBe(WORDS.freed);
      expect(changes()).toBeGreaterThan(0);
      vi.advanceTimersByTime(5_000);
      expect(changes()).toBe(0);
      type('village', 'Chom');
      expect(said()).toBe('');
    });
  });

  it('is said nothing of when it was drawn in the browser', async () => {
    const heard = vi.fn();
    await act(async () => {
      root = createRoot(page);
      root.render(
        <form>
          <Select name="company" value="2" onChange={heard}>
            <option value="">Choose</option>
            <option value="2">Second</option>
          </Select>
          <Button type="submit">Save</Button>
        </form>,
      );
      await Promise.resolve();
    });
    await settled();
    expect(heard).not.toHaveBeenCalled();
  });
});

describe('the script that holds an early press', () => {
  const press = (form: string) => {
    page.innerHTML = form;
    save().click();
  };

  it('holds a form that does not say how it is sent, however its boxes are named', () => {
    press('<form><input name="method"><input name="elements"><button>Save</button></form>');
    expect(sentByBrowser).not.toHaveBeenCalled();
    press('<form action="/leads"><input name="name"><button>Save</button></form>');
    expect(sentByBrowser).not.toHaveBeenCalled();
  });

  it('lets a search kept in the address go', () => {
    press('<form method="get"><button>Show</button></form>');
    expect(sentByBrowser).toHaveBeenCalledTimes(1);
  });

  it('holds a post, bare or of a server action, whose page would come back wrong', () => {
    press('<form method="POST" action=""><input name="next"><button>Save</button></form>');
    save().click();
    expect(sentByBrowser).not.toHaveBeenCalled();
    press('<form method="post"><input name="name"><button>Save</button></form>');
    expect(sentByBrowser).not.toHaveBeenCalled();
  });

  it('leaves a form that React keeps to React, whose own script comes after', () => {
    press('<form action="javascript:throw new Error()"><button>Sign in</button></form>');
    expect(sentByBrowser).toHaveBeenCalledTimes(1);
    expect(save().hasAttribute(PRESSED)).toBe(false);
  });

  it('holds nothing that would end the tag it is written in', () => {
    expect(SCRIPT).not.toContain('</');
  });
});
