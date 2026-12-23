import { OpenIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { Page } from '../../../components/shell/page';
import { settingsAccess, settingsTitle } from '../../../screens/settings-access';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return settingsTitle((await getTranslations('settingsList'))('title'));
}

/**
 * Settings: every setting the person may open, grouped by what it is about, each with a line on
 * what it is for (docs/08-design-system.md §5). The menu holds this one entry in their place.
 */
export default async function SettingsPage() {
  const groups = await settingsAccess();
  const t = await getTranslations('settingsList');
  return (
    <Page width="form" title={t('title')}>
      {groups.map((group) => (
        <Section key={group.key} title={t(`groups.${group.key}`)}>
          <ul className="bg-surface border-border divide-border flex flex-col divide-y rounded-lg border [&>li:first-child>a]:rounded-t-lg [&>li:last-child>a]:rounded-b-lg">
            {group.lines.map((line) => (
              <li key={line.key}>
                <Link
                  href={line.href}
                  className="hover:bg-highlight flex items-center gap-3 px-4 py-3 transition-colors duration-(--motion-fast) ease-out"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-medium">{t(`lines.${line.key}.name`)}</span>
                    <span className="text-text-muted text-body-dense">
                      {t(`lines.${line.key}.about`)}
                    </span>
                  </span>
                  <OpenIcon aria-hidden className="text-text-subtle size-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      ))}
    </Page>
  );
}
