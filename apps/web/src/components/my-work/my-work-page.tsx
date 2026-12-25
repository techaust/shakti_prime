import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { readOwnIncentiveLines } from '../../actions/incentives';
import type { ScreenAccess } from '../../screens/access';
import { MY_WORK_TAB_HREF, myWorkTabs, type MyWorkTab } from '../../screens/my-work';
import { Page } from '../shell/page';

/**
 * A page of My work (docs/runs/phase7/vs-people.md point 12): one title and one row of tabs over a
 * person's own days, leave, claims and incentives. Incentives stands there once the ledger holds a
 * line of theirs; should that not be known, the row goes without it, and its page still opens.
 */
export async function MyWorkPage({
  screen,
  tab,
  description,
  primary,
  secondary,
  children,
}: {
  screen: ScreenAccess;
  tab: MyWorkTab;
  description?: ReactNode;
  primary?: ReactNode;
  secondary?: ReactNode;
  children: ReactNode;
}) {
  const [t, lines] = await Promise.all([getTranslations('myWork'), readOwnIncentiveLines()]);
  const tabs = myWorkTabs(screen.can, tab === 'incentives' || (lines.ok && lines.data.any));
  return (
    <Page
      title={t('title')}
      description={description}
      primary={primary}
      secondary={secondary}
      tabs={
        <PageTabs label={t('tabsLabel')}>
          {tabs.map((name) => (
            <PageTab key={name} asChild current={name === tab}>
              <Link href={MY_WORK_TAB_HREF[name]}>{t(`tabs.${name}`)}</Link>
            </PageTab>
          ))}
        </PageTabs>
      }
    >
      {children}
    </Page>
  );
}
