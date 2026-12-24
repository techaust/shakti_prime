'use client';

import type {
  ExtendAuthority,
  HubNamesDto,
  ItemHoldDto,
  ReorderRuleRowDto,
  StockItemDto,
  StockMovementRowDto,
} from '@shakti/contracts';
import { Button, toast, type ReturnFocusTo } from '@shakti/ui';
import { ChangeIcon } from '@shakti/ui/icons';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createContext, use, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { HoldChange } from './hold-change-dialog';
import { useKeptPlace } from '../dispatch/use-kept-place';
import type { BinStock } from './stock-dialogs';

// The forms are loaded only when someone opens one.
const AdjustDialog = dynamic(() => import('./stock-dialogs').then((m) => m.AdjustDialog));
const MoveDialog = dynamic(() => import('./stock-dialogs').then((m) => m.MoveDialog));
const ReverseDialog = dynamic(() => import('./stock-dialogs').then((m) => m.ReverseDialog));
const ChangeDialog = dynamic(() => import('./hold-change-dialog').then((m) => m.ChangeDialog));
const LevelDialog = dynamic(() => import('./level-dialogs').then((m) => m.LevelDialog));
const RemoveLevelQuestion = dynamic(() =>
  import('./level-dialogs').then((m) => m.RemoveLevelQuestion),
);

type Task =
  | { kind: 'adjust' | 'move' | 'level' }
  | { kind: 'remove_level'; rule: ReorderRuleRowDto }
  | { kind: 'reverse'; movement: StockMovementRowDto }
  | { kind: 'hold'; change: HoldChange; hold: ItemHoldDto };

type Open = (task: Task, returnFocusTo: ReturnFocusTo) => void;

const OpenTask = createContext<Open>(() => undefined);

/** What a person may do with the item, as the server worked it out from their grants. */
export interface ItemRights {
  adjust: boolean;
  move: boolean;
  /** Sets and removes reorder levels. */
  levels: boolean;
  /** The grant they extend a hold with, or null when they may not. */
  extend: ExtendAuthority | null;
}

/**
 * The forms of an item's page, one open at a time, for the buttons anywhere on it. What one saves
 * is read anew by the page.
 */
export function ItemTasks({
  entityId,
  item,
  hubs,
  stock,
  rules,
  extendAuthority,
  children,
}: {
  entityId: number;
  item: StockItemDto;
  hubs: HubNamesDto['hubs'];
  stock: readonly BinStock[];
  rules: readonly ReorderRuleRowDto[];
  extendAuthority: ExtendAuthority | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<{ task: Task; returnFocusTo: ReturnFocusTo } | undefined>();
  const close = () => {
    setOpen(undefined);
  };
  // Undoing a movement or extending a hold takes its own button away: the keyboard then goes to
  // the page's first control, never to the top of the window.
  const { bar: place, acted } = useKeptPlace(stock);
  const saved = () => {
    acted();
    setOpen(undefined);
    router.refresh();
  };
  const sites = hubs.filter((hub) => hub.kind !== 'transit');
  const common = { returnFocusTo: open?.returnFocusTo ?? (() => []), onClose: close };
  const task = open?.task;
  return (
    <OpenTask
      value={(next, returnFocusTo) => {
        setOpen({ task: next, returnFocusTo });
      }}
    >
      <div ref={place} className="contents">
        {children}
      </div>
      {task?.kind === 'adjust' ? (
        <AdjustDialog
          {...common}
          entityId={entityId}
          item={item}
          hubs={sites}
          stock={stock}
          onSaved={saved}
        />
      ) : null}
      {task?.kind === 'move' ? (
        <MoveDialog
          {...common}
          entityId={entityId}
          item={item}
          hubs={sites}
          stock={stock}
          onSaved={saved}
        />
      ) : null}
      {task?.kind === 'level' ? (
        <LevelDialog
          {...common}
          entityId={entityId}
          item={item}
          hubs={sites}
          rules={rules}
          onSaved={saved}
        />
      ) : null}
      {task?.kind === 'remove_level' ? (
        <RemoveLevelQuestion {...common} rule={task.rule} onSaved={saved} />
      ) : null}
      {task?.kind === 'reverse' ? (
        <ReverseDialog {...common} entityId={entityId} movement={task.movement} onSaved={saved} />
      ) : null}
      {task?.kind === 'hold' ? (
        <ChangeDialog
          open={{
            change: task.change,
            row: { ...task.hold, entityId, itemName: item.name },
            returnFocusTo: common.returnFocusTo,
          }}
          hubs={sites}
          extendAuthority={extendAuthority}
          onClose={close}
          onDone={(message) => {
            toast.success(message);
            saved();
          }}
        />
      ) : null}
    </OpenTask>
  );
}

/** Adjust stock, the button of the item's page. */
export function AdjustButton({ label }: { label: string }) {
  const open = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      variant="secondary"
      onClick={() => {
        open({ kind: 'adjust' }, () => [button.current]);
      }}
    >
      <ChangeIcon aria-hidden />
      {label}
    </Button>
  );
}

