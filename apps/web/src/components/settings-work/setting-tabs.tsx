'use client';

import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { PageLink } from './page-link';

export interface SettingTab {
  href: Route;
  label: string;
  current: boolean;
  /** How many the view holds, as it is written. */
  count?: string | undefined;
}

/** The views of a setting as tabs, each with its address: the companies, or the business lines. */
export function SettingTabs({ label, tabs }: { label: string; tabs: readonly SettingTab[] }) {
  return (
    <PageTabs label={label}>
      {tabs.map((tab) => (
        <PageTab
          key={tab.href}
          current={tab.current}
          {...(tab.count === undefined ? {} : { count: <span data-dynamic>{tab.count}</span> })}
          asChild
        >
          <PageLink href={tab.href} scroll={false}>
            {tab.label}
          </PageLink>
        </PageTab>
      ))}
    </PageTabs>
  );
}
