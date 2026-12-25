import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import type { ComponentProps, ReactNode } from 'react';

/** What a table shows where its columns do not fit: a name and a line each, which open to it all. */
export function OpenRows({
  label,
  rows,
}: {
  label: string;
  rows: readonly {
    id: string;
    name: ReactNode;
    under: ReactNode;
    line: ReactNode;
    facts: ComponentProps<typeof Facts>['items'];
    foot?: ReactNode;
  }[];
}) {
  return (
    <ul aria-label={label} className="divide-border border-border divide-y border-y">
      {rows.map(({ id, name, under, line, facts, foot }) => (
        <li key={id} className="py-1">
          <Fold
            title={
              <span className="flex flex-col">
                <span className="font-semibold">{name}</span>
                <span className="text-text-muted text-body-dense font-normal">{under}</span>
                <span className="text-body-dense font-normal">{line}</span>
              </span>
            }
          >
            <Facts items={facts} />
            {foot}
          </Fold>
        </li>
      ))}
    </ul>
  );
}
