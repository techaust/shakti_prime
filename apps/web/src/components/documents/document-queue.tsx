'use client';

import type {
  DocumentKind,
  DocumentQueueDto,
  DocumentQueueItemDto,
  DocumentRequirementKey,
} from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  Select,
  StatusBadge,
  Textarea,
  toast,
} from '@shakti/ui';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import {
  fileWaitingDocument,
  loadDocumentQueue,
  openWaitingDocument,
  rejectWaitingDocument,
} from '../../actions/document-collection';
import { DOCUMENT_KINDS, SENSITIVE_DOCUMENT_KINDS } from '../../screens/document-values';
import { formatDateTime } from '../../screens/format';
import { documentQueueHref } from '../../screens/projects';
import { useDocumentNames } from './document-names';
import { lookIfChanged } from '../screens/company-look';
import { settle } from '../screens/settle';
import { FailureMessage, useFieldFailure } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery, useSentWith, type CommandFailure } from '../screens/use-command';

interface Dialogs {
  kind: 'file' | 'reject';
  item: DocumentQueueItemDto;
}

/**
 * Documents waiting for a person (docs/03-roadmap-appendix/phase4.md §7.5 point 5): each document
 * a customer sent on WhatsApp that the platform did not file, oldest first, with its masked copy,
 * what we think it is and how sure we are, what was asked for and why it waits; File (choosing or
 * confirming what it is) or Reject (with the reason).
 */
export function DocumentQueue({
  companies,
  entityId,
  initial,
  elsewhere,
}: {
  companies: readonly { id: number; name: string }[];
  /** The company shown, as the address names it. */
  entityId: number;
  initial: DocumentQueueDto;
  /** The person's other companies with documents waiting, and how many. */
  elsewhere: readonly { id: number; name: string; waiting: number }[];
}) {
  const t = useTranslations('documents.queue');
  const router = useRouter();
  const [queue, setQueue] = useState(initial);
  const [dialog, setDialog] = useState<Dialogs | undefined>();
  const read = useQuery<DocumentQueueDto>();
  const opener = useOpenWaiting();

  function reload() {
    read.load(() => loadDocumentQueue({ entityId }), setQueue);
  }

  return (
    <div className="flex flex-col gap-4">
      {companies.length > 1 ? (
        <Field id="queue-company" label={t('company')}>
          <Select
            value={String(entityId)}
            onChange={(e) => {
              router.push(documentQueueHref(Number(e.currentTarget.value)));
            }}
          >
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {elsewhere.length === 0 ? null : (
        <p className="flex flex-wrap gap-x-3 gap-y-1">
          {t('elsewhere')}
          {elsewhere.map((c) => (
            <Link
              key={c.id}
              href={documentQueueHref(c.id)}
              className="text-accent-text hover:underline"
            >
              {t('elsewhereCompany', { company: c.name, count: c.waiting })}
            </Link>
          ))}
        </p>
      )}
      <FailureMessage failure={read.failure ?? opener.failure} />
      {queue.items.length === 0 ? (
        <EmptyState message={t('empty')} />
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t('listLabel')}>
          {queue.items.map((item) => (
            <QueueItem
              key={item.intakeId}
              item={item}
              opening={opener.opening}
              onOpen={() => {
                opener.open(item.entityId, item.intakeId);
              }}
              onFile={() => {
                setDialog({ kind: 'file', item });
              }}
              onReject={() => {
                setDialog({ kind: 'reject', item });
              }}
            />
          ))}
        </ul>
      )}
      {queue.next === null ? null : (
        <Button
          variant="secondary"
          pending={read.pending}
          onClick={() => {
            const after = queue.next;
            read.load(
              () => loadDocumentQueue({ entityId, after }),
              (more) => {
                setQueue({ ...more, items: [...queue.items, ...more.items] });
              },
            );
          }}
        >
          {t('loadMore')}
        </Button>
      )}
      {dialog === undefined ? null : (
        <QueueDialog
          dialog={dialog}
          canFileSensitive={queue.canFileSensitive}
          onCancel={() => {
            setDialog(undefined);
          }}
          onDone={() => {
            setDialog(undefined);
            reload();
          }}
        />
      )}
    </div>
  );
}

function QueueItem({
  item,
  opening,
  onOpen,
  onFile,
  onReject,
}: {
  item: DocumentQueueItemDto;
  opening: boolean;
  onOpen: () => void;
  onFile: () => void;
  onReject: () => void;
}) {
  const t = useTranslations('documents.queue');
  const docs = useTranslations('documents');
  const { stepName } = useDocumentNames();
  const project = item.projectNo ?? t('projectHidden');
  const asked = new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
    item.requirementKeys.map((k) => docs(`requirement.${k}`)),
  );
  return (
    <li className="border-border bg-surface flex flex-col gap-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-h3">
          <Link
            href={`/projects/${String(item.entityId)}/${item.projectId}?tab=documents` as Route}
            className="text-accent-text hover:underline"
          >
            {project}
          </Link>
          {item.customerName === null ? null : (
            <span className="text-text-muted font-normal"> · {item.customerName}</span>
          )}
        </h2>
        <span className="text-text-muted text-sm">
          {t('received', { at: formatDateTime(item.receivedAt) })}
        </span>
      </div>
      <p>
        {item.suggestedKind === null || item.confidence === null
          ? t('noSuggestion')
          : t('suggestion', {
              kind: docs(`kind.${item.suggestedKind}`),
              percent: Math.round(item.confidence * 100),
            })}
      </p>
      <p className="text-text-muted text-sm">
        {t('asked', { step: stepName(item.stepKey), documents: asked })}
      </p>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <StatusBadge tone="warning">{docs(`reviewReason.${item.reviewReason}`)}</StatusBadge>
        {item.sensitive ? <StatusBadge tone="neutral">{t('sensitive')}</StatusBadge> : null}
      </p>
      <div className="flex flex-wrap gap-2">
        {item.canOpen ? (
          <Button size="sm" variant="secondary" pending={opening} onClick={onOpen}>
            {t('open')}
          </Button>
        ) : (
          <span className="text-text-muted text-sm">{t('cannotOpen')}</span>
        )}
        {item.canOpen ? (
          <>
            <Button size="sm" onClick={onFile}>
              {t('fileIt')}
            </Button>
            <Button size="sm" variant="secondary" onClick={onReject}>
              {t('reject')}
            </Button>
          </>
        ) : null}
      </div>
    </li>
  );
}

