// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { unsavedParts, type UnsavedPart } from '../components/screens/unsaved';
import { isTyping, opensOnArrival } from './auto-open';
import { keepPage } from './in-hand';

afterEach(() => {
  document.body.replaceChildren();
});

describe('where the screen-pop opens a page by itself', () => {
  it('opens from home, the lists and a customer’s Account 360 while nothing is typed', () => {
    for (const path of [
      '/home',
      '/customers',
      '/customers/01a1e99a-af91-76d1-83ca-7bab32272e3b',
      '/customers/01a1e99a-af91-76d1-83ca-7bab32272e3b/',
      '/leads',
      '/leads/board',
      '/leads/1/01990000-0000-7000-8000-00000000c001',
    ]) {
      expect({ path, opens: opensOnArrival(path, false) }).toEqual({ path, opens: true });
    }
  });

  it('never opens from a form, nor from any page where the person has typed', () => {
    for (const path of ['/leads/new', '/leads/walk-in', '/calling', '/quotes/new', '/settings']) {
      expect({ path, opens: opensOnArrival(path, false) }).toEqual({ path, opens: false });
    }
    expect(opensOnArrival('/customers', true)).toBe(false);
    expect(opensOnArrival('/home', true)).toBe(false);
  });

  it('opens nothing while the page holds a call or an outcome, until it holds none', () => {
    const lead = '/leads/1/01990000-0000-7000-8000-00000000c001';
    const call = keepPage();
    const outcome = keepPage();
    expect(opensOnArrival(lead, false)).toBe(false);
    call();
    expect(opensOnArrival(lead, false)).toBe(false);
    outcome();
    expect(opensOnArrival(lead, false)).toBe(true);
  });

  it('opens nothing over a question, nor over changes that are not saved', () => {
    const question = document.body.appendChild(document.createElement('div'));
    question.setAttribute('role', 'alertdialog');
    expect(opensOnArrival('/leads', false)).toBe(false);
    question.remove();
    const part: UnsavedPart = { ask: () => undefined, givenUp: false };
    unsavedParts.add(part);
    expect(opensOnArrival('/leads', false)).toBe(false);
    unsavedParts.delete(part);
    expect(opensOnArrival('/leads', false)).toBe(true);
  });

  it('counts typing in a box, a list or an editable area, never in the card itself', () => {
    const card = { contains: (node: unknown) => node === inCard } as unknown as Node;
    const inCard = { tagName: 'INPUT' } as unknown as EventTarget;
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(isTyping({ tagName } as unknown as EventTarget, card)).toBe(true);
    }
    expect(
      isTyping({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget, card),
    ).toBe(true);
    expect(isTyping({ tagName: 'BUTTON' } as unknown as EventTarget, card)).toBe(false);
    expect(isTyping(inCard, card)).toBe(false);
    expect(isTyping(null, card)).toBe(false);
  });
});
