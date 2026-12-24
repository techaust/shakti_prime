'use client';

import type { DocumentRequestDto, ProjectDocumentAsksDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { askForDocuments, loadProjectDocumentAsks } from '../../actions/document-collection';
import { formatDateTime } from '../../screens/format';
import { documentQueueHref } from '../../screens/projects';
import { useDocumentNames } from './document-names';
import { FailureMessage } from '../screens/failure';
import { useCommand, useQuery } from '../screens/use-command';

/**
 * A project's Documents tab (J7, docs/03-roadmap-appendix/phase4.md §7.5 point 1): for each step
 * that asks for papers, what is still missing and the step's latest ask, with Ask on WhatsApp for a
 * person who writes the project; and how many of the customer's documents wait for a person.
 */
export function ProjectDocuments({
  initial,
  canAsk,
}: {
  initial: ProjectDocumentAsksDto;
  canAsk: boolean;
}) {
  const t = useTranslations('documents.ask');
  const { stepName, requirementName } = useDocumentNames();
  const [view, setView] = useState(initial);
  const read = useQuery<ProjectDocumentAsksDto>();
  const ask = useCommand(askForDocuments);
  const [asking, setAsking] = useState<string | undefined>();
  const list = (keys: readonly string[]) =>
    new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
      keys.map((k) => requirementName(k)),
    );

  function lastAsk(a: DocumentRequestDto): string {
    const when = t('asked', { at: formatDateTime(a.requestedAt) });
    if (a.closeReason === 'fulfilled') return `${when} ${t('fulfilled')}`;
    if (a.closeReason === 'replaced') return `${when} ${t('replaced')}`;
    return `${when} ${t(`outcome.${a.sendOutcome ?? 'sending'}`)}`;
  }

  return (
    <section aria-labelledby="project-documents" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="project-documents" className="text-h3">
          {t('heading')}
        </h2>
        <p className="text-text-muted">{t('intro')}</p>
      </div>
      {view.waiting === 0 ? null : (
        <p role="status" className="flex flex-wrap items-center gap-2">
          {t('waiting', { count: view.waiting })}
          <Link
            href={documentQueueHref(view.entityId)}
            className="text-accent-text hover:underline"
          >
            {t('openQueue')}
          </Link>
        </p>
      )}
      <FailureMessage failure={ask.failure ?? read.failure} />
      <ul className="flex flex-col gap-3">
        {view.steps.map((step) => (
          <li
            key={step.stepKey}
            className="border-border bg-surface flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <h3 className="font-medium">{stepName(step.stepKey)}</h3>
              <p>
                {step.missing.length === 0
                  ? t('allFiled')
                  : t('missing', { documents: list(step.missing) })}
              </p>
              <p className="text-text-muted text-sm">
                {step.lastAsk === null ? t('notAsked') : lastAsk(step.lastAsk)}
              </p>
            </div>
            {canAsk && step.missing.length > 0 ? (
              <Button
                size="sm"
                variant="secondary"
                aria-label={t('askLabel', { step: stepName(step.stepKey) })}
                pending={ask.pending && asking === step.stepKey}
                onClick={() => {
                  setAsking(step.stepKey);
                  ask.run(
                    { entityId: view.entityId, projectId: view.projectId, stepKey: step.stepKey },
                    () => {
                      toast.success(t('askedToast'));
                      read.load(
                        () =>
                          loadProjectDocumentAsks({
                            entityId: view.entityId,
                            projectId: view.projectId,
                          }),
                        setView,
                      );
                    },
                  );
                }}
              >
                {t('askButton')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
