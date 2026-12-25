import { createTranslator } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';

// What the list says and where its lines lead; who gets which line is in
// `src/menu.test.ts`, and the page's guard in `tests/settings-page.test.ts`.
vi.mock('next-intl/server', () => ({
  getTranslations: (namespace: 'settingsList') =>
    Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
}));
// Drawn here in one go, which a part that waits for the session does not allow.
vi.mock('../../../components/shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../../screens/settings-access', () => ({
  settingsAccess: () =>
    Promise.resolve([
      {
        key: 'people',
        lines: [
          { key: 'shiftsLeaveAndHolidays', href: '/hr/shifts', screens: [] },
          { key: 'offices', href: '/hr/offices', screens: [] },
        ],
      },
      { key: 'safety', lines: [{ key: 'activityLog', href: '/admin/activity', screens: [] }] },
    ]),
  settingsTitle: (title: string) => Promise.resolve({ title }),
}));

const { default: SettingsPage, generateMetadata } = await import('./page');

describe('the list of the settings', () => {
  it('names each group and line it is given, with what the line is for', async () => {
    const html = renderToStaticMarkup(await SettingsPage());
    expect(
      [...html.matchAll(/<h([12])[^>]*>([^<]+)</g)].map(([, level, text]) => [level, text]),
    ).toEqual([
      ['1', 'Settings'],
      ['2', 'People'],
      ['2', 'Safety'],
    ]);
    expect([...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href)).toEqual([
      '/hr/shifts',
      '/hr/offices',
      '/admin/activity',
    ]);
    for (const text of ['Shifts, leave and holidays', 'Where people check in', 'Activity log']) {
      expect(html).toContain(text);
    }
    expect(await generateMetadata()).toEqual({ title: 'Settings' });
  });
});
