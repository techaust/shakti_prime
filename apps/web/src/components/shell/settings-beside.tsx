'use client';

import { cn } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { settingsLineAt, type ShellSettings } from './staff-menu';

/**
 * A setting with the list of the settings at its left on a wide screen (docs/08-design-system.md
 * §5), the open one marked. Every other page is drawn as it is. On a narrower screen, where a wide
 * table needs the room, the header's way back leads to the same list (`HeaderBack`).
 */
export function SettingsBeside({
  settings,
  children,
}: {
  settings: ShellSettings;
  children: ReactNode;
}) {
  const t = useTranslations('shell.menu');
  const open = settingsLineAt(usePathname(), settings);
  return (
    // The same elements either way, so that a page is never drawn afresh for the list beside it.
    <div className={cn(open !== undefined && '2xl:flex 2xl:gap-9')}>
      {open === undefined ? null : (
        <nav aria-label={t('settings')} className="w-54 shrink-0 max-2xl:hidden">
          {settings.map((group) => (
            <div key={group.key} className="mb-4">
              <h2 className="text-text-subtle text-caption px-2 pb-1 font-medium">{group.name}</h2>
              <ul className="flex flex-col gap-0.5">
                {group.lines.map((line) => (
                  <li key={line.key}>
                    <Link
                      href={line.href}
                      aria-current={line.key === open.key ? 'page' : undefined}
                      className="text-text-muted hover:bg-highlight hover:text-text aria-[current=page]:text-text aria-[current=page]:border-border-strong aria-[current=page]:bg-surface-2 flex min-h-8.5 items-center rounded-md border border-transparent px-2 py-1 font-medium transition-colors duration-(--motion-fast) ease-out"
                    >
                      {line.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
