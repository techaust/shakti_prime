'use client';

import type {
  ApproveSubsidyGateInput,
  RejectSubsidyGateInput,
  SubsidyGateAsRead,
  SubsidyGateDto,
} from '@shakti/contracts';
import { Button, DateInput, Field, Input, Textarea, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { approveSubsidyGate, rejectSubsidyGate } from '../../actions/subsidy';
import { formatDateTime } from '../../screens/format';
import { loadFromTyped } from '../../screens/subsidy';
import { useFieldFailure } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { GatePack } from './gate-pack';
import { toFirstWrong } from './to-first-wrong';
import { useProjectForm } from './use-project-form';

const PaperGaps = dynamic(() => import('../files/paper-gaps').then((m) => m.PaperGaps));

type Answer = 'approved' | 'returned';
type Problem = 'day' | 'future' | 'load' | 'loadDiffers' | 'reason';

/** One of the two answers: a return has its reason. */
const saveAnswer = (input: ApproveSubsidyGateInput | RejectSubsidyGateInput, key?: unknown) =>
  'reason' in input ? rejectSubsidyGate(input, key) : approveSubsidyGate(input, key);

/**
 * Record the answer (docs/runs/phase7/vs-projects.md, point 13): approved, with its day and for
 * the feasibility the load it allows, or sent back, with what they said, in one save. Whoever sent
 * the papers records only that they came back. The command decides again. When the papers were sent
 * again meanwhile, either answer is refused once, and the page behind the notice shows the new ones.
 */
export function AnswerForm({
  project,
  gate,
  own,
  load,
  papers,
  sent,
  today,
  back,
}: {
  project: { entityId: number; id: string };
  gate: Pick<SubsidyGateDto, 'id' | 'gate' | 'submittedAt'>;
  /** The viewer sent these papers, so somebody else records an approval. */
  own: boolean;
  /** The load the papers were sent with; null when they went without one. */
  load: string | null;
  /** The papers of this step not filed yet, such as their letter, and where they are filed. */
  papers: { missing: string; href: Route };
  /** Who sent them and when, in words. */
  sent: string;
  today: string;
  back: PageBack;
}) {
  const t = useTranslations('projects.answer');
  const goBack = useTranslations('projects')('goBack');
  const sentWords = useTranslations('projects.send');
  const portal = gate.gate === 'portal_registration';
  const asksLoad = gate.gate === 'feasibility';
  // An approval fixes the load the papers were sent with: with none, they first come back.
  const loadless = asksLoad && load === null;
  const router = useRouter();
  // As the form was opened: the page may be read again under it.
  const [submittedAt] = useState(gate.submittedAt);
  const form = useProjectForm<{
    answer: Answer;
    day: string | undefined;
    load: string;
    reason: string;
  }>(
    {
      answer: own || loadless ? 'returned' : 'approved',
      day: today,
      load: '',
      reason: '',
    },
    back.href,
  );
  const { values, set } = form;
  // Papers sent again may have gone without a load, or be the viewer's own.
  const answer = own || loadless ? 'returned' : values.answer;
  const approved = answer === 'approved';
  const allowed = loadFromTyped(values.load);
  // One for both, so that who was told of the new papers with one answer may give the other.
  const { run, pending, failure: refused } = useCommand(saveAnswer);
  const [sentAs, setSentAs] = useState<Answer>();
  const { seen, changed, otherFailure } = useAsRead<SubsidyGateAsRead>({ submittedAt }, refused, {
    submittedAt: {
      label: t('papersSent'),
      show: (at) => at && formatDateTime(at),
      alike: t('sentAgain'),
    },
  });
  const failure = sentAs === answer ? otherFailure : undefined;
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'answeredOn',
    'sanctionedLoadKw',
    'reason',
  ]);
  const [problem, setProblem] = useState<Problem | undefined>();

  function found(): Problem | undefined {
    if (!approved) return values.reason.trim().length < 3 ? 'reason' : undefined;
    if (values.day === undefined) return 'day';
    if (values.day > today) return 'future';
    if (!asksLoad) return undefined;
    if (allowed === undefined) return 'load';
    return Number(allowed) !== Number(load) ? 'loadDiffers' : undefined;
  }

  function save() {
    if (pending) return;
    const wrong = found();
    setProblem(wrong);
    if (wrong !== undefined) {
      toFirstWrong();
      return;
    }
    const ref = { entityId: project.entityId, gateId: gate.id };
    setSentAs(answer);
    run(
      approved
        ? {
            ...ref,
            answeredOn: values.day,
            ...(asksLoad ? { sanctionedLoadKw: allowed } : {}),
            seen,
          }
        : { ...ref, reason: values.reason.trim(), seen },
      () => {
        toast.success(t(approved ? 'approvedDone' : 'returnedDone'));
        form.done();
      },
      {
        subject: answer,
        onFailed: ({ asRead }) => {
          // The load, the papers and who sent them stand on the page: they are read anew.
          if (asRead !== undefined) router.refresh();
        },
      },
    );
  }

  const sentWith = load === null ? '' : String(Number(load));
  const said = (key: Problem) => (problem === key ? t(`wrong.${key}`, { load: sentWith }) : null);
  return (
    <FormPage
      title={t('title')}
      description={sent}
      back={back}
      changes={form.changes}
      cancel={
        <Button variant="secondary" onClick={form.leave}>
          {goBack}
        </Button>
      }
      save={
        <Button pending={pending} onClick={save}>
          {t(approved ? 'saveApproved' : 'saveReturned')}
        </Button>
      }
    >
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {loadless ? (
          <NoticeBand tone="failed" title={t('loadless')} detail={t('loadlessDetail')} />
        ) : null}
        <RadioField<Answer>
          legend={t(portal ? 'questionPortal' : 'question')}
          name="answer"
          value={answer}
          onValueChange={(next) => {
            setProblem(undefined);
            set({ answer: next });
          }}
          options={[
            {
              value: 'approved',
              label: t('approved'),
              detail: own
                ? t('approvedOwn')
                : loadless
                  ? t('approvedLoadless')
                  : t(`next.${gate.gate}`),
              disabled: own || loadless,
            },
            { value: 'returned', label: t('returned'), detail: t('returnedDetail') },
          ]}
        />
        {approved ? (
          <>
            {papers.missing === '' ? null : (
              <NoticeBand
                tone="failed"
                title={t('paperMissing', { papers: papers.missing })}
                detail={t('paperMissingDetail')}
                action={
                  <Button asChild size="sm" variant="secondary">
                    <Link href={papers.href}>{t('seePapers')}</Link>
                  </Button>
                }
              />
            )}
            <Field
              id="answer-day"
              label={t('day')}
              helper={t('dayHelper')}
              error={said('day') ?? said('future') ?? fieldError('answeredOn')}
            >
              <DateInput
                // Drawn afresh when the answer changes: it opens on the day the form holds.
                {...(values.day === undefined ? {} : { defaultValue: values.day })}
                onValueChange={(day) => {
                  setProblem(undefined);
                  set({ day });
                }}
              />
            </Field>
            {asksLoad ? (
              <Field
                id="answer-load"
                label={t('load')}
                helper={t('loadSentWith', { load: sentWith })}
                error={said('load') ?? said('loadDiffers') ?? fieldError('sanctionedLoadKw')}
              >
                <Input
                  inputMode="decimal"
                  autoComplete="off"
                  value={values.load}
                  onChange={(event) => {
                    setProblem(undefined);
                    set({ load: event.target.value });
                  }}
                />
              </Field>
            ) : null}
            {/* The net meter's approval hands the project over, which makes the kit and sends it. */}
            {gate.gate === 'net_metering' ? (
              <PaperGaps
                paper={{
                  paper: 'handover_kit',
                  entityId: project.entityId,
                  projectId: project.id,
                }}
              />
            ) : null}
          </>
        ) : (
          <Field
            id="answer-reason"
            label={t('reason')}
            helper={t('reasonHelper')}
            error={said('reason') ?? fieldError('reason')}
          >
            <Textarea
              rows={4}
              maxLength={300}
              value={values.reason}
              onChange={(event) => {
                setProblem(undefined);
                set({ reason: event.target.value });
              }}
            />
          </Field>
        )}
        {changed === undefined ? null : <ChangedFacts {...changed} />}
        <ActFailure failure={formFailure} underForm />
      </form>
      <Section title={sentWords('packs')}>
        <GatePack
          project={project}
          gateId={gate.id}
          canPrepare={false}
          version={gate.submittedAt ?? ''}
        />
      </Section>
      {form.question}
    </FormPage>
  );
}
