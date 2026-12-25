'use client';

import type {
  DocumentRequirementKey,
  PhotoCaptureDto,
  ProjectQcDto,
  ProjectQcStepDto,
  QcInspectionDto,
  SignedOffQcDto,
} from '@shakti/contracts';
import { Button, EmptyState, StatusBadge, type StatusTone } from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { PapersIcon } from '@shakti/ui/icons';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState, type ReactNode } from 'react';
import { rejectQc, signoffQc } from '../../actions/project-qc';
import { formatDateTime } from '../../screens/format';
import { liveInspection, mayDecide } from '../../screens/project-qc';
import type { UploadLimitView } from '../companies/branding-dialog';
import { ActButton } from './act-question';
import { Photos } from './photos';
import { useLimits } from './use-limits';
import { useStepName } from './use-step-name';

// The form loads when a check is filled in.
const CheckForm = dynamic(() => import('./check-form').then((m) => m.CheckForm));

/** How each state of a quality check reads as a badge. */
const STATE_TONE: Record<QcInspectionDto['state'], StatusTone> = {
  submitted: 'warning',
  signed_off: 'success',
  rejected: 'neutral',
};

export interface CheckRights {
  /** The viewer's id: nobody signs off their own check. */
  me: string;
  /** Writes the project, which is in progress. */
  fills: boolean;
  signs: boolean;
  /** Reads every photo of the company's checks; anyone else, only the ones they took. */
  readsAllPhotos: boolean;
}

/** What the open step still needs, so that signing off its check can close it or says why not. */
export interface OpenStep {
  key: string;
  missingPapers: readonly DocumentRequirementKey[];
  /** The viewer may mark the project's steps done. */
  closes: boolean;
}

interface Shared {
  entityId: number;
  projectId: string;
  rights: CheckRights;
  openStep: OpenStep | undefined;
  uploadLimit: UploadLimitView;
  /** Where and when each photo the viewer reads was taken, by file id. */
  captures: Readonly<Record<string, PhotoCaptureDto>>;
}

/**
 * Checks (docs/runs/phase7/vs-projects.md, point 17; phase4.md §7.3): each step's quality check,
 * every photo beside the answer it belongs to and every number beside its limits. Whoever writes
 * the project fills one in; somebody else who signs off checks signs it, which closes the step
 * when nothing else is needed, or sends it back with the reason.
 */
export function ChecksTab({ qc, ...shared }: Shared & { qc: ProjectQcDto }) {
  const t = useTranslations('projects.qc');
  const names = Object.fromEntries(qc.people.map((person) => [person.id, person.name]));
  if (qc.steps.length === 0) {
    return <EmptyState icon={<PapersIcon />} title={t('emptyTitle')} message={t('empty')} />;
  }
  return (
    <div className="flex min-w-0 flex-col gap-8">
      {qc.steps.map((step) => (
        <StepCheck key={step.milestoneId} step={step} names={names} {...shared} />
      ))}
    </div>
  );
}

