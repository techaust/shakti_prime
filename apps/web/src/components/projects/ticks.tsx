import { DoneIcon, ICON_SIZE, NeedsYouIcon, WaitsIcon } from '@shakti/ui/icons';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

/** Done, waited for, or something a person must see to. */
export type TickState = 'done' | 'waits' | 'needs';

const LOOK = {
  done: { icon: DoneIcon, tone: 'bg-success-soft text-success' },
  waits: { icon: WaitsIcon, tone: 'bg-surface-2 text-text-muted' },
  needs: { icon: NeedsYouIcon, tone: 'bg-warning-soft text-warning' },
} as const satisfies Record<TickState, { icon: unknown; tone: string }>;

export interface Tick {
  id: string;
  state: TickState;
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
}

/**
 * What a step needs, each once, done or still open: told by the icon, its words for a screen
 * reader and the line under it, never by the colour alone.
 */
export function Ticks({ label, ticks }: { label: string; ticks: readonly Tick[] }) {
  const t = useTranslations('projects.ticks');
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col self-stretch">
      {ticks.map(({ id, state, title, detail, action }) => {
        const { icon: Icon, tone } = LOOK[state];
        return (
          <li key={id} className="border-border flex min-w-0 gap-3 border-b py-3">
            <span
              className={`flex size-6 shrink-0 items-center justify-center rounded-full ${tone}`}
            >
              <Icon aria-hidden className={ICON_SIZE.inline} />
              <span className="sr-only">{t(state)}: </span>
            </span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
              <span className="flex min-w-0 flex-1 basis-44 flex-col gap-0.5 break-words">
                <span className="font-medium">{title}</span>
                {detail === undefined || detail === null ? null : (
                  <span className="text-text-muted">{detail}</span>
                )}
              </span>
              {action === undefined || action === null ? null : (
                <span className="shrink-0">{action}</span>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
