type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** A box, with what the script and React keep on it. */
type Kept = Box & {
  /** What was typed or chosen in it last, while the page could not hear it. */
  typedEarly?: string | boolean;
  /** React's own note of what the box held when it last looked, by which it knows a change. */
  _valueTracker?: { setValue: (value: string) => void };
};

type Held = string | boolean;

/** What is said of a press that is held, from the caller's catalogue. */
export interface EarlyPressWords {
  /** The page is still on its way. */
  waits: string;
  /** The way out for a keyboard, said after `waits`; a phone has the button alone. */
  escape: string;
  /** The button that calls the press off. */
  stop: string;
  /** It was called off: by Escape, by the button, or by going elsewhere. */
  stopped: string;
  /** A box no longer holds what the person left in it, so the press was not made. */
  changed: string;
  /** The page did not come: nothing was sent, and the button can be pressed again. */
  freed: string;
}

/** A press that waits for the page. */
interface Hold {
  form: HTMLFormElement;
  /** The button pressed; none for Enter in a form without one. */
  button: HTMLButtonElement | null;
  /** The button was dimmed already, by the page itself. */
  dimmed: boolean;
  /** The page that is one form, or the form. */
  place: Element;
  /** When, by the clock on the wall: a timer stands still while a phone sleeps. */
  at: number;
  path: string;
  /** The code of its form has come, and it waits only for the person to stop typing. */
  here?: boolean;
  /** What each box held when the person last saw to it. */
  saw: Map<Kept, Held>;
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
 * button is pressed again, once however often they did, so the form goes by its own checks.
 *
 * It never does what the person no longer wants, nor saves what they did not type. While somebody
 * types, in whichever box of the page, the press waits for the end of the word: 1.5 seconds without
 * a letter. Escape, "Do not send", a link, any button but a form's own, a step back and another
 * address end it. It is not made either when a box then holds anything but what the person left in
 * it, or after 20 seconds, since the code may never come. Each time a sentence says that nothing was
 * sent. While the press waits, one says so after a second. The sentence stands under the form, in
 * room the page makes for it, and goes at the next typing.
 *
 * A part of a form may be fetched on its own, after the form: what was typed in it is told once that
 * part is here, and the press waits for it.
 *
 * Typing is heard on the way down (`true`): while the page takes over a part, React stops the event
 * before it comes up again. What a form has is read past its own names (`Element.prototype`), since
 * a box named `closest` stands in the place of the form's own `closest`.
 *
 * Three kinds of form are let go: one the page's code has already taken (`defaultPrevented`), a
 * search that belongs in the address (`get`), and one React keeps by itself (a `javascript:`
 * address, `use-checked-form.ts`). A post is held like the rest: a bare one would bring the page
 * back with every box empty, and a server action's own, sent by the browser, is answered by a page
 * drawn for the sign-in as it was, which a new password has just ended.
 */
function earlyPress(words: EarlyPressWords): void {
  const mark = 'data-pressed-early';
  const room = 'data-early-room';
  const longest = 20_000;
  /** So long after the last letter somebody has finished a word, or has stopped to think. */
  const pause = 1_500;
  const element = Element.prototype;
  /** The forms, and the pages that are one form, whose code is here. */
  const ready = new WeakSet<Element>();
  /** Those of them that wait for a part of their own, whose code comes later. */
  const late = new Set<Element>();
  const holds = new Set<Hold>();
  /** Why a press came to nothing, and the form it was made in. */
  let word: { text: string; form: Element } | undefined;
  /** The form the sentence stands under. */
  let under: Element | undefined;
  let note: HTMLElement | undefined;
  let timer: number | undefined;
  /** When something was last typed or chosen since the last press, in any box of the page. */
  let typed = 0;
  /** What had the focus at the last press. */
  let pressedAt: Element | null = null;
  let telling = false;

  const pageOf = (part: Element) => element.closest.call(part, '[data-form-page]');
  const isTick = (box: Box): box is HTMLInputElement => /^(checkbox|radio)$/.test(box.type);
  const held = (box: Box): Held => (isTick(box) ? box.checked : box.value);
  const boxesOf = (place: Element | null) =>
    [...document.querySelectorAll<Kept>('input:not([type=hidden]),select,textarea')].filter(
      (box) => box.form === place || pageOf(box) === place,
    );
  /** Whether React has taken over an element of the server's page. */
  const isTaken = (part: Element) =>
    Object.keys(part).some((key) => key.startsWith('__reactProps$'));
  /** A box in a part of a form whose own code comes later than the form's: the lines of an order. */
  const isLater = (box: Kept) => {
    const form = box.form ?? pageOf(box);
    return !!form && isTaken(form) && !isTaken(box);
  };
  /** What a box held when the server sent it. */
  const asSent = (box: Box): Held | undefined =>
    isTick(box)
      ? box.defaultChecked
      : 'options' in box
        ? ([...box.options].find((option) => option.defaultSelected) ?? box.options[0])?.value
        : box.defaultValue;
  /**
   * What boxes hold, by their names: the page may have put a new box in the place of one. Spaces,
   * capitals and the strokes of a date say nothing, since a page may tidy what was typed (a PIN code
   * without its spaces, 11012027 with its dashes). A minus before a number stays.
   */
  const asText = (saw: Iterable<[Kept, Held]>) =>
    [...saw]
      .filter(([, value]) => value)
      .map(([box, value]) => {
        const says = isTick(box)
          ? box.value
          : String(value)
              .replace(/\s|\b[-/]/g, '')
              .toLowerCase();
        return `${box.name || box.id}=${says}`;
      })
      .sort()
      .join('\n');
  const read = (place: Element) => boxesOf(place).map((box): [Kept, Held] => [box, held(box)]);

  /** The sentence of now, under its form. */
  const show = () => {
    const now = Date.now();
    const waits = [...holds].filter((hold) => now - hold.at >= 1_000).pop();
    const text = waits ? words.waits : (word?.text ?? '');
    const form = waits?.form ?? word?.form;
    if (!holds.size && !word) {
      clearInterval(timer);
      timer = undefined;
    } else timer ??= window.setInterval(look, 250);
    // React draws the whole page anew when the server's part does not fit, and the sentence goes.
    if (!note?.isConnected) {
      if (!timer) return;
      note = document.createElement('div');
      note.setAttribute('data-early-note', '');
      // An `output` is read out politely when its words change, and only then.
      const said = document.createElement('output');
      const stop = document.createElement('button');
      stop.type = 'button';
      stop.textContent = words.stop;
      said.append(document.createElement('span'), document.createElement('span'));
      note.append(said, stop);
      document.body.append(note);
    }
    const [said, stop] = note.children as unknown as [HTMLElement, HTMLElement];
    const [sentence, keys] = said.children as unknown as [HTMLElement, HTMLElement];
    const isNew = sentence.textContent !== text;
    if (isNew) {
      sentence.textContent = text;
      keys.textContent = waits ? ` ${words.escape}` : '';
    }
    stop.hidden = !waits;
    note.toggleAttribute('data-on', !!form);
    if (under !== form && under) element.removeAttribute.call(under, room);
    under = form;
    if (!form) return;
    element.setAttribute.call(form, room, '');
    const root = document.documentElement;
    const at = element.getBoundingClientRect.call(form);
    const width = Math.min(Math.max(at.width, 288), root.clientWidth - 32);
    const left = Math.max(Math.min(at.left, root.clientWidth - width - 16), 16);
    note.style.width = `${String(width)}px`;
    note.style.left = `${String(left + scrollX)}px`;
    note.style.top = `${String(at.bottom + scrollY + 8)}px`;
    root.style.setProperty('--early-room', `${String(note.offsetHeight + 16)}px`);
    // Never away from a box somebody went to, or types in; Enter in a box asks for the sentence.
    const on = document.activeElement;
    if (isNew && (!on?.matches('input,select,textarea') || (on === pressedAt && !typed)))
      note.scrollIntoView({ block: 'nearest' });
  };
  /** A press is over; `text` says why nothing came of it. */
  const drop = (hold: Hold, text?: string) => {
    hold.button?.removeAttribute(mark);
    // A button that saves already says so itself.
    if (!hold.dimmed && hold.button?.ariaBusy !== 'true')
      hold.button?.removeAttribute('aria-disabled');
    holds.delete(hold);
    if (text) word = { text, form: hold.form };
    // Its button to call the press off goes with the press; the focus goes back to the form's.
    if (note?.contains(document.activeElement)) hold.button?.focus();
  };
  const isLate = (hold: Hold) => Math.abs(Date.now() - hold.at) >= longest;
  /** Looks at the time, and where the forms are now, and makes the presses whose time has come. */
  const look = () => {
    for (const hold of holds) {
      if (!document.contains(hold.form)) drop(hold);
      // The page came, and somebody typed on until the end of the time.
      else if (isLate(hold)) drop(hold, hold.here && typed ? words.stopped : words.freed);
      // Not in the middle of a word, whichever box it is in.
      else if (hold.here && Date.now() - typed >= pause) make(hold);
    }
    if (word && !document.contains(word.form)) word = undefined;
    show();
  };
  /** The person wants something else now, or may. */
  const end = () => {
    if (!holds.size) return;
    for (const hold of holds) drop(hold, words.stopped);
    show();
  };

  for (const way of ['popstate', 'beforeunload', 'pagehide']) addEventListener(way, end, true);
  addEventListener(
    'keydown',
    ({ key, target }) => {
      // Enter where there is no form chooses a line of a menu or of the search box.
      const inForm = target instanceof Element && target.closest('form,[form]');
      if (!holds.size || (key !== 'Escape' && (key !== 'Enter' || inForm))) return;
      // On the sentence's own button Enter is a press of it, which comes next.
      if (key === 'Enter' && note?.contains(target as Node)) return;
      end();
      // Escape empties a search box, which would count as typing on and take the sentence away.
      const said = word;
      setTimeout(() => {
        word = said;
        show();
      });
    },
    true,
  );
  addEventListener(
    'click',
    ({ target }) => {
      const on =
        target instanceof Element &&
        target.closest('a[href],button,[role^=menuitem],[role=option]');
      if (!on || (on as HTMLButtonElement).type === 'submit') return;
      const [last] = [...holds].reverse();
      end();
      // Its own button goes with the press, so the focus goes back to the form's.
      if (note?.contains(on)) last?.button?.focus();
    },
    true,
  );

  const onSubmit = (event: SubmitEvent) => {
    const form = event.target as HTMLFormElement;
    // Whatever becomes of this press, the ones before it in this form are over.
    for (const hold of holds) if (hold.form === form) drop(hold);
    if (word?.form === form) word = undefined;
    // Who presses has typed what they wanted to.
    typed = 0;
    pressedAt = document.activeElement;
    if (
      !event.defaultPrevented &&
      element.getAttribute.call(form, 'method')?.toLowerCase() !== 'get' &&
      !element.getAttribute.call(form, 'action')?.startsWith('javascript:')
    ) {
      event.preventDefault();
      const button = event.submitter as HTMLButtonElement | null;
      const dimmed = button?.ariaDisabled === 'true';
      button?.setAttribute(mark, '');
      // It is dimmed, and is read out as such; pressed again, it is held again.
      button?.setAttribute('aria-disabled', 'true');
      const place = pageOf(form) ?? form;
      const saw = read(place);
      // A browser may fill a box without a word: what the person saw in it counts as typed. Of a
      // set of choices the one chosen speaks for the rest.
      for (const [box, value] of saw) {
        delete box.typedEarly;
        if (value !== asSent(box) && (value || box.type !== 'radio')) box.typedEarly = value;
      }
      holds.add({
        form,
        button,
        dimmed,
        place,
        at: Date.now(),
        path: location.pathname,
        saw: new Map(saw),
      });
    }
    show();
  };
  addEventListener('submit', onSubmit);
  addEventListener(
    'submit',
    (event) => {
      const form = event.target as HTMLFormElement;
      if (!late.has(form) && !late.has(pageOf(form) ?? form)) return;
      // The page would take it now, and has not heard yet what was typed.
      event.stopImmediatePropagation();
      onSubmit(event);
    },
    true,
  );

  addEventListener(
    'input',
    (event) => {
      if (telling) return;
      typed = Date.now();
      const box = event.target as Kept;
      const page = pageOf(box);
      // Of a set of choices only the last one counts.
      const changed =
        box.type === 'radio'
          ? boxesOf(box.form).filter(({ form, name }) => form === box.form && name === box.name)
          : [box];
      for (const { place, saw } of holds)
        if (place === box.form || place === page)
          for (const other of changed) saw.set(other, held(other));
      if (word) {
        word = undefined;
        show();
      }
      const place = [box.form, page].find((one) => one && ready.has(one));
      if (place && !late.has(place) && !isLater(box)) return;
      for (const other of changed) delete other.typedEarly;
      box.typedEarly = held(box);
      if (place && !late.has(place)) hear(place, Date.now(), laterOf(place));
    },
    true,
  );

  /** Has the page hear what a box holds, as if it were typed or chosen now. */
  const tell = (box: Kept) => {
    const now = box.typedEarly;
    delete box.typedEarly;
    const sent = asSent(box);
    if (now === undefined || now === sent) return;
    // The page drew itself again meanwhile, and put back what it knew of.
    if (held(box) === sent) {
      if (isTick(box)) box.checked = now === true;
      else box.value = String(now);
    }
    box._valueTracker?.setValue(String(sent));
    // A bare `click` tells React of a tick, and does not change it as a press would.
    telling = true;
    for (const type of [...(isTick(box) ? ['click'] : []), 'input', 'change'])
      box.dispatchEvent(new Event(type, { bubbles: true }));
    telling = false;
  };

  /** Presses again for the person, unless it is no longer what they want or what they see. */
  const make = (hold: Hold) => {
    // What the page itself ticks for a choice, and shuts, is no box of theirs: the lead of a crew
    // among its members.
    const now = read(hold.place).filter(([box]) => !box.disabled || hold.saw.get(box));
    const why =
      hold.path !== location.pathname
        ? words.stopped
        : asText(hold.saw) !== asText(now)
          ? words.changed
          : '';
    drop(hold, why);
    if (why) return;
    if (hold.button) hold.button.click();
    else HTMLFormElement.prototype.requestSubmit.call(hold.form);
  };

  /** The boxes of a form in parts that are still on their way. */
  const laterOf = (place: Element) => boxesOf(place).filter(isLater);
  /** A box, or the new one in its place: React draws a part anew that the page changed meanwhile. */
  const nowOf = (box: Kept, boxes: Kept[]) =>
    box.isConnected
      ? box
      : boxes.find(
          (one) =>
            (box.id || box.name) &&
            one.id === box.id &&
            one.name === box.name &&
            (!isTick(box) || one.value === box.value),
        );
  /**
   * Has the page hear every box of a form, and then makes the press that waits. Not before each part
   * of the form is here (`later`, the boxes of those that were not): what the page draws in the place
   * of one holds only what the page knows by then.
   */
  const hear = (place: Element, since: number, later: Kept[]) => {
    const boxes = boxesOf(place);
    const early = [...later, ...boxes].filter((box) => 'typedEarly' in box);
    const waiting = [...holds].filter((hold) => hold.form === place || hold.place === place);
    const onItsWay = later.some((box) => {
      const now = nowOf(box, boxes);
      return !now || isLater(now);
    });
    if (
      (early.length || waiting.length) &&
      onItsWay &&
      Date.now() - since < longest &&
      document.contains(place)
    ) {
      late.add(place);
      // Drawn anew already, with what the page knew: what was typed is put back at once.
      for (const box of early)
        if (box.isConnected && !isLater(box) && held(box) !== box.typedEarly) tell(box);
      setTimeout(() => {
        hear(place, since, later);
      }, 100);
      return;
    }
    late.delete(place);
    for (const box of early) {
      const { typedEarly } = box;
      const now = nowOf(box, boxes);
      if (!now) continue;
      if (now !== box && typedEarly !== undefined && held(now) === asSent(box))
        now.typedEarly = typedEarly;
      tell(now);
    }
    setTimeout(() => {
      // Gone when the person pressed again before this.
      for (const hold of waiting) hold.here = true;
      look();
    });
  };

  window.formReady = (part) => {
    const button = part?.closest('button');
    const place = button ? button.form : part && pageOf(part);
    if (!place || ready.has(place)) return;
    ready.add(place);
    const later = laterOf(place);
    // Once every part of the page has made itself ready.
    queueMicrotask(() => {
      hear(place, Date.now(), later);
    });
  };
}

/** The first script of every staff page, written into its HTML by `app/(bos)/layout.tsx`. */
export const earlyPressScript = (words: EarlyPressWords) =>
  `(${earlyPress.toString()})(${JSON.stringify(words).replaceAll('<', '\\u003c')})`;