function StepCheck({
  step,
  names,
  ...shared
}: Shared & { step: ProjectQcStepDto; names: Readonly<Record<string, string>> }) {
  const t = useTranslations('projects.qc');
  const name = useStepName()(step);
  const [filling, setFilling] = useState(false);
  const live = liveInspection(step.inspections);
  const earlier = step.inspections.filter((inspection) => inspection !== live);
  const [sentBack] = earlier;
  const mayFill = shared.rights.fills && live === undefined && step.state === 'open';
  const { checklist } = step;
  return (
    <Section title={t('checkOf', { step: name })}>
      <div className="flex min-w-0 flex-col items-stretch gap-5">
        {checklist === null ? <p className="text-text-muted">{t('takenOff')}</p> : null}
        {filling && checklist !== null ? (
          <CheckForm
            entityId={shared.entityId}
            projectId={shared.projectId}
            stepKey={step.key}
            stepName={name}
            checklist={checklist}
            uploadLimit={shared.uploadLimit}
            onDone={() => {
              setFilling(false);
            }}
          />
        ) : live === undefined && checklist !== null ? (
          <div className="flex min-w-0 flex-col items-start gap-3">
            <p className="text-text-muted">
              {step.state !== 'open'
                ? t('neverFilled')
                : sentBack?.rejectReason
                  ? t('sentBackReason', { reason: sentBack.rejectReason })
                  : t('notFilled', { count: checklist.items.length })}
            </p>
            {mayFill ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setFilling(true);
                }}
              >
                {t(sentBack === undefined ? 'fill' : 'fillAgain')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {live === undefined ? null : (
          <Inspection
            inspection={live}
            names={names}
            {...shared}
            decision={
              mayDecide(live, shared.rights.me, shared.rights.signs) ? (
                <Decision
                  entityId={shared.entityId}
                  inspectionId={live.id}
                  by={names[live.submittedBy] ?? t('someone')}
                  step={name}
                  openStep={shared.openStep?.key === step.key ? shared.openStep : undefined}
                />
              ) : live.state === 'submitted' && live.submittedBy === shared.rights.me ? (
                <p className="text-text-muted">{t('ownCheck')}</p>
              ) : undefined
            }
          />
        )}
        {earlier.length === 0 ? null : (
          <Fold title={t('earlier')} count={earlier.length}>
            <div className="flex min-w-0 flex-col gap-6 pt-3">
              {earlier.map((inspection) => (
                <Inspection key={inspection.id} inspection={inspection} names={names} {...shared} />
              ))}
            </div>
          </Fold>
        )}
      </div>
    </Section>
  );
}

/** Sign off or send back, each after one question: a sign-off is not taken back. */
function Decision({
  entityId,
  inspectionId,
  by,
  step,
  openStep,
}: {
  entityId: number;
  inspectionId: string;
  /** Who filled it in. */
  by: string;
  step: string;
  openStep: OpenStep | undefined;
}) {
  const t = useTranslations('projects.qc');
  const docs = useTranslations('documents.requirement');
  const papers = (keys: readonly DocumentRequirementKey[]) =>
    new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(keys.map((key) => docs(key)));
  const closes = openStep?.closes === true && openStep.missingPapers.length === 0;
  const stillNeeds =
    openStep !== undefined && openStep.missingPapers.length > 0
      ? t('ask.stillPapers', { step, papers: papers(openStep.missingPapers) })
      : t('ask.stillOpen', { step });
  const said = (signed: SignedOffQcDto) => {
    if (!closes) return t('signedOff');
    if (signed.stepClosed) return t('signedAndClosed', { step });
    return signed.stepNeeds === 'papers'
      ? t('needs.papers', { papers: papers(signed.missingPapers) })
      : t(`needs.${signed.stepNeeds ?? 'project'}`);
  };
  return (
    <div className="flex flex-wrap gap-2">
      <ActButton<SignedOffQcDto, Parameters<typeof signoffQc>[0]>
        action={signoffQc}
        input={() => ({ entityId, inspectionId, ...(closes ? { closeStep: true } : {}) })}
        title={t('ask.signTitle', { step })}
        detail={
          <span className="flex flex-col gap-2">
            <span>{t('ask.signDetail')}</span>
            <span>{closes ? t('ask.closes', { step }) : stillNeeds}</span>
          </span>
        }
        confirmLabel={t(closes ? 'signAndClose' : 'signOff')}
        done={said}
      >
        {t(closes ? 'signAndClose' : 'signOff')}
      </ActButton>
      <ActButton
        variant="secondary"
        action={rejectQc}
        input={(reason) => ({ entityId, inspectionId, reason })}
        title={t('ask.backTitle', { name: by })}
        detail={t('ask.backDetail')}
        reason={{
          label: t('reason'),
          helper: t('ask.backHelper'),
          missingText: t('reasonMissing'),
          required: true,
          maxLength: 300,
        }}
        confirmLabel={t('sendBack')}
        done={t('sentBack')}
      >
        {t('sendBack')}
      </ActButton>
    </div>
  );
}

/** One check as it was filled in, with what became of it. */
function Inspection({
  inspection,
  names,
  rights,
  captures,
  decision,
}: Shared & {
  inspection: QcInspectionDto;
  names: Readonly<Record<string, string>>;
  decision?: ReactNode;
}) {
  const t = useTranslations('projects.qc');
  const limits = useLimits();
  const who = (id: string | null) => (id === null ? t('someone') : (names[id] ?? t('someone')));
  const answers = new Map(inspection.answers.map((answer) => [answer.key, answer.value]));
  const mayOpen = rights.readsAllPhotos || inspection.submittedBy === rights.me;
  return (
    <article className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StatusBadge tone={STATE_TONE[inspection.state]}>
            {t(`states.${inspection.state}`)}
          </StatusBadge>
          <span className="text-text-muted" data-dynamic>
            {t('submittedBy', {
              date: formatDateTime(inspection.submittedAt),
              name: who(inspection.submittedBy),
            })}
          </span>
        </div>
        {inspection.decidedAt === null ? null : (
          <p className="text-text-muted" data-dynamic>
            {t(inspection.state === 'rejected' ? 'sentBackBy' : 'signedBy', {
              date: formatDateTime(inspection.decidedAt),
              name: who(inspection.decidedBy),
            })}
          </p>
        )}
        {inspection.rejectReason === null ? null : (
          <p className="break-words">{t('sentBackReason', { reason: inspection.rejectReason })}</p>
        )}
      </div>
      <ol aria-label={t('answers')} className="border-border flex min-w-0 flex-col border-y">
        {inspection.items.map((item) => {
          const value = answers.get(item.key);
          const photos = Array.isArray(value) ? value : undefined;
          const limit = item.kind === 'number' ? limits(item) : undefined;
          return (
            <li
              key={item.key}
              className="border-border grid min-w-0 gap-x-6 gap-y-3 border-b py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_17rem]"
            >
              <div className="flex min-w-0 flex-col gap-0.5 break-words">
                <p className="text-text-muted">{item.label}</p>
                {photos === undefined ? (
                  <p className="font-medium tabular-nums">
                    {value === undefined
                      ? t('notAnswered')
                      : typeof value === 'boolean'
                        ? t(value ? 'yes' : 'no')
                        : String(value)}
                  </p>
                ) : mayOpen ? null : (
                  <p className="text-text-muted">{t('photoAdded')}</p>
                )}
                {limit === undefined ? null : <p className="text-text-muted">{limit}</p>}
              </div>
              {photos === undefined || !mayOpen ? null : (
                <Photos
                  photos={photos.map((fileId) => ({
                    fileId,
                    alt: item.label,
                    capture: captures[fileId] ?? null,
                  }))}
                />
              )}
            </li>
          );
        })}
      </ol>
      {decision}
    </article>
  );
}
