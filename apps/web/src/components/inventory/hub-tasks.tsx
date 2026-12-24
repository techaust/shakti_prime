'use client';

import type { BinDto } from '@shakti/contracts';
import { Button, Field, Select, toast, type ReturnFocusTo } from '@shakti/ui';
import { AddIcon } from '@shakti/ui/icons';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { Question } from '@shakti/ui/question';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { createContext, use, useRef, useState, type ReactNode } from 'react';
import { archiveBin, archiveHub } from '../../actions/inventory';
import { FailureMessage } from '../screens/failure';
import { FailureWords } from '../screens/save-failure';
import { useCommand } from '../screens/use-command';
import { withQuery } from '../../screens/grown-list';
import type { Hub } from './hub-forms';
import { useHubBins } from './use-hub-bins';

// The forms are loaded only when someone opens one.
const HubForm = dynamic(() => import('./hub-forms').then((m) => m.HubForm));
const BinForm = dynamic(() => import('./hub-forms').then((m) => m.BinForm));
const LabelsDialog = dynamic(() => import('./labels-dialog').then((m) => m.LabelsDialog));

const hubHref = (hubId: string, company?: number) =>
  withQuery('/inventory/hubs', {
    company: company === undefined ? undefined : String(company),
    hub: hubId,
  }) as Route;

type Task =
  | { kind: 'hub'; hub: Hub | undefined }
  | { kind: 'bin'; hub: Hub; bin: BinDto | undefined }
  | { kind: 'archive_hub'; hub: Hub }
  | { kind: 'archive_bin'; bin: BinDto }
  // Q1 labels
  | { kind: 'print_hub'; hub: Hub }
  | { kind: 'print_bin'; hub: Hub; bin: BinDto };

const OpenTask = createContext<(task: Task, returnFocusTo: ReturnFocusTo) => void>(() => undefined);

/**
 * The forms of Hubs and bins, one open at a time, for the buttons anywhere on the page: a hub, a
 * bin, archiving either, and their labels. What one saves is read anew by the page.
 */
export function HubTasks({
  labelsFor,
  children,
}: {
  /** The company labels are printed in, when the person may print them. */
  labelsFor: number | null;
  children: ReactNode;
}) {
  const labels = useTranslations('inventory.labels');
  const router = useRouter();
  const [open, setOpen] = useState<{ task: Task; to: ReturnFocusTo } | undefined>();
  const close = () => {
    setOpen(undefined);
  };
  const saved = () => {
    close();
    router.refresh();
  };
  const task = open?.task;
  const form = {
    returnFocusTo: open?.to ?? (() => [null]),
    onClose: close,
  };
  return (
    <OpenTask
      value={(next, to) => {
        setOpen({ task: next, to });
      }}
    >
      {children}
      {task?.kind === 'hub' ? (
        <HubForm
          {...form}
          hub={task.hub}
          onSaved={(hubId) => {
            saved();
            // A new hub is shown at once, to give it its bins.
            if (task.hub === undefined) router.push(hubHref(hubId));
          }}
        />
      ) : null}
      {task?.kind === 'bin' ? (
        <BinForm {...form} hub={task.hub} bin={task.bin} onSaved={saved} />
      ) : null}
      {task?.kind === 'archive_hub' || task?.kind === 'archive_bin' ? (
        <ArchiveQuestion
          {...form}
          task={task}
          onDone={() => {
            close();
            if (task.kind === 'archive_hub') router.push('/inventory/hubs');
            router.refresh();
          }}
        />
      ) : null}
      {task?.kind === 'print_hub' && labelsFor !== null ? (
        <HubLabels {...form} hub={task.hub} entityId={labelsFor} />
      ) : null}
      {task?.kind === 'print_bin' && labelsFor !== null ? (
        <LabelsDialog
          {...form}
          mode="either"
          entityId={labelsFor}
          labelKind="bin"
          ids={[task.bin.id]}
          title={labels('printBinTitle', { bin: task.bin.code })}
          intro={labels('printBinIntro', { hub: task.hub.name })}
        />
      ) : null}
    </OpenTask>
  );
}

interface FormProps {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}

/** The labels of every bin of a hub, once its bins are read. */
function HubLabels({ hub, entityId, ...form }: FormProps & { hub: Hub; entityId: number }) {
  const labels = useTranslations('inventory.labels');
  const { bins, failure } = useHubBins(hub.id);
  if (failure !== undefined) return <FailureMessage failure={failure} />;
  if (bins === undefined) return null;
  return (
    <LabelsDialog
      {...form}
      mode="print"
      entityId={entityId}
      labelKind="bin"
      ids={bins.map((bin) => bin.id)}
      title={labels('printHubTitle', { name: hub.name })}
      intro={labels('printHubIntro', { count: bins.length })}
    />
  );
}

