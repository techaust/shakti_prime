'use client';

import { Button, DateInput, type ButtonProps } from '@shakti/ui';
import type { QuestionProps } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useState } from 'react';
import { completeMilestone, completeProject } from '../../actions/projects';
import {
  completeSubsidyInstallation,
  completeSubsidySurvey,
  creditSubsidy,
  deliverSubsidyMaterial,
  enhanceSubsidyLoad,
  openSubsidy,
  sanctionSubsidyLoad,
  signoffSubsidyQc,
  signSubsidyAgreement,
} from '../../actions/subsidy';
import type { ProjectMove } from '../../screens/project-page';
import type { StageMove } from '../../screens/subsidy';
import type { CommandFailure } from '../screens/use-command';
import { ActButton, ActQuestion } from './act-question';
import { useStepName } from './use-step-name';
import { CustomerToldLine, CustomerToldSentence } from './customer-told';
import { useVisitsToCome, VisitsToComeSentence } from './visits-to-come';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));

export interface ActedProject {
  entityId: number;
  id: string;
  /** The customer and village, as the page names it. */
  name: string;
}

type Look = Pick<ButtonProps, 'variant' | 'size'>;

/** The commands of the stages with no approval, by the move's key. */
const MOVES = {
  surveyDone: completeSubsidySurvey,
  startLoadIncrease: enhanceSubsidyLoad,
  loadSanctioned: sanctionSubsidyLoad,
  agreementSigned: signSubsidyAgreement,
  materialDelivered: deliverSubsidyMaterial,
  installationDone: completeSubsidyInstallation,
  signOffQc: signoffSubsidyQc,
} as const satisfies Record<Exclude<StageMove, 'subsidyReceived'>, unknown>;

/** The step whose completion goes to the customer (`handleProjectInstalled`). */
const INSTALL_STEP = 'install';

/**
 * The one move that closes where a project stands, behind one question, since no step is opened
 * again: the next step marked done, the project finished, a rooftop's subsidy steps started, or
 * its stage's own move.
 */
export function StepAct({
  project,
  move,
  ...look
}: { project: ActedProject; move: ProjectMove } & Look) {
  switch (move.kind) {
    case 'start':
      return <StartSteps project={project} {...look} />;
    case 'step':
      return <MarkDone project={project} step={move.step} {...look} />;
    case 'finish':
      return <FinishProject project={project} {...look} />;
    case 'stage':
      return move.move === 'subsidyReceived' ? (
        <SubsidyReceived project={project} {...look} />
      ) : (
        <StageDone project={project} move={move.move} {...look} />
      );
  }
}

const refOf = (project: ActedProject) => ({ entityId: project.entityId, projectId: project.id });

function StartSteps({ project, ...look }: { project: ActedProject } & Look) {
  const t = useTranslations('projects.moves.start');
  const button = useTranslations('projects.waiting.button');
  const said = useTranslations('subsidy.actions');
  return (
    <ActButton
      {...look}
      action={openSubsidy}
      input={() => refOf(project)}
      title={t('title')}
      detail={t('detail')}
      confirmLabel={button('start_flow')}
      done={said('started')}
    >
      {button('start_flow')}
    </ActButton>
  );
}

function MarkDone({
  project,
  step,
  ...look
}: { project: ActedProject; step: Extract<ProjectMove, { kind: 'step' }>['step'] } & Look) {
  const t = useTranslations('projects.milestones');
  const stepName = useStepName();
  return (
    <ActButton
      {...look}
      action={completeMilestone}
      input={() => ({ ...refOf(project), milestoneKey: step.key })}
      title={t('doneTitle', { step: stepName(step) })}
      detail={
        step.key === INSTALL_STEP ? `${t('doneIntro')} ${t('doneTellsCustomer')}` : t('doneIntro')
      }
      confirmLabel={t('markDone')}
      done={t('markedDone')}
    >
      {t('markDone')}
    </ActButton>
  );
}

function StageDone({
  project,
  move,
  ...look
}: { project: ActedProject; move: Exclude<StageMove, 'subsidyReceived'> } & Look) {
  const t = useTranslations('projects.moves');
  const button = useTranslations('subsidy.actions');
  return (
    <ActButton
      {...look}
      action={MOVES[move]}
      input={() => refOf(project)}
      title={t(`${move}.title`)}
      detail={t(`${move}.detail`)}
      confirmLabel={button(move)}
      done={button('moved')}
    >
      {button(move)}
    </ActButton>
  );
}

