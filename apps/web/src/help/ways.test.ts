import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { HOME, MENU_AREAS, MY_WORK, REPORTS, SETTINGS_GROUPS } from '../menu';
import { NAV_ITEMS } from '../nav';

const help = join(import.meta.dirname, '..', '..', 'help');

/** What the menu calls each address: the line that leads there, or the tab where a line has several. */
const names = new Map<string, Set<string>>();
const add = (screens: readonly string[], line: string) => {
  for (const id of screens) {
    const item = NAV_ITEMS.find((screen) => screen.id === id);
    if (item === undefined) throw new Error(`${id} is no screen`);
    const known = names.get(item.href) ?? new Set();
    names.set(item.href, known.add(screens.length > 1 ? en.nav[item.label] : line).add(line));
  }
};
for (const entry of [HOME, REPORTS, MY_WORK, ...MENU_AREAS.flatMap((area) => area.entries)]) {
  add(entry.screens, en.shell.menu[entry.key]);
}
for (const line of SETTINGS_GROUPS.flatMap((group) => group.lines)) {
  add(line.screens, en.settingsList.lines[line.key].name);
}

describe('a way that is written out in the help', () => {
  it('names what the menu names', () => {
    const wrong = readdirSync(help, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.md'))
      .flatMap((file) =>
        [...readFileSync(join(help, file), 'utf8').matchAll(/\[([^\]]+)\]\((\/[^)]*)\)/g)].flatMap(
          ([, words = '', href = '']) => {
            // What stands in the top bar and what a person starts have no line in the menu.
            const known = [...(names.get(href) ?? [])];
            return known.length === 0 || known.some((n) => n.toLowerCase() === words.toLowerCase())
              ? []
              : [`${file}: "${words}" is ${known.join(' or ')}`];
          },
        ),
      );
    expect(wrong).toEqual([]);
  });

  it('and so do the sentences that send a person to the settings', () => {
    const lines = Object.values(en.settingsList.lines).map((line) => line.name);
    const ways = [...JSON.stringify(en).matchAll(/Settings › (?<to>[^",]+)/g)].map(
      (way) => way.groups?.['to'] ?? '',
    );
    expect(ways.length).toBeGreaterThan(2);
    expect(ways.filter((to) => !lines.some((line) => to.startsWith(line)))).toEqual([]);
  });
});
