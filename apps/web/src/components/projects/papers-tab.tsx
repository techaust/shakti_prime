'use client';

import type {
  CustomerDocumentsDto,
  FiledPaperDto,
  ProjectFlow,
  ProjectMilestoneDto,
  ProjectPapersDto,
} from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NotYoursIcon, PapersIcon, WaitsIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { TodoItem, TodoList } from '@shakti/ui/todo-list';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { loadCustomerDocuments, unfileDocument } from '../../actions/documents';
import { PAPER_GIVERS } from '../../screens/document-values';
import { formatDate } from '../../screens/format';
import { documentQueueHref } from '../../screens/projects';
import type { UploadLimitView } from '../companies/branding-dialog';
import { useOpenDocument } from '../documents/use-open-document';
import { asked } from '../screens/asked';
import { useQuery } from '../screens/use-command';
import { PageMore } from '../shell/page-more';
import { ActFailure } from './act-failure';
import { ActQuestion } from './act-question';
import { AskPapers } from './ask-papers';
import { useStepPlace } from './use-step-place';

// The filing dialog of the customer's page, which loads when a paper is filed.
const DocumentDialog = asked(() =>
  import('../documents/documents-dialogs').then((m) => m.DocumentDialog),
);

type Requirement = ProjectPapersDto['neededNow'][number]['requirementKey'];

/**
 * Papers (docs/runs/phase7/vs-projects.md, point 16): what is needed now, with who gives it and
 * the ask on WhatsApp or the filing; what is filed; and what later steps need. A paper the reader
 * may not open is named as filed, and nothing more of it.
 */
export function PapersTab({
  papers,
  customer,
  flow,
  steps,
  canAsk,
  writes,
  limit,
}: {
  papers: ProjectPapersDto;
  customer: string | null;
  flow: ProjectFlow;
  /** The steps of a project that has them; a rooftop's are its ten stages. */
  steps: readonly Pick<ProjectMilestoneDto, 'key' | 'title' | 'position'>[];
  canAsk: boolean;
  /** The reader writes the project, whose papers that came in stand in a queue of their own. */
  writes: boolean;
  /** What a paper's file may be. */
  limit: UploadLimitView;
}) {
  const t = useTranslations('projects.papers');
  const docs = useTranslations('documents.requirement');
  const outcomes = useTranslations('documents.ask.outcome');
  const who = useTranslations('projects.waiting.who');
  const place = useStepPlace(flow, steps);
  const canFile = papers.mayFile;
  /** An identity or bank paper is filed by whoever also reads them. */
  const files = (key: Requirement) => canFile && !papers.fileElsewhere.includes(key);
  const router = useRouter();
  const [filing, setFiling] = useState<
    { view: CustomerDocumentsDto; requirementKey: Requirement | null } | undefined
  >();
  const [reading, setReading] = useState<Requirement | 'any' | undefined>();
  const read = useQuery<CustomerDocumentsDto>();

  function file(requirementKey: Requirement | null) {
    setReading(requirementKey ?? 'any');
    read.load(
      () => loadCustomerDocuments({ entityId: papers.entityId, accountId: papers.accountId }),
      (view) => {
        setFiling({ view, requirementKey });
      },
    );
  }

  /** Ask for every paper a step still needs from the customer, in one message. */
  const ask = (stepKey: string, list: ProjectPapersDto['neededNow']) => {
    const names = (customers: boolean) =>
      list
        .filter((need) => (PAPER_GIVERS[need.requirementKey] === 'customer') === customers)
        .map((need) => docs(need.requirementKey))
        .join(', ');
    // A paper the customer does not give is never asked of them.
    if (!canAsk || names(true) === '' || papers.asks[stepKey]?.askedToday === true) return null;
    return (
      <AskPapers
        size="sm"
        variant="secondary"
        label={t('askFor', { step: place(stepKey) ?? '' })}
        asked={{
          entityId: papers.entityId,
          projectId: papers.projectId,
          stepKey,
          customer,
          papers: names(true),
          notAsked: names(false),
        }}
      />
    );
  };
  /** When a step's papers were last asked for, and what came of it. */
  const lastAsk = (stepKey: string) => {
    const last = papers.asks[stepKey];
    return last === undefined ? null : (
      <p className="text-text-muted" data-dynamic>
        {[
          t('asked', { date: formatDate(last.askedAt) }),
          outcomes(last.outcome ?? 'sending'),
          last.askedToday ? t('askTomorrow') : undefined,
        ]
          .filter((words) => words !== undefined)
          .join(' ')}
      </p>
    );
  };
  const fileButton = (key: Requirement | null, label: string, name?: string) => (
    <Button
      size="sm"
      variant="secondary"
      aria-label={name}
      pending={read.pending && reading === (key ?? 'any')}
      onClick={() => {
        file(key);
      }}
    >
      {label}
    </Button>
  );
  /** Who gives a paper, and who files it when the reader does not. */
  const giver = (key: Requirement) => {
    // The one paper an engineer adds: the site photos, while the survey is not sent in.
    if (key === 'site_photos' && papers.surveyOpen) return t('giver.engineer');
    const from = t(`giver.${PAPER_GIVERS[key]}`);
    return files(key) ? from : `${from} ${t('managerFiles')}`;
  };
  const needed = (list: ProjectPapersDto['neededNow'], where: boolean, action: boolean) =>
    list.map(({ requirementKey: key, stepKey }) => (
      <TodoItem
        key={key}
        icon={<WaitsIcon />}
        title={docs(key)}
        detail={
          where ? t('laterFrom', { step: place(stepKey) ?? '', who: giver(key) }) : giver(key)
        }
        action={
          action && files(key)
            ? fileButton(key, t('file'), t('fileNamed', { paper: docs(key) }))
            : undefined
        }
      />
    ));
  const laterSteps = [...new Set(papers.neededLater.map((need) => need.stepKey))];
  const filedCount = papers.filed.length + papers.filedUnseen.length;

  return (
    <div className="flex min-w-0 flex-col gap-8">
      {papers.toFile === 0 ? null : (
        <NoticeBand
          tone="plain"
          title={t('toFile', { count: papers.toFile })}
          detail={writes && canFile ? undefined : who('manager')}
          action={
            writes && canFile ? (
              <Button asChild size="sm" variant="secondary">
                <Link href={documentQueueHref(papers.entityId)}>{t('check')}</Link>
              </Button>
            ) : undefined
          }
        />
      )}
      <ActFailure failure={read.failure} />
      <Section title={t('now')} note={papers.neededNow.length}>
        {papers.neededNow.length === 0 ? (
          <p className="text-text-muted">{t(papers.stepKey === null ? 'nowEnded' : 'nowNone')}</p>
        ) : (
          <div className="flex min-w-0 flex-col items-start gap-3">
            <div className="w-full min-w-0">
              <TodoList label={t('now')}>{needed(papers.neededNow, false, true)}</TodoList>
            </div>
            {papers.stepKey === null ? null : lastAsk(papers.stepKey)}
            {papers.stepKey === null ? null : ask(papers.stepKey, papers.neededNow)}
          </div>
        )}
      </Section>
      <Section title={t('filed')} note={filedCount}>
        {filedCount === 0 ? (
          <p className="text-text-muted">{t('filedNone')}</p>
        ) : (
          <TodoList label={t('filed')}>
            {papers.filed.map((paper) => (
              <Filed
                key={paper.documentId}
                entityId={papers.entityId}
                paper={paper}
                canFile={canFile}
              />
            ))}
            {papers.filedUnseen.map((key) => (
              <TodoItem key={key} icon={<NotYoursIcon />} title={docs(key)} detail={t('unseen')} />
            ))}
          </TodoList>
        )}
        {canFile ? <div className="mt-3">{fileButton(null, t('fileAnother'))}</div> : null}
      </Section>
      {laterSteps.length === 0 ? null : (
        <Section title={t('later')} note={papers.neededLater.length}>
          <div className="flex min-w-0 flex-col items-start gap-4">
            {laterSteps.map((stepKey) => {
              const list = papers.neededLater.filter((need) => need.stepKey === stepKey);
              return (
                <div key={stepKey} className="flex w-full min-w-0 flex-col items-start gap-2">
                  <div className="w-full min-w-0">
                    <TodoList label={place(stepKey) ?? t('later')}>
                      {needed(list, true, false)}
                    </TodoList>
                  </div>
                  {lastAsk(stepKey)}
                  {ask(stepKey, list)}
                </div>
              );
            })}
          </div>
        </Section>
      )}
      {filing === undefined ? null : (
        <DocumentDialog
          dialog={{ kind: 'upload', requirementKey: filing.requirementKey }}
          view={filing.view}
          flow={flow}
          limit={limit}
          onDone={() => {
            setFiling(undefined);
            router.refresh();
          }}
          onCancel={() => {
            setFiling(undefined);
          }}
        />
      )}
    </div>
  );
}