/**
 * An end of the project: its question says what becomes of the visits still to come and, with a
 * confirmed one among them, whether its customer is told.
 */
export function useEnd(project: ActedProject) {
  const [refused, setRefused] = useState<CommandFailure | undefined>();
  const visits = useVisitsToCome(refOf(project), refused);
  return {
    seen: visits.seen,
    waiting: visits.reading,
    onFailed: setRefused,
    line: visits.reading ? undefined : <VisitsToComeSentence seen={visits.seen} />,
    customer: visits.reading ? null : visits.seen === null ? (
      <CustomerToldSentence told="unknown" />
    ) : visits.seen.told > 0 ? (
      <CustomerToldLine {...refOf(project)} />
    ) : null,
  };
}

/** The question's words with what becomes of the visits, which a reader hears when it is read. */
export function EndDetail({ words, end }: { words: string; end: ReturnType<typeof useEnd> }) {
  const t = useTranslations('projects.endVisits');
  return (
    <span className="flex flex-col gap-2">
      <span>{words}</span>
      <span role="status">{end.line ?? t('reading')}</span>
      {end.customer === null ? null : <span>{end.customer}</span>}
    </span>
  );
}

/** Opens a question that reads the visits as it opens, and not before. */
function useAsked() {
  const [asked, setAsked] = useState(false);
  const [open, setOpen] = useState(false);
  return {
    asked,
    open,
    setOpen,
    ask: () => {
      setAsked(true);
      setOpen(true);
    },
  };
}

function FinishProject({ project, ...look }: { project: ActedProject } & Look) {
  const button = useTranslations('projects.waiting.button');
  const asked = useAsked();
  return (
    <>
      <Button {...look} onClick={asked.ask}>
        {button('finish')}
      </Button>
      {asked.asked ? (
        <FinishQuestion project={project} open={asked.open} onOpenChange={asked.setOpen} />
      ) : null}
    </>
  );
}

/** Complete the project: it closes, the warranties start and its handover kit is made. */
export function FinishQuestion({
  project,
  ...question
}: {
  project: ActedProject;
} & Pick<QuestionProps, 'open' | 'onOpenChange' | 'returnFocusTo'>) {
  const t = useTranslations('projects.moves.finish');
  const said = useTranslations('projects.actions');
  const end = useEnd(project);
  return (
    <ActQuestion
      {...question}
      action={completeProject}
      input={() => ({ ...refOf(project), seenVisits: end.seen })}
      title={t('title', { name: project.name })}
      detail={
        <span className="flex flex-col gap-3">
          <EndDetail words={t('detail')} end={end} />
          <PaperGaps paper={{ paper: 'handover_kit', ...refOf(project) }} />
        </span>
      }
      confirmLabel={t('confirm')}
      done={said('completed')}
      waiting={end.waiting}
      onFailed={end.onFailed}
    />
  );
}

function SubsidyReceived({ project, ...look }: { project: ActedProject } & Look) {
  const button = useTranslations('projects.waiting.button');
  const asked = useAsked();
  return (
    <>
      <Button {...look} onClick={asked.ask}>
        {button('record_subsidy')}
      </Button>
      {asked.asked ? (
        <SubsidyQuestion project={project} open={asked.open} onOpenChange={asked.setOpen} />
      ) : null}
    </>
  );
}

function SubsidyQuestion({
  project,
  open,
  onOpenChange,
}: {
  project: ActedProject;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('subsidy.dialogs');
  const said = useTranslations('subsidy.actions');
  const end = useEnd(project);
  const [day, setDay] = useState<string | undefined>();
  return (
    <ActQuestion
      open={open}
      onOpenChange={onOpenChange}
      action={creditSubsidy}
      input={() => ({ ...refOf(project), creditedOn: day, seenVisits: end.seen })}
      title={t('creditTitle')}
      detail={<EndDetail words={t('creditIntro')} end={end} />}
      field={{
        label: t('creditedOn'),
        control: <DateInput onValueChange={setDay} />,
        problem: day === undefined ? t('creditMissing') : undefined,
      }}
      confirmLabel={t('creditSubmit')}
      done={said('credited')}
      waiting={end.waiting}
      onFailed={end.onFailed}
    />
  );
}
