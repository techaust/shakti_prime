'use client';

import type {
  DeletedViewDto,
  DeleteViewInput,
  SavedViewDto,
  SavedViewScreen,
  SavedViewSettings,
  SaveViewInput,
} from '@shakti/contracts';
import {
  Button,
  DeferredMenu,
  Skeleton,
  toast,
  useDeferredPart,
  useFocusTargets,
  cn,
} from '@shakti/ui';
import { Bookmark } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ComponentType, type ComponentProps } from 'react';
import { deleteView, listSavedViews, saveView } from '../../actions/profile';
import type { ActionResult } from '../../actions/result';
import { FailureLater } from './failure-later';
import { useQuery } from './use-command';
import type { ViewsDialogs } from './views-dialogs';

/** Where views are kept: the person's own saved views, or the design preview's own copy. */
export interface ViewStore {
  list: (input: { screen: SavedViewScreen }) => Promise<ActionResult<SavedViewDto[]>>;
  save: (input: SaveViewInput, idempotencyKey?: unknown) => Promise<ActionResult<SavedViewDto>>;
  remove: (
    input: DeleteViewInput,
    idempotencyKey?: unknown,
  ) => Promise<ActionResult<DeletedViewDto>>;
}

const savedViewStore: ViewStore = { list: listSavedViews, save: saveView, remove: deleteView };

/** The dialog open over the grid. */
export type ViewDialog = 'save' | 'update' | 'rename' | 'delete';

const loadDialogs = () => import('./views-dialogs').then((m) => m.ViewsDialogs);

/**
 * The Views menu beside a grid (docs/08-design-system.md §6): apply one of the person's saved views, go back to
 * the standard view, save what the grid shows now as a new view, or update, rename or delete the
 * view in use. The views are read the first time the menu opens, and the code of the menu and of its
 * dialogs is fetched on their first use.
 */
export function ViewsMenu({
  screen,
  current,
  standard,
  onApply,
  store = savedViewStore,
  keeps = 'columns',
}: {
  screen: SavedViewScreen;
  /** The grid as the person sees it now. */
  current: SavedViewSettings;
  standard: SavedViewSettings;
  onApply: (settings: SavedViewSettings) => void;
  store?: ViewStore;
  /** A list whose filters stand in its address keeps those; a grid its columns, order and height. */
  keeps?: 'columns' | 'filters';
}) {
  const t = useTranslations('common.grid');
  const common = useTranslations('common');
  const [views, setViews] = useState<SavedViewDto[] | undefined>();
  const [activeId, setActiveId] = useState<string | undefined>();
  const [open, setOpen] = useState<ViewDialog | undefined>();
  const [Dialogs, setDialogs] = useState<ComponentType<ComponentProps<typeof ViewsDialogs>>>();
  const dialogs = useDeferredPart(loadDialogs);
  const { load, pending, failure } = useQuery<SavedViewDto[]>();
  const active = views?.find((v) => v.id === activeId);
  // The dialogs open from menu items that have gone when they close: focus goes back to the
  // Views button (docs/08-design-system.md §6, Dialog).
  const trigger = useFocusTargets<'views'>();
  const returnFocusTo = () => [trigger.get('views')];

  function menuOpened(isOpen: boolean) {
    if (!isOpen) return;
    dialogs.preload();
    if (pending || (views !== undefined && failure === undefined)) return;
    load(() => store.list({ screen }), setViews);
  }

  const openDialog = (dialog: ViewDialog) => {
    // The menu gives the focus back to the Views button as it closes, so that is where they are.
    dialogs.request(
      trigger.get('views'),
      (part) => {
        setDialogs(() => part);
        setOpen(dialog);
      },
      () => {
        toast.error(common('openFailed'));
      },
    );
  };
  const stored = (view: SavedViewDto) => {
    setViews((all) =>
      [...(all ?? []).filter((v) => v.id !== view.id), view].sort((a, b) =>
        a.name.localeCompare(b.name, 'en-IN'),
      ),
    );
    setActiveId(view.id);
  };

  return (
    <>
      <DeferredMenu
        modal={false}
        pending={dialogs.pending}
        onOpenChange={menuOpened}
        className="max-w-72"
        failed={common('openFailed')}
        trigger={
          <Button ref={trigger.ref('views')} variant="secondary" size="sm">
            <Bookmark aria-hidden />
            {/* On a phone a list's own two buttons need the room of the word. */}
            <span className={cn('max-w-40 truncate', keeps === 'filters' && 'max-md:sr-only')}>
              {active?.name ?? t('viewsButton')}
            </span>
          </Button>
        }
      >
        {(menu) => (
          <>
            <menu.DropdownMenuLabel>{t('viewsTitle')}</menu.DropdownMenuLabel>
            {views === undefined ? (
              failure === undefined ? (
                <div className="flex flex-col gap-2 px-2 py-1.5" aria-busy="true">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              ) : (
                <div className="px-2 py-1.5 text-sm">
                  <FailureLater failure={failure} />
                </div>
              )
            ) : views.length === 0 ? (
              <p className="text-text-muted px-2 py-1.5 text-sm">{t('viewsNone')}</p>
            ) : (
              <menu.DropdownMenuRadioGroup
                value={activeId ?? ''}
                onValueChange={(id) => {
                  const view = views.find((v) => v.id === id);
                  if (view === undefined) return;
                  setActiveId(view.id);
                  onApply(view.settings);
                }}
              >
                {views.map((v) => (
                  <menu.DropdownMenuRadioItem key={v.id} value={v.id}>
                    <span className="truncate">{v.name}</span>
                  </menu.DropdownMenuRadioItem>
                ))}
              </menu.DropdownMenuRadioGroup>
            )}
            <menu.DropdownMenuSeparator />
            {active === undefined ? null : (
              <menu.DropdownMenuItem
                onSelect={() => {
                  setActiveId(undefined);
                  onApply(standard);
                }}
              >
                {t('standardView')}
              </menu.DropdownMenuItem>
            )}
            <menu.DropdownMenuItem
              onSelect={() => {
                openDialog('save');
              }}
            >
              {t('saveNewView')}
            </menu.DropdownMenuItem>
            {active === undefined ? null : (
              <>
                <menu.DropdownMenuItem
                  onSelect={() => {
                    openDialog('update');
                  }}
                >
                  {t('updateView')}
                </menu.DropdownMenuItem>
                <menu.DropdownMenuItem
                  onSelect={() => {
                    openDialog('rename');
                  }}
                >
                  {t('renameView')}
                </menu.DropdownMenuItem>
                <menu.DropdownMenuItem
                  onSelect={() => {
                    openDialog('delete');
                  }}
                >
                  {t('deleteView')}
                </menu.DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DeferredMenu>
      {open === undefined || Dialogs === undefined ? null : (
        <Dialogs
          open={open}
          active={active}
          screen={screen}
          current={current}
          store={store}
          keeps={keeps}
          returnFocusTo={returnFocusTo}
          onStored={stored}
          onDeleted={(view) => {
            setViews((all) => all?.filter((v) => v.id !== view.id));
            setActiveId(undefined);
          }}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </>
  );
}
