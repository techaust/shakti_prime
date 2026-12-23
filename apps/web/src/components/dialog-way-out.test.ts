import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The stock and purchase dialogs' way out is Not now. Several of them cancel a dispatch, a return,
// a count or an order, and a Cancel beside "Cancel dispatch" reads as doing it.
const FOLDERS = ['dispatch', 'inventory', 'procurement', 'returns'];

const files = FOLDERS.flatMap((folder) =>
  readdirSync(path.join(import.meta.dirname, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'))
    .map((name) => path.join(folder, name)),
);
const read = (name: string) => readFileSync(path.join(import.meta.dirname, name), 'utf8');

describe('the way out of a stock or purchase dialog', () => {
  it('is never called Cancel', () => {
    expect(files.length).toBeGreaterThan(20);
    expect(files.filter((name) => read(name).includes("common('cancel')"))).toEqual([]);
  });

  it('is the one wording in every dialog with buttons', () => {
    const dialogs = files.filter((name) => read(name).includes('<DialogFooter>'));
    expect(dialogs.length).toBeGreaterThan(10);
    expect(dialogs.filter((name) => !read(name).includes("common('notNow')"))).toEqual([]);
  });
});
