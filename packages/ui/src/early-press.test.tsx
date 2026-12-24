// @vitest-environment jsdom
import { runInNewContext } from 'node:vm';
import { act, createRef, useEffect, useState, type ReactNode } from 'react';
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

const WORDS = { waits: 'Still loading', freed: 'Nothing was sent </script>' };
const SCRIPT = earlyPressScript(WORDS);

/** The forms the browser itself would have sent: jsdom, too, sends none that is held back. */
const sentByBrowser = vi.fn();
let root: Root | undefined;
let page: HTMLElement;

beforeAll(() => {
  // In the page it is an inline script, the first thing of its body.
  runInNewContext(SCRIPT, {
    window,
    document,
    clearTimeout: (id: number) => {
      clearTimeout(id);
    },
    addEventListener: window.addEventListener.bind(window),
    queueMicrotask,
    setTimeout,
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
    const said = () => document.querySelector('output')?.textContent;
    vi.useFakeTimers();
    try {
      draw(<Lead onSave={saved} />);
      typeAll();
      for (const press of ['first', 'second']) {
        save().click();
        expect(said(), press).toBe('');
        vi.advanceTimersByTime(1_000);
        expect(said(), press).toBe(WORDS.waits);
        vi.advanceTimersByTime(18_000);
        expect(save().hasAttribute(PRESSED), press).toBe(true);
        vi.advanceTimersByTime(1_000);
        expect(said(), press).toBe(WORDS.freed);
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
    expect(said()).toBe('');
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

  it('lets a search kept in the address and a post of a server action go', () => {
    press('<form method="get"><button>Show</button></form>');
    press('<form method="POST" action=""><button>Save</button></form>');
    expect(sentByBrowser).toHaveBeenCalledTimes(2);
  });

  it('holds a bare post, whose page would come back empty', () => {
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
