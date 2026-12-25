'use client';

import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import type { Route } from 'next';
import { useLinkStatus } from 'next/link';
import type { ReactNode } from 'react';
import { PageLink } from './page-link';

export interface SettingTab {
  href: Route;
  label: string;
  current: boolean;
  /** How many the view holds, as it is written. */
  count?: string | undefined;
}

/**
 * A tab's words, in the accent from the press until its page is there. The view that is open stays
 * marked meanwhile, since what stands under the tabs is still its own.
 */
function TabName({ children }: { children: ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className={pending ? 'text-accent-text motion-safe:animate-pulse' : undefined}>
      {children}
    </span>
  );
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
            <TabName>{tab.label}</TabName>
          </PageLink>
        </PageTab>
      ))}
    </PageTabs>
  );
}
