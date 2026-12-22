import { cn } from '@shakti/ui';
import type { Route } from 'next';
import Link from 'next/link';

/**
 * H4: the General Manager's and the Executive's `/home` as two views, their own and Inventory:
 * plain links (the pattern of `ProcurementTabs`), so neither view reads the other's figures.
 */
export function HomeTabs({
  current,
  label,
  own,
  inventory,
}: {
  current: 'own' | 'inventory';
  label: string;
  own: string;
  inventory: string;
}) {
  const tabs = [
    { key: 'own', href: '/home', text: own },
    { key: 'inventory', href: '/home?view=inventory', text: inventory },
  ] as const;
  return (
    <nav aria-label={label} className="border-border flex gap-1 border-b">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href as Route}
          aria-current={current === tab.key ? 'page' : undefined}
          className={cn(
            'text-text-muted hover:text-text -mb-px rounded-t-md border-b-2 border-transparent px-3 py-2 font-medium',
            current === tab.key && 'border-accent text-text',
          )}
        >
          {tab.text}
        </Link>
      ))}
    </nav>
  );
}
