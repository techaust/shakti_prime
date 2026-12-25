'use client';

import type { SavedViewDto, SavedViewScreen, SavedViewSettings } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ComponentProps, type SyntheticEvent } from 'react';
import type { ActionResult } from '../../actions/result';
import { FailureMessage, useFieldFailure } from './failure';
import { formText } from './form-data';
import { useCommand } from './use-command';
import type { ViewDialog, ViewStore } from './views-menu';

/** The Views menu's dialogs: save, update, rename or delete a view. Loaded on their first use. */
export function ViewsDialogs({
  open,
  active,
  screen,
  current,
  store,
  returnFocusTo,
  keeps = 'columns',
  onStored,
  onDeleted,
  onClose,
}: {
  open: ViewDialog;
  /** The view in use; every dialog but Save needs one. */
  active: SavedViewDto | undefined;
  screen: SavedViewScreen;
  current: SavedViewSettings;
  store: ViewStore;
  returnFocusTo: ComponentProps<typeof DialogContent>['returnFocusTo'];
  /** What a view of this list keeps, for the sentences that say so. */
  keeps?: 'columns' | 'filters';
  onStored: (view: SavedViewDto) => void;
  onDeleted: (view: SavedViewDto) => void;
  onClose: () => void;
}) {
  const t = useTranslations('common.grid');
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        {open === 'save' || (open === 'rename' && active !== undefined) ? (
          <NameForm
            store={store}
            screen={screen}
            view={open === 'rename' ? active : undefined}
            keeps={keeps}
            settings={open === 'rename' && active !== undefined ? active.settings : current}
            onCancel={onClose}
            onDone={(view) => {
              onStored(view);
              onClose();
              toast.success(
                open === 'rename'
                  ? t('viewRenamed', { name: view.name })
                  : t('viewSaved', { name: view.name }),
              );
            }}
          />
        ) : active === undefined ? null : open === 'update' ? (
          <ConfirmForm
            title={t('updateDialogTitle', { name: active.name })}
            intro={t(keeps === 'filters' ? 'updateDialogIntroFilters' : 'updateDialogIntro')}
            submit={t('updateViewSubmit')}
            action={store.save}
            input={{ id: active.id, screen, name: active.name, settings: current }}
            onCancel={onClose}
            onDone={(view: SavedViewDto) => {
              onStored(view);
              onClose();
              toast.success(t('viewUpdated', { name: view.name }));
            }}
          />
        ) : (
          <ConfirmForm
            title={t('deleteDialogTitle', { name: active.name })}
            intro={t('deleteDialogIntro')}
            submit={t('deleteViewSubmit')}
            danger
            action={store.remove}
            input={{ id: active.id }}
            onCancel={onClose}
            onDone={() => {
              onDeleted(active);
              onClose();
              toast.success(t('viewDeleted', { name: active.name }));
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

const NAME_FIELDS = ['name'] as const;

/** Save as a new view, or rename the view in use: one name field. */
function NameForm({
  store,
  screen,
  view,
  settings,
  keeps,
  onDone,
  onCancel,
}: {
  store: ViewStore;
  screen: SavedViewScreen;
  view: SavedViewDto | undefined;
  settings: SavedViewSettings;
  keeps: 'columns' | 'filters';
  onDone: (view: SavedViewDto) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('common.grid');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(store.save);
  const { fieldError, formFailure } = useFieldFailure(failure, NAME_FIELDS);
  const [blank, setBlank] = useState(false);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const name = formText(new FormData(e.currentTarget), 'name');
    setBlank(name === '');
    if (name === '') return;
    run({ ...(view === undefined ? {} : { id: view.id }), screen, name, settings }, onDone);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>
          {view === undefined ? t('saveDialogTitle') : t('renameDialogTitle', { name: view.name })}
        </DialogTitle>
        <DialogDescription>
          {t(keeps === 'filters' ? 'saveDialogIntroFilters' : 'saveDialogIntro')}
        </DialogDescription>
      </DialogHeader>
      <Field
        id="saved-view-name"
        label={t('viewName')}
        helper={t('viewNameHelper')}
        error={blank ? t('viewNameMissing') : fieldError('name')}
      >
        <Input
          name="name"
          maxLength={60}
          autoComplete="off"
          required
          defaultValue={view?.name ?? ''}
        />
      </Field>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {view === undefined ? t('saveViewSubmit') : t('renameViewSubmit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Update or delete the view in use: a sentence and one button. */
function ConfirmForm<I, T>({
  title,
  intro,
  submit,
  danger = false,
  action,
  input,
  onDone,
  onCancel,
}: {
  title: string;
  intro: string;
  submit: string;
  danger?: boolean;
  action: (input: I, idempotencyKey?: unknown) => Promise<ActionResult<T>>;
  input: I;
  onDone: (data: T) => void;
  onCancel: () => void;
}) {
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(action);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) run(input, onDone);
      }}
      className="flex flex-col gap-4"
      noValidate
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{intro}</DialogDescription>
      </DialogHeader>
      <FailureMessage failure={failure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" variant={danger ? 'danger' : 'primary'} pending={pending}>
          {submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
