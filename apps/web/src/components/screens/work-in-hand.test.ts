import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepTab } from './keep-tab';
import { watchFields } from './typed-fields';
import { unsavedParts } from './unsaved';
import { workInHand } from './work-in-hand';

/** A field as far as this reads it: what it is, what it holds, and what it stands in. */
class FakeField extends EventTarget {
  checked = false;
  constructor(
    readonly tag: string,
    readonly type: string,
    public value = '',
    readonly inside = '',
  ) {
    super();
  }
  matches(selector: string) {
    return selector.split(', ').some((s) => s === this.tag || s === `[type="${this.type}"]`);
  }
  closest(selector: string) {
    return this.matches(selector) || selector.split(', ').includes(this.inside) ? this : null;
  }
}

/** The page hears what happens to a field, as a listener that captures does. */
class FakePage extends EventTarget {
  dialog = false;
  file = false;
  querySelector(selector: string) {
    const here = [this.dialog && '[role="dialog"]', this.file && '[data-holds-file]'];
    return selector.split(', ').some((s) => here.includes(s)) ? {} : null;
  }
  tell(type: string, target: EventTarget) {
    const event = new Event(type);
    Object.defineProperty(event, 'target', { value: target });
    this.dispatchEvent(event);
  }
}

let page: FakePage;
let stop: () => void;
beforeEach(() => {
  page = new FakePage();
  vi.stubGlobal('Element', FakeField);
  vi.stubGlobal('document', page);
  stop = watchFields();
});
afterEach(() => {
  stop();
  unsavedParts.clear();
  vi.unstubAllGlobals();
});

function type(field: FakeField, text: string) {
  page.tell('focusin', field);
  field.value = text;
  page.tell('input', field);
}

describe('what a tab holds that would be lost', () => {
  it('is nothing on a page that is only read', () => {
    page.tell('focusin', new FakeField('input', 'text', 'As it was'));
    page.tell('pointerdown', new FakeField('a', ''));
    expect(workInHand()).toBe(false);
  });

  it('is text typed into a field, until it is as it was or another page is opened', () => {
    const field = new FakeField('textarea', 'textarea', 'As it was');
    type(field, 'Something else');
    expect(workInHand()).toBe(true);
    type(field, 'As it was');
    expect(workInHand()).toBe(false);
    type(field, 'Something else');
    stop();
    stop = watchFields();
    expect(workInHand()).toBe(false);
  });

  it('is a tick set by its label, without coming to the box', () => {
    const box = new FakeField('input', 'checkbox', 'on');
    box.checked = true;
    page.tell('input', box);
    expect(workInHand()).toBe(true);
  });

  it('is a tick, until it is set back', () => {
    const box = new FakeField('input', 'checkbox', 'on');
    page.tell('pointerdown', box);
    box.checked = true;
    expect(workInHand()).toBe(true);
    box.checked = false;
    expect(workInHand()).toBe(false);
  });

  it('is a field that was filled in before anybody came to it', () => {
    page.tell('input', new FakeField('select', 'select-one', 'bikaner'));
    expect(workInHand()).toBe(true);
  });

  it('is no search or filter that the address of the page holds', () => {
    vi.stubGlobal('window', { location: { search: '?q=pump+set&state=open' } });
    type(new FakeField('input', 'search'), ' pump set ');
    type(new FakeField('select', 'select-one', '', '[role="search"]'), 'open');
    expect(workInHand()).toBe(false);
  });

  it('is a search the address does not hold, as an item looked for in a form', () => {
    vi.stubGlobal('window', { location: { search: '' } });
    const box = new FakeField('input', 'search');
    type(box, 'pump');
    expect(workInHand()).toBe(true);
    type(box, '');
    expect(workInHand()).toBe(false);
  });

  it('is an open dialog, and nothing of it once it is closed', () => {
    page.dialog = true;
    type(new FakeField('input', 'text', '', '[role="dialog"]'), 'Asked for a call back');
    expect(workInHand()).toBe(true);
    page.dialog = false;
    expect(workInHand()).toBe(false);
  });

  it('is a file on its way, whose uploader has emptied its own field', () => {
    page.file = true;
    expect(workInHand()).toBe(true);
    page.file = false;
    expect(workInHand()).toBe(false);
  });

  it('is no field that was filled and emptied again', () => {
    const box = new FakeField('textarea', 'textarea', 'Sent since');
    page.tell('input', box);
    box.value = '';
    expect(workInHand()).toBe(false);
  });

  it('is what a screen says is unsaved, unless the person has given it up', () => {
    const part = { ask: () => undefined, givenUp: false };
    unsavedParts.add(part);
    expect(workInHand()).toBe(true);
    part.givenUp = true;
    expect(workInHand()).toBe(false);
  });

  it('is a talk, until it has ended', () => {
    const first = keepTab();
    const second = keepTab();
    first();
    expect(workInHand()).toBe(true);
    second();
    expect(workInHand()).toBe(false);
  });
});
