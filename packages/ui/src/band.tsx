import { useId, type ReactNode } from 'react';
import {
  DoneIcon,
  GoodToKnowIcon,
  ICON_SIZE,
  NeedsYouIcon,
  WaitsIcon,
  WentWrongIcon,
} from './icons';
import { join, roomForButtons } from './join';
import { keepDates } from './keep-dates';

/** The look that `NoticeBand` and `WaitBand` share; the two say what each one means. */
export type BandLook = 'you' | 'others' | 'plain' | 'done' | 'failed';

const LOOK = {
  you: { box: 'bg-accent-soft', icon: 'text-accent-text', Icon: NeedsYouIcon },
  others: { box: 'bg-warning-soft', icon: 'text-warning', Icon: WaitsIcon },
  plain: { box: 'bg-surface-2', icon: 'text-text-muted', Icon: GoodToKnowIcon },
  done: { box: 'bg-success-soft', icon: 'text-success', Icon: DoneIcon },
  failed: { box: 'bg-danger-soft', icon: 'text-danger', Icon: WentWrongIcon },
} as const;

/** A failure is read out at once, a result when the screen reader is free, the rest in turn. */
const ROLE = { failed: 'alert', done: 'status' } as const satisfies Partial<
  Record<BandLook, string>
>;

export function Band({
  look,
  title,
  detail,
  who,
  action,
  region = false,
}: {
  look: BandLook;
  title: ReactNode;
  detail?: ReactNode;
  who?: ReactNode;
  action?: ReactNode;
  /** A place of the page, found by its title. */
  region?: boolean;
}) {
  const id = useId();
  const { box, icon, Icon } = LOOK[look];
  // The muted grey is measured on the calm tints only (docs/08-design-system.md §2.5).
  const second = look === 'you' || look === 'plain' ? 'text-text-muted' : 'text-text';
  return (
    <div
      role={look === 'failed' || look === 'done' ? ROLE[look] : region ? 'region' : undefined}
      aria-labelledby={region ? id : undefined}
      className={join('flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl px-4 py-3.5', box)}
    >
      <div className="flex min-w-0 grow basis-64 flex-wrap items-start gap-2.5">
        <Icon aria-hidden className={join(ICON_SIZE.menu, icon, 'mt-px shrink-0')} />
        {/* With large text on a small phone the words go under the icon and keep their width. */}
        <div className="min-w-0 grow basis-0 break-words max-md:basis-40">
          <p id={region ? id : undefined} className="text-text font-semibold">
            {keepDates(title)}
          </p>
          {detail === undefined ? null : <p className={second}>{keepDates(detail)}</p>}
        </div>
      </div>
      {who === undefined ? null : (
        // At the end of the line, where the button of one who may decide stands; where that has no
        // room, under the words.
        <p className="text-text min-w-0 pl-7 break-words max-md:w-full">{keepDates(who)}</p>
      )}
      {action === undefined ? null : (
        <div
          className={join(
            'flex shrink-0 flex-wrap gap-2 max-md:w-full max-md:[&>*]:grow',
            roomForButtons,
          )}
        >
          {action}
        </div>
      )}
    </div>
  );
}
