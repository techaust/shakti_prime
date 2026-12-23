'use client';

import type { ProjectMilestoneDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  StatusBadge,
  toast,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { completeMilestone } from '../../actions/projects';
import { formatDate } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useStepName } from './use-step-name';

/**
 * The project's Steps tab (PRD PRJ-01): the copied checklist in order, each done step with when and
 * by whom, and the next open one with Mark done for a person who writes the project (a manager of
 * the company, or the engineer on it while it is in progress). It asks first: no move opens a step
 * again.
 */
export function MilestonesPanel({
  entityId,
  projectId,
  milestones,
  names,
  canStep,
  stepExtras,
}: {
  entityId: number;
  projectId: string;
  milestones: readonly ProjectMilestoneDto[];
  /** The people the steps name, by id. */
  names: Readonly<Record<string, string>>;
  canStep: boolean;
  /** F3: what a step shows under its status, by the step's key (the handover's signature). */
  stepExtras?: Readonly<Record<string, ReactNode>>;
}) {
  const t = useTranslations('projects.milestones');
  const stepName = useStepName();
  const router = useRouter();
  const [asking, setAsking] = useState<ProjectMilestoneDto | undefined>();
  const next = milestones.find((m) => m.state === 'open');

  if (milestones.length === 0) return <p className="text-text-muted">{t('empty')}</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-text-muted text-sm">{t('intro')}</p>
      <ol className="border-border bg-surface flex flex-col rounded-lg border">
        {milestones.map((m) => {
          const isNext = m.id === next?.id;
          const by = m.doneBy === null ? undefined : names[m.doneBy];
          return (
            <li
              key={m.id}
              className="border-border flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0"
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">
                  <span className="text-text-muted tabular-nums">{`${String(m.position)}. `}</span>
                  {stepName(m)}
                </span>
                <span
                  className="text-text-muted text-sm"
                  data-dynamic={m.state === 'done' ? true : undefined}
                >
                  {m.state === 'done' && m.doneAt !== null
                    ? by === undefined
                      ? t('doneNoName', { date: formatDate(m.doneAt) })
                      : t('done', { date: formatDate(m.doneAt), name: by })
                    : m.state === 'skipped'
                      ? t('skipped')
                      : isNext
                        ? t('next')
                        : t('open')}
                </span>
                {stepExtras?.[m.key]}
              </div>
              {m.state === 'done' ? (
                <StatusBadge tone="success">{t('doneBadge')}</StatusBadge>
              ) : isNext && canStep ? (
                <Button
                  size="sm"
                  onClick={() => {
                    setAsking(m);
                  }}
                >
                  {t('markDone')}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ol>
      {asking === undefined ? null : (
        <DoneDialog
          entityId={entityId}
          projectId={projectId}
          milestone={asking}
          onClose={() => {
            setAsking(undefined);
          }}
          onDone={() => {
            setAsking(undefined);
            toast.success(t('markedDone'));
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

/** The step whose completion goes to the customer (`handleProjectInstalled`). */
const INSTALL_STEP = 'install';

/** The question before a step is marked done; a refusal is shown here, and goes with the question. */
function DoneDialog({
  entityId,
  projectId,
  milestone,
  onClose,
  onDone,
}: {
  entityId: number;
  projectId: string;
  milestone: ProjectMilestoneDto;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations('projects.milestones');
  const common = useTranslations('common');
  const stepName = useStepName();
  const { run, pending, failure } = useCommand(completeMilestone);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')}>
        <DialogHeader>
          <DialogTitle>{t('doneTitle', { step: stepName(milestone) })}</DialogTitle>
          <DialogDescription>
            {t('doneIntro')}
            {milestone.key === INSTALL_STEP ? ` ${t('doneTellsCustomer')}` : null}
          </DialogDescription>
        </DialogHeader>
        <FailureMessage failure={failure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('cancel')}
          </Button>
          <Button
            pending={pending}
            onClick={() => {
              run({ entityId, projectId, milestoneKey: milestone.key }, onDone);
            }}
          >
            {t('markDone')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
