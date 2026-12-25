// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isTypingTarget } from './keyboard';

const box = (tag: string, type?: string) => {
  const made = document.createElement(tag);
  if (type !== undefined) made.setAttribute('type', type);
  return made;
};

describe('whose a key press is', () => {
  it.each([
    ['input', 'search'],
    ['input', 'text'],
    ['input', undefined],
    ['textarea', undefined],
    ['select', undefined],
  ])('is the field’s in a %s of type %s', (tag, type) => {
    expect(isTypingTarget(box(tag, type))).toBe(true);
  });

  it.each([
    ['input', 'radio'],
    ['input', 'checkbox'],
    ['button', undefined],
    ['h1', undefined],
  ])('is the page’s on a %s of type %s', (tag, type) => {
    expect(isTypingTarget(box(tag, type))).toBe(false);
  });

  it('is the page’s with nothing chosen', () => {
    expect(isTypingTarget(null)).toBe(false);
  });
});