function QueueDialog({
  dialog,
  canFileSensitive,
  onCancel,
  onDone,
}: {
  dialog: Dialogs;
  canFileSensitive: boolean;
  onCancel: () => void;
  onDone: () => void;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        {dialog.kind === 'file' ? (
          <FileForm
            item={dialog.item}
            canFileSensitive={canFileSensitive}
            onCancel={onCancel}
            onDone={onDone}
          />
        ) : (
          <RejectForm item={dialog.item} onCancel={onCancel} onDone={onDone} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const NO_REQUIREMENT = 'none';

/**
 * File: what the paper is, with our suggestion chosen when there is one, and what it is filed as,
 * which the person always chooses, since a paper is often not the first one asked for.
 */
function FileForm({
  item,
  canFileSensitive,
  onCancel,
  onDone,
}: {
  item: DocumentQueueItemDto;
  canFileSensitive: boolean;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('documents.queue');
  const docs = useTranslations('documents');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(fileWaitingDocument);
  const { fieldError, formFailure } = useFieldFailure(failure, ['kind', 'requirementKey']);
  const [missing, setMissing] = useState<{ kind?: boolean; requirement?: boolean }>({});
  const sensitive = SENSITIVE_DOCUMENT_KINDS as readonly string[];
  // An identity or bank paper is filed only as one; anyone else's choice leaves those out.
  const kinds = DOCUMENT_KINDS.filter((k) =>
    item.sensitive ? sensitive.includes(k) : canFileSensitive || !sensitive.includes(k),
  );
  const suggested =
    item.suggestedKind !== null && kinds.includes(item.suggestedKind) ? item.suggestedKind : '';

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const kind = DOCUMENT_KINDS.find((k) => k === formText(data, 'kind'));
    const requirement = formText(data, 'requirementKey');
    setMissing({ kind: kind === undefined, requirement: requirement === '' });
    if (kind === undefined || requirement === '') return;
    run(
      {
        entityId: item.entityId,
        intakeId: item.intakeId,
        kind,
        requirementKey:
          requirement === NO_REQUIREMENT
            ? null
            : (item.requirementKeys.find((k: DocumentRequirementKey) => k === requirement) ?? null),
      },
      () => {
        toast.success(t('filedToast'));
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('fileTitle')}</DialogTitle>
        <DialogDescription>{t('fileIntro')}</DialogDescription>
      </DialogHeader>
      <Field
        id="queue-kind"
        label={t('kind')}
        error={missing.kind ? t('kindMissing') : fieldError('kind')}
      >
        <Select
          name="kind"
          defaultValue={suggested}
          required
          onChange={() => {
            setMissing((now) => ({ ...now, kind: false }));
          }}
        >
          <option value="" disabled>
            {t('chooseKind')}
          </option>
          {kinds.map((k: DocumentKind) => (
            <option key={k} value={k}>
              {docs(`kind.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        id="queue-requirement"
        label={t('requirement')}
        error={missing.requirement ? t('requirementMissing') : fieldError('requirementKey')}
      >
        <Select
          name="requirementKey"
          defaultValue=""
          required
          onChange={() => {
            setMissing((now) => ({ ...now, requirement: false }));
          }}
        >
          <option value="" disabled>
            {t('chooseKind')}
          </option>
          {item.requirementKeys.map((k) => (
            <option key={k} value={k}>
              {docs(`requirement.${k}`)}
            </option>
          ))}
          <option value={NO_REQUIREMENT}>{t('noRequirement')}</option>
        </Select>
      </Field>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('fileSubmit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

function RejectForm({
  item,
  onCancel,
  onDone,
}: {
  item: DocumentQueueItemDto;
  onCancel: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('documents.queue');
  const common = useTranslations('common');
  const { run, pending, failure } = useCommand(rejectWaitingDocument);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reason']);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    run(
      { entityId: item.entityId, intakeId: item.intakeId, reason: formText(data, 'reason') },
      () => {
        toast.success(t('rejectedToast'));
        onDone();
      },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <DialogHeader>
        <DialogTitle>{t('rejectTitle')}</DialogTitle>
        <DialogDescription>{t('rejectIntro')}</DialogDescription>
      </DialogHeader>
      <Field id="queue-reason" label={t('reason')} error={fieldError('reason')}>
        <Textarea name="reason" rows={3} maxLength={300} required />
      </Field>
      <FailureMessage failure={formFailure} />
      <DialogFooter>
        <Button variant="secondary" onClick={onCancel}>
          {common('cancel')}
        </Button>
        <Button type="submit" variant="danger" pending={pending}>
          {t('rejectSubmit')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * Opens a waiting document's masked copy in a new tab through a short-lived address, as
 * `useOpenDocument` does: the tab opens at the click, and closes again if no address can be had.
 */
function useOpenWaiting() {
  const sentWith = useSentWith();
  const [opening, setOpening] = useState(false);
  const [failure, setFailure] = useState<CommandFailure | undefined>();

  function open(entityId: number, intakeId: string) {
    const tab = window.open('about:blank', '_blank');
    if (tab !== null) tab.opener = null;
    setOpening(true);
    void settle(() => openWaitingDocument({ entityId, intakeId }, sentWith())).then((result) => {
      setOpening(false);
      if (result.ok) {
        setFailure(undefined);
        if (tab === null) window.location.assign(result.data.url);
        else tab.location.href = result.data.url;
        return;
      }
      tab?.close();
      lookIfChanged(result.error);
      setFailure((previous) => ({
        error: result.error,
        reference: result.reference,
        attempt: (previous?.attempt ?? 0) + 1,
      }));
    });
  }

  return { open, opening, failure };
}