/** Asks before a hub or a bin goes out of use. One that holds stock is refused, and says so. */
function ArchiveQuestion({
  task,
  returnFocusTo,
  onClose,
  onDone,
}: FormProps & {
  task: Extract<Task, { kind: 'archive_hub' | 'archive_bin' }>;
  onDone: () => void;
}) {
  const t = useTranslations('inventory.hubs');
  const hub = useCommand(archiveHub);
  const bin = useCommand(archiveBin);
  const { pending, failure } = task.kind === 'archive_hub' ? hub : bin;
  const done = () => {
    toast.success(t('archived'));
    onDone();
  };
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={
        task.kind === 'archive_hub'
          ? t('archiveHubTitle', { name: task.hub.name })
          : t('archiveBinTitle', { bin: task.bin.code })
      }
      detail={task.kind === 'archive_hub' ? t('archiveHubIntro') : t('archiveBinIntro')}
      confirmLabel={t('archiveSubmit')}
      keepLabel={t('archiveKeep')}
      serious
      pending={pending}
      {...(failure === undefined ? {} : { error: <FailureWords failure={failure} /> })}
      failed={t('questionFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        if (task.kind === 'archive_hub') hub.run({ hubId: task.hub.id }, done);
        else bin.run({ binId: task.bin.id }, done);
      }}
    />
  );
}

/** *Add a hub*, for whoever changes hubs. */
export function AddHubButton() {
  const t = useTranslations('inventory.hubs');
  const openTask = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      onClick={() => {
        openTask({ kind: 'hub', hub: undefined }, () => [button.current]);
      }}
    >
      <AddIcon aria-hidden />
      {t('addHub')}
    </Button>
  );
}

/** *Add a bin* to the hub shown. */
export function AddBinButton({ hub }: { hub: Hub }) {
  const t = useTranslations('inventory.hubs');
  const openTask = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <Button
      ref={button}
      variant="secondary"
      onClick={() => {
        openTask({ kind: 'bin', hub, bin: undefined }, () => [button.current]);
      }}
    >
      <AddIcon aria-hidden />
      {t('addBin')}
    </Button>
  );
}

/** Chooses the hub the page shows. */
export function HubSelect({
  hubs,
  current,
  company,
}: {
  hubs: readonly { id: string; name: string }[];
  current: string;
  /** The company the other tabs of Stock are of, kept in the address. */
  company: number | undefined;
}) {
  const t = useTranslations('inventory.hubs');
  const router = useRouter();
  return (
    <Field id="hubs-hub" label={t('hub')}>
      <Select
        value={current}
        onChange={(event) => {
          router.push(hubHref(event.currentTarget.value, company));
        }}
      >
        {hubs.map((hub) => (
          <option key={hub.id} value={hub.id}>
            {hub.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** A More of the page: its lines with the forms they open, and the keyboard back at its button. */
function TaskMenu({
  label,
  lines,
}: {
  label: string;
  lines: readonly { id: string; label: string; serious?: boolean; task: Task }[];
}) {
  const shell = useTranslations('shell');
  const openTask = use(OpenTask);
  const button = useRef<HTMLButtonElement>(null);
  if (lines.length === 0) return null;
  return (
    <MoreMenu
      label={label}
      failed={shell('moreFailed')}
      buttonRef={button}
      items={lines.map(({ task, ...line }): MoreItem => ({
        ...line,
        onSelect: () => {
          openTask(task, () => [button.current]);
        },
      }))}
    />
  );
}

/** What is done with a whole hub. */
export function HubMore({ hub, edits, labels }: { hub: Hub; edits: boolean; labels: boolean }) {
  const t = useTranslations('inventory.hubs');
  const words = useTranslations('inventory.labels');
  return (
    <TaskMenu
      label={t('moreOf', { name: hub.name })}
      lines={[
        ...(labels
          ? [
              {
                id: 'labels',
                label: words('printLabels'),
                task: { kind: 'print_hub', hub } as const,
              },
            ]
          : []),
        ...(edits
          ? [
              { id: 'edit', label: t('editHub'), task: { kind: 'hub', hub } as const },
              {
                id: 'archive',
                label: t('archiveHub'),
                serious: true,
                task: { kind: 'archive_hub', hub } as const,
              },
            ]
          : []),
      ]}
    />
  );
}

/** What is done with one bin. The receiving and the dispatch bin stay as long as their hub. */
export function BinMore({
  hub,
  bin,
  edits,
  labels,
}: {
  hub: Hub;
  bin: BinDto;
  edits: boolean;
  labels: boolean;
}) {
  const t = useTranslations('inventory.hubs');
  const words = useTranslations('inventory.labels');
  return (
    <TaskMenu
      label={t('moreOf', { name: bin.code })}
      lines={[
        ...(labels
          ? [
              {
                id: 'label',
                label: words('firstLabel'),
                task: { kind: 'print_bin', hub, bin } as const,
              },
            ]
          : []),
        ...(edits
          ? [{ id: 'edit', label: t('editBin'), task: { kind: 'bin', hub, bin } as const }]
          : []),
        ...(edits && bin.kind !== 'receiving' && bin.kind !== 'dispatch'
          ? [
              {
                id: 'archive',
                label: t('archiveBin'),
                serious: true,
                task: { kind: 'archive_bin', bin } as const,
              },
            ]
          : []),
      ]}
    />
  );
}
