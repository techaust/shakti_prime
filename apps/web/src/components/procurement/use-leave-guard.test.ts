import { describe, expect, it } from 'vitest';
import { leavesFor } from './use-leave-guard';

const HERE = 'https://bos.example/procurement/orders/new?company=1';
const press = (over: Partial<Parameters<typeof leavesFor>[0]> = {}) => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...over,
});
const link = (href: string, target = '', download = false) => ({
  href,
  target,
  hasAttribute: (name: string) => download && name === 'download',
});

describe('leavesFor', () => {
  it('names where a plain press on a link of the app goes', () => {
    expect(leavesFor(press(), link('https://bos.example/leads?view=1#top'), HERE)).toBe(
      '/leads?view=1#top',
    );
  });

  it('lets a press that keeps the page alone', () => {
    const leads = 'https://bos.example/leads';
    expect(leavesFor(press({ ctrlKey: true }), link(leads), HERE)).toBeUndefined();
    expect(leavesFor(press({ button: 1 }), link(leads), HERE)).toBeUndefined();
    expect(leavesFor(press({ defaultPrevented: true }), link(leads), HERE)).toBeUndefined();
    expect(leavesFor(press(), link(leads, '_blank'), HERE)).toBeUndefined();
    expect(leavesFor(press(), link(leads, '', true), HERE)).toBeUndefined();
    expect(leavesFor(press(), link(`${HERE}#main`), HERE)).toBeUndefined();
  });

  it('leaves another site to the browser’s own question', () => {
    expect(leavesFor(press(), link('https://elsewhere.example/'), HERE)).toBeUndefined();
  });
});