/** A filed paper: when, by whom, what of its number may be read, Open, and Take off in More. */
function Filed({
  entityId,
  paper,
  canFile,
}: {
  entityId: number;
  paper: FiledPaperDto;
  canFile: boolean;
}): ReactNode {
  const t = useTranslations('projects.papers');
  const kinds = useTranslations('documents.kind');
  const docs = useTranslations('documents.requirement');
  const opener = useOpenDocument();
  const [asking, setAsking] = useState(false);
  const name = paper.requirementKey === null ? kinds(paper.kind) : docs(paper.requirementKey);
  const date = formatDate(paper.filedAt);
  const lines = [
    paper.filedBy === null ? t('filedOn', { date }) : t('filedBy', { date, name: paper.filedBy }),
    ...paper.lastFour.map((id) => t('lastFour', { digits: id.lastFour })),
    paper.ofProject ? undefined : t('ofCustomer'),
  ].filter((words) => words !== undefined);
  return (
    <TodoItem
      icon={<PapersIcon />}
      title={name}
      detail={
        <span data-dynamic>
          {lines.join(' ')}
          <ActFailure failure={opener.failure} />
        </span>
      }
      action={
        <span className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            aria-label={t('openNamed', { paper: name })}
            pending={opener.opening}
            onClick={() => {
              opener.open(entityId, paper.documentId);
            }}
          >
            {t('open')}
          </Button>
          {canFile ? (
            <>
              <PageMore
                label={t('moreFor', { paper: name })}
                items={[
                  {
                    id: 'off',
                    label: t('takeOff'),
                    serious: true,
                    onSelect: () => {
                      setAsking(true);
                    },
                  },
                ]}
              />
              <ActQuestion
                open={asking}
                onOpenChange={setAsking}
                action={unfileDocument}
                input={(reason) => ({ entityId, documentId: paper.documentId, reason })}
                title={t('off.title', { paper: name })}
                detail={t('off.detail')}
                reason={{
                  label: t('off.reason'),
                  helper: t('off.reasonHelper'),
                  missingText: t('off.reasonMissing'),
                  required: true,
                  maxLength: 300,
                }}
                serious
                confirmLabel={t('off.confirm')}
                done={t('off.done')}
              />
            </>
          ) : null}
        </span>
      }
    />
  );
}