/** A More menu whose items open a form, which gives the focus back to the menu's button. */
function TaskMenu({
  label,
  items,
}: {
  label: string;
  items: (open: (task: Task) => void) => readonly MoreItem[];
}) {
  const open = use(OpenTask);
  const t = useTranslations('shell');
  const button = useRef<HTMLButtonElement>(null);
  return (
    <MoreMenu
      label={label}
      failed={t('moreFailed')}
      linkAs={Link as NonNullable<ComponentProps<typeof MoreMenu>['linkAs']>}
      buttonRef={button}
      items={items((task) => {
        open(task, () => [button.current]);
      })}
    />
  );
}

/** The rest of what the item's page does. */
export function ItemMore({
  label,
  rights,
  rules,
  links,
}: {
  label: string;
  rights: ItemRights;
  rules: readonly ReorderRuleRowDto[];
  links: readonly MoreItem[];
}) {
  const t = useTranslations('inventory.itemPage');
  return (
    <TaskMenu
      label={label}
      items={(open) => [
        ...(rights.move
          ? [
              {
                id: 'move',
                label: t('moveBins'),
                onSelect: () => {
                  open({ kind: 'move' });
                },
              },
            ]
          : []),
        ...(rights.levels
          ? [
              {
                id: 'level',
                label: rules.length === 0 ? t('setLevel') : t('changeLevel'),
                onSelect: () => {
                  open({ kind: 'level' });
                },
              },
              ...rules.map((rule) => ({
                id: `remove-${rule.id}`,
                label: t('removeLevel', { hub: rule.hubName }),
                serious: true,
                onSelect: () => {
                  open({ kind: 'remove_level', rule });
                },
              })),
            ]
          : []),
        ...links,
      ]}
    />
  );
}

/**
 * What a person may do with one hold: Extend stands on the row once the hold is about to end, and
 * is otherwise in the row's menu, with moving it to another hub and letting it go.
 */
export function HoldActions({
  hold,
  who,
  rights,
}: {
  hold: ItemHoldDto;
  /** Whom it is held for, for the buttons' names. */
  who: string;
  rights: ItemRights;
}) {
  const t = useTranslations('inventory.itemPage');
  const open = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  const extends_ = rights.extend !== null && !hold.extended;
  const now = extends_ && hold.endsSoon;
  return (
    <span className="inline-flex items-center gap-2">
      {now ? (
        <Button
          ref={button}
          size="sm"
          variant="secondary"
          aria-label={t('extendFor', { who })}
          onClick={() => {
            open({ kind: 'hold', change: 'extend', hold }, () => [button.current]);
          }}
        >
          {t('extend')}
        </Button>
      ) : null}
      <TaskMenu
        label={t('holdMore', { who })}
        items={(ask) => [
          ...(extends_ && !now
            ? [
                {
                  id: 'extend',
                  label: t('extendHold'),
                  onSelect: () => {
                    ask({ kind: 'hold', change: 'extend', hold });
                  },
                },
              ]
            : []),
          ...(rights.adjust
            ? [
                {
                  id: 'move',
                  label: t('moveHold'),
                  onSelect: () => {
                    ask({ kind: 'hold', change: 'move', hold });
                  },
                },
                {
                  id: 'release',
                  label: t('releaseHold'),
                  serious: true,
                  onSelect: () => {
                    ask({ kind: 'hold', change: 'release', hold });
                  },
                },
              ]
            : []),
        ]}
      />
    </span>
  );
}

/** Reverse, on a movement the person may still undo. */
export function ReverseButton({
  movement,
  label,
  name,
}: {
  movement: StockMovementRowDto;
  label: string;
  name: string;
}) {
  const open = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      size="sm"
      variant="secondary"
      aria-label={name}
      onClick={() => {
        open({ kind: 'reverse', movement }, () => [button.current]);
      }}
    >
      {label}
    </Button>
  );
}
