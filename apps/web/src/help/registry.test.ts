import { STAFF_ROLE_KEYS } from '@shakti/contracts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NAV_ITEMS } from '../nav';
import { parseHelp } from './markdown';
import {
  GENERAL_HELP,
  guideFor,
  GUIDES,
  helpScreenHref,
  helpScreenOf,
  HELP_SCREENS,
  isHelpRoute,
} from './registry';

const HELP = join(import.meta.dirname, '..', '..', 'help');
const source = (file: string) => readFileSync(join(HELP, file), 'utf8');

/** Every help file in the folder, by its name under `help/`. */
const files = [
  ...readdirSync(HELP).filter((f) => f.endsWith('.md')),
  ...readdirSync(join(HELP, 'guides')).map((f) => join('guides', f)),
];

describe('the help registry (HP1)', () => {
  it('has a help file for every screen of the menu, and the general help', () => {
    const missing = NAV_ITEMS.filter((i) => !existsSync(join(HELP, `${i.id}.md`))).map((i) => i.id);
    expect(missing).toEqual([]);
    expect(existsSync(join(HELP, `${GENERAL_HELP}.md`))).toBe(true);
  });

  it('has no help file the registry does not name', () => {
    const named = new Set([
      ...HELP_SCREENS.map((s) => `${s}.md`),
      ...GUIDES.map((g) => join('guides', `${g}.md`)),
    ]);
    expect(files.filter((f) => !named.has(f))).toEqual([]);
  });

  it('keeps every help file and guide inside the subset, linking only to screens of the menu', () => {
    const problems = files.flatMap((f) =>
      parseHelp(source(f), isHelpRoute).problems.map((p) => `${f} ${p}`),
    );
    expect(problems).toEqual([]);
  });

  it("titles each screen's help with the screen's name in the menu", async () => {
    const nav = (await import('../../messages/en.json')).default.nav as Record<string, string>;
    for (const item of NAV_ITEMS) {
      expect(parseHelp(source(`${item.id}.md`), isHelpRoute).document.title, item.id).toBe(
        nav[item.label],
      );
    }
  });

  it('keeps each guide to one printed page', () => {
    for (const guide of GUIDES) {
      const words = source(join('guides', `${guide}.md`))
        .split(/\s+/)
        .filter(Boolean).length;
      // About as much as one A4 page holds at the guide's type size; the print journey prints each.
      expect(words, guide).toBeLessThanOrEqual(420);
    }
  });

  it('shows the help of the longest matching menu item, and the general help elsewhere', () => {
    expect(helpScreenOf('/leads')).toBe('leads');
    expect(helpScreenOf('/leads/new')).toBe('leads-new');
    expect(helpScreenOf('/leads/0199')).toBe('leads');
    expect(helpScreenOf('/admin/integrations/tally')).toBe('admin-tally');
    expect(helpScreenOf('/profile')).toBe(GENERAL_HELP);
    expect(helpScreenOf('/leadsx')).toBe(GENERAL_HELP);
    expect(helpScreenHref('leads-new')).toBe('/leads/new');
    expect(helpScreenHref(GENERAL_HELP)).toBe('/home');
  });

  it('gives every staff role but HR Admin a guide, and nobody else one', () => {
    for (const role of STAFF_ROLE_KEYS) {
      if (role === 'hr_admin') expect(guideFor(role)).toBeUndefined();
      else expect(GUIDES).toContain(guideFor(role));
    }
    expect(new Set(STAFF_ROLE_KEYS.map(guideFor).filter(Boolean))).toEqual(new Set(GUIDES));
    expect(guideFor('agent:triage')).toBeUndefined();
    expect(guideFor('system:workers')).toBeUndefined();
    expect(guideFor('toString')).toBeUndefined();
  });
});
