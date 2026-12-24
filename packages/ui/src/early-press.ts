type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A box, with what the script and React keep on it. */
type Kept = Box & {
  /** What was typed or chosen in it last, while the page could not hear it. */
  typedEarly?: string | boolean;
  /** React's own note of what the box held when it last looked, by which it knows a change. */
  _valueTracker?: { setValue: (value: string) => void };
};

/** What is said of a press that is held, from the caller's catalogue. */
export interface EarlyPressWords {
  /** The page is still on its way. */
  waits: string;
  /** It did not come: nothing was sent, and the button can be pressed again. */
  freed: string;
}

declare global {
  interface Window {
    /** Told by a part of a form that the page's code has arrived (`FormReady`). */
    formReady?: (part: Element | null) => void;
  }
}

/**
 * Runs in the browser before anything else, from the page itself (`earlyPressScript`), so it uses
 * nothing from outside its own braces.
 *
 * A form of ours has no `method`, since the page's own code sends it. Pressed before that code has
 * arrived, on a slow phone, the browser would send it itself, with everything typed in the address.
 * This holds the press back and marks its button. When the button's part of the page is ready it
 * says so, and then what the person did counts: the page hears what was typed and chosen, and the
 * button is pressed again, once however often they did, so the form goes by its own checks with
 * what its boxes then hold.
 *
 * A second later the page says that the press waits, and after 20 seconds the button is free again,
 * with a word that nothing was sent: the code may never come. That press is then over, and the
 * next one is held in the same way. Both sentences are read out by a screen reader.
 *
 * Three kinds of form are let go: one the page's code has already taken (`defaultPrevented`), one
 * that says how it is sent (a server action's own post, which has an `action` too, or `get` for a
 * search that belongs in the address) and one React keeps by itself (a `javascript:` address,
 * `use-checked-form.ts`). A bare `method="post"` is held like the rest: the page it asks for would
 * come back with every box empty.
 */
function earlyPress(words: EarlyPressWords): void {
  const mark = 'data-pressed-early';
  /** The forms, and the pages that are one form, whose code is here. */
  const ready = new WeakSet<Element>();
  const pageOf = (part: Element) => part.closest('[data-form-page]');
  /** Where the two sentences stand; an `output` is read out politely when it changes. */
  let note: HTMLOutputElement | undefined;
  let later: number[] = [];
  const say = (text: string) => {
    if (note) note.textContent = text;
  };
  const quiet = () => {
    later.forEach(clearTimeout);
    say('');
  };
  const isTick = (box: Box): box is HTMLInputElement => /^(checkbox|radio)$/.test(box.type);

  addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement;
    // Whatever becomes of this press, the ones before it are over.
    for (const part of [form, ...form.elements]) part.removeAttribute(mark);
    quiet();
    const action = form.getAttribute('action');
    const method = form.getAttribute('method');
    if (
      event.defaultPrevented ||
      method?.toLowerCase() === 'get' ||
      (method !== null && action !== null) ||
      action?.startsWith('javascript:')
    )
      return;
    event.preventDefault();
    (event.submitter ?? form).setAttribute(mark, '');
    if (!note) {
      note = document.createElement('output');
      note.setAttribute('data-early-note', '');
      document.body.append(note);
    }
    later = [
      window.setTimeout(say, 1_000, words.waits),
      window.setTimeout(() => {
        for (const part of document.querySelectorAll(`[${mark}]`)) part.removeAttribute(mark);
        say(words.freed);
      }, 20_000),
    ];
  });

  addEventListener('input', (event) => {
    const box = event.target as Kept;
    const page = pageOf(box);
    if ((box.form && ready.has(box.form)) || (page && ready.has(page))) return;
    // Of a set of choices only the last one counts.
    if (box.type === 'radio')
      for (const other of box.form?.elements ?? [])
        if ((other as Kept).name === box.name) delete (other as Kept).typedEarly;
    box.typedEarly = isTick(box) ? box.checked : box.value;
  });

  /** Has the page hear what a box holds, as if it were typed or chosen now. */
  const tell = (box: Kept) => {
    const now = box.typedEarly;
    delete box.typedEarly;
    const held = () => (isTick(box) ? box.checked : box.value);
    const sent = isTick(box)
      ? box.defaultChecked
      : 'options' in box
        ? ([...box.options].find((option) => option.defaultSelected) ?? box.options[0])?.value
        : box.defaultValue;
    if (now === undefined || now === sent) return;
    // The page drew itself again meanwhile, and put back what it knew of.
    if (held() === sent) {
      if (isTick(box)) box.checked = now === true;
      else box.value = String(now);
    }
    box._valueTracker?.setValue(String(sent));
    // A bare `click` tells React of a tick, and does not change it as a press would.
    for (const type of [...(isTick(box) ? ['click'] : []), 'input', 'change'])
      box.dispatchEvent(new Event(type, { bubbles: true }));
  };

  window.formReady = (part) => {
    const button = part?.closest('button');
    const place = button ? button.form : part && pageOf(part);
    if (!place || ready.has(place)) return;
    ready.add(place);
    const parts = button
      ? [place, ...(place as HTMLFormElement).elements]
      : place.querySelectorAll('*');
    // Once every part of the page has made itself ready.
    queueMicrotask(() => {
      for (const part of parts) if ('typedEarly' in part) tell(part as Kept);
    });
    setTimeout(() => {
      // The mark is gone when the person pressed again before this. A form has one, on the button
      // that was pressed, or on itself when it has none and Enter was.
      for (const part of parts)
        if (part.hasAttribute(mark)) {
          part.removeAttribute(mark);
          if ('requestSubmit' in part) (part as HTMLFormElement).requestSubmit();
          else (part as HTMLElement).click();
        }
      if (!document.querySelector(`[${mark}]`)) quiet();
    });
  };
}

/** The first script of every staff page, written into its HTML by `app/(bos)/layout.tsx`. */
export const earlyPressScript = (words: EarlyPressWords) =>
  `(${earlyPress.toString()})(${JSON.stringify(words).replaceAll('<', '\\u003c')})`;
