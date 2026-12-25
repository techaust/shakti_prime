'use client';

import type {
  CustomerDocumentsDto,
  DocumentDto,
  DocumentFlow,
  DocumentRequirementDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { AddIcon, PapersIcon } from '@shakti/ui/icons';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { loadCustomerDocuments } from '../../actions/documents';
import { DOCUMENT_FLOWS } from '../../screens/document-values';
import { formatDate } from '../../screens/format';
import { papersFor, type PaperAsked } from '../../screens/papers';
import type { UploadLimitView } from '../companies/branding-dialog';
import { FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';
import { usePart } from '../screens/use-part';
import { PageMore } from '../shell/page-more';
import { useOpenDocument } from './use-open-document';
import type { DocumentDialogKind } from './documents-dialogs';

// The upload and unfile dialogs load on first use, so the page ships only what it shows.
const loadDialog = () => import('./documents-dialogs').then((m) => m.DocumentDialog);

/**
 * A customer's papers in one company (docs/03-roadmap-appendix/phase4.md §6.3, and
 * docs/runs/phase7/vs-customers.md, point 13): what a project of the chosen kind still needs stands
 * first, then the papers the caller may read, each opened as its masked copy. An identity or bank
 * paper shows only to a holder of documents.sensitive.read, with the last four digits of its number.
 */
export function CustomerDocuments({
  initial,
  flow: first = 'standard',
  limit,
}: {
  initial: CustomerDocumentsDto;
  /** The kind of project whose papers show first: that of the customer's own that goes on. */
  flow?: DocumentFlow;
  /** The upload limits of a customer document. */
  limit: UploadLimitView;
}) {
  const t = useTranslations('documents');
  const router = useRouter();
  const { entityId, accountId } = initial;
  const [view, setView] = useState(initial);
  const [flow, setFlow] = useState<DocumentFlow>(first);
  const [dialog, setDialog] = useState<DocumentDialogKind | undefined>();
  const { Part: DocumentDialog, open: openPart } = usePart(loadDialog);
  const papers = useRef<HTMLDivElement>(null);
  const read = useQuery<CustomerDocumentsDto>();
  const opener = useOpenDocument();
  const { missing, optional } = papersFor(view, flow);
  const filed = view.documents.filter((document) => document.unfiledAt === null);
  const unfiled = view.documents.filter((document) => document.unfiledAt !== null);

  function open(kind: DocumentDialogKind) {
    openPart(papers.current === null ? [] : [papers.current], () => {
      setDialog(kind);
    });
  }
  function add(requirementKey: DocumentRequirementDto['requirementKey'] | null) {
    open({ kind: 'upload', requirementKey });
  }
  const columns: PlainTableColumn<DocumentDto>[] = [
    {
      id: 'paper',
      header: t('section.columns.paper'),
      primary: true,
      cell: (d) => (
        <span className="flex flex-col items-start gap-0.5">
          <span className="font-semibold">{t(`kind.${d.kind}`)}</span>
          {d.lastFour.map((n) => (
            <span
              key={`${n.kind}-${n.lastFour}`}
              className="text-text-muted text-body-dense font-normal"
            >
              {t(`section.lastFour.${n.kind}`, { digits: n.lastFour })}
            </span>
          ))}
          {d.sensitive ? <StatusBadge tone="info">{t('section.sensitive')}</StatusBadge> : null}
        </span>
      ),
    },
    {
      id: 'for',
      header: t('section.columns.for'),
      cell: (d) => (d.requirementKey === null ? '' : t(`requirement.${d.requirementKey}`)),
    },
    {
      id: 'date',
      header: t('section.columns.date'),
      align: 'end',
      numeric: true,
      phonePlace: 'line',
      cell: (d) => <time dateTime={d.filedAt}>{formatDate(d.filedAt)}</time>,
    },
  ];

  return (
    <div ref={papers} className="flex min-w-0 flex-col gap-8">
      <FailureMessage failure={read.failure ?? opener.failure} />
      {/* The kind of project is a filter: it changes only what is still needed. */}
      <Section title={t('section.stillNeeded')}>
        <RadioField
          legend={t('section.flowLabel')}
          name="papers-flow"
          look="chips"
          value={flow}
          onValueChange={setFlow}
          options={DOCUMENT_FLOWS.map((one) => ({ value: one, label: t(`flow.${one}`) }))}
        />
        {missing.length === 0 ? (
          <p className="text-text-muted">
            {t(optional.length === 0 ? 'section.noRequirements' : 'section.nothingMissing')}
          </p>
        ) : (
          <PapersNeeded
            rows={missing}
            label={t('section.stillNeeded')}
            canFile={view.canFile}
            onAdd={add}
          />
        )}
        {optional.length === 0 ? null : (
          <Fold title={t('section.mayAdd')} count={optional.length}>
            <PapersNeeded
              rows={optional}
              label={t('section.mayAdd')}
              canFile={view.canFile}
              onAdd={add}
            />
          </Fold>
        )}
      </Section>
      <Section title={t('section.documents')}>
        {filed.length === 0 ? (
          <EmptyState message={t('section.none')} />
        ) : (
          <PlainTable
            caption={t('section.documents')}
            columns={columns}
            rows={filed}
            rowKey={(d) => d.id}
            actions={{
              label: t('section.columns.actions'),
              cell: (d) => {
                const kind = t(`kind.${d.kind}`);
                return (
                  <span className="flex items-center justify-end gap-2 max-md:justify-start">
                    <Button
                      variant="secondary"
                      pending={opener.opening}
                      aria-label={t('section.viewLabel', { kind })}
                      onClick={() => {
                        opener.open(entityId, d.id);
                      }}
                    >
                      {t('section.view')}
                    </Button>
                    {view.canFile ? (
                      <PageMore
                        label={t('section.moreLabel', { kind })}
                        items={[
                          {
                            id: 'unfile',
                            label: t('section.unfile'),
                            serious: true,
                            onSelect: () => {
                              open({ kind: 'unfile', document: d });
                            },
                          },
                        ]}
                      />
                    ) : null}
                  </span>
                );
              },
            }}
          />
        )}
        {view.canFile ? (
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() => {
              add(null);
            }}
          >
            <AddIcon aria-hidden />
            {t('section.uploadDocument')}
          </Button>
        ) : null}
        {unfiled.length === 0 ? null : (
          <Fold title={t('section.takenOff')} count={unfiled.length}>
            <ul className="flex flex-col gap-2">
              {unfiled.map((d) => (
                <li key={d.id}>
                  <span className="font-medium">{t(`kind.${d.kind}`)}</span>
                  {d.unfiledReason === null ? null : (
                    <span className="text-text-muted block break-words">
                      {t('section.unfiledBecause', { reason: d.unfiledReason })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </Fold>
        )}
      </Section>
      {dialog === undefined || DocumentDialog === undefined ? null : (
        <DocumentDialog
          dialog={dialog}
          view={view}
          flow={flow}
          limit={limit}
          onDone={() => {
            setDialog(undefined);
            read.load(() => loadCustomerDocuments({ entityId, accountId }), setView);
            // What a project of theirs waits for stands above, drawn by the page.
            router.refresh();
          }}
          onCancel={() => {
            setDialog(undefined);
          }}
        />
      )}
    </div>
  );
}

/** Papers a project asks for, each with its button for whoever may file one. */
function PapersNeeded({
  rows,
  label,
  canFile,
  onAdd,
}: {
  rows: readonly PaperAsked[];
  label: string;
  canFile: boolean;
  onAdd: (requirementKey: DocumentRequirementDto['requirementKey']) => void;
}) {
  const t = useTranslations('documents');
  return (
    <TodoList label={label}>
      {rows.map((row) => {
        const requirement = t(`requirement.${row.requirementKey}`);
        return (
          <TodoItem
            key={row.id}
            icon={<PapersIcon />}
            title={requirement}
            detail={t('section.neededFor', { step: t(`step.${row.stepKey}`) })}
            {...(canFile
              ? {
                  action: (
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={t('section.uploadFor', { requirement })}
                      onClick={() => {
                        onAdd(row.requirementKey);
                      }}
                    >
                      {t('section.upload')}
                    </Button>
                  ),
                }
              : {})}
          />
        );
      })}
    </TodoList>
  );
}
