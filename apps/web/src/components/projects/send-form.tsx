'use client';

import type { SubsidyGateDto } from '@shakti/contracts';
import { Button, DateInput, Field, toast } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { resubmitSubsidyGate, submitSubsidyGate } from '../../actions/subsidy';
import { useFieldFailure } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { FormPage } from '../shell/form-page';
import type { PageBack } from '../shell/page-header-parts';
import { ActFailure } from './act-failure';
import { GatePack } from './gate-pack';
import { NumberedPart } from './numbered-part';
import { Ticks, type Tick } from './ticks';
import { toFirstWrong } from './to-first-wrong';
import { useProjectForm } from './use-project-form';

const FORM = 'gate-send';

export interface GatePapers {
  /** Each paper the approval asks for, by name, and whether it is filed. */
  list: readonly { key: string; name: string; filed: boolean }[];
  href: Route;
}

/** The papers of an approval, each filed or missing, with the way to them. */
export function GatePaperTicks({ papers }: { papers: GatePapers }) {
  const t = useTranslations('projects.send');
  if (papers.list.length === 0) return <p className="text-text-muted">{t('noPapers')}</p>;
  const ticks = papers.list.map(({ key, name, filed }): Tick => ({
    id: key,
    state: filed ? 'done' : 'needs',
    title: name,
    detail: filed ? undefined : t('notFiled'),
  }));
  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <Ticks label={t('papers')} ticks={ticks} />
      <Button asChild size="sm" variant="secondary">
        <Link href={papers.href}>{t('openPapers')}</Link>
      </Button>
    </div>
  );
}

/**
 * Send for approval (docs/runs/phase7/vs-projects.md, point 14), in the order the work is done:
 * the papers are complete, the pack made from them, and the day it was handed in. Sent again
 * after an answer, it asks for the day again.
 */
export function SendForm({
  project,
  gate,
  papers,
  enterLoad,
  connection,
  subtitle,
  today,
  back,
}: {
  project: { entityId: number; id: string };
  gate: Pick<SubsidyGateDto, 'id' | 'gate' | 'state' | 'rejectionReason'>;
  papers: GatePapers;
  /**
   * Where the sanctioned load is entered, when the feasibility's papers would go without it: the
   * answer fixes the load they were sent with.
   */
  enterLoad: Route | undefined;
  /** The connection's details as last saved: what the pack lacks is asked again when they change. */
  connection: string;
  subtitle: string;
  today: string;
  back: PageBack;
}) {
  const t = useTranslations('projects.send');
  const goBack = useTranslations('projects')('goBack');
  const again = gate.state === 'rejected';
  const portal = gate.gate === 'portal_registration';
  const send = useCommand(again ? resubmitSubsidyGate : submitSubsidyGate);
  const { fieldError, formFailure } = useFieldFailure(send.failure, ['handedInOn']);
  const form = useProjectForm<{ day: string | undefined }>({ day: today }, back.href);
  const [problem, setProblem] = useState<'day' | 'future' | undefined>();
  const missing = papers.list.filter((paper) => !paper.filed).length;
  const notReady = missing > 0 || enterLoad !== undefined;

  function save() {
    if (send.pending || notReady) return;
    const { day } = form.values;
    const wrong = day === undefined ? 'day' : day > today ? 'future' : undefined;
    setProblem(wrong);
    if (wrong !== undefined) {
      toFirstWrong();
      return;
    }
    send.run({ entityId: project.entityId, gateId: gate.id, handedInOn: day }, () => {
      toast.success(t('done'));
      form.done();
    });
  }

  return (
    <FormPage
      title={t(portal ? 'titlePortal' : 'title')}
      description={subtitle}
      back={back}
      changes={form.changes}
      cancel={
        <Button variant="secondary" onClick={form.leave}>
          {goBack}
        </Button>
      }
      save={
        <Button
          type="submit"
          form={FORM}
          pending={send.pending}
          aria-disabled={notReady || undefined}
        >
          {t(again ? 'saveAgain' : 'save')}
        </Button>
      }
    >
      <form
        id={FORM}
        noValidate
        className="flex flex-col gap-8"
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {again && gate.rejectionReason !== null ? (
          <p className="break-words">{t('cameBack', { reason: gate.rejectionReason })}</p>
        ) : null}
        <NumberedPart
          number={1}
          title={t('part.papers')}
          note={t('filedOf', {
            filed: papers.list.length - missing,
            total: papers.list.length,
          })}
        >
          <GatePaperTicks papers={papers} />
          {enterLoad === undefined ? null : (
            <NoticeBand
              tone="failed"
              title={t('loadMissing')}
              detail={t('loadMissingDetail')}
              action={
                <Button asChild size="sm" variant="secondary">
                  <Link href={enterLoad}>{t('enterLoad')}</Link>
                </Button>
              }
            />
          )}
        </NumberedPart>
        <NumberedPart number={2} title={t('part.pack')}>
          <GatePack project={project} gateId={gate.id} canPrepare version={connection} />
        </NumberedPart>
        <NumberedPart number={3} title={t(portal ? 'part.dayPortal' : 'part.day')}>
          <Field
            id="handed-in-on"
            label={t(portal ? 'dayPortal' : 'day')}
            helper={t('dayHelper')}
            error={problem === undefined ? fieldError('handedInOn') : t(`wrong.${problem}`)}
          >
            <DateInput
              {...(form.values.day === undefined ? {} : { defaultValue: form.values.day })}
              onValueChange={(day) => {
                setProblem(undefined);
                form.set({ day });
              }}
            />
          </Field>
          {missing > 0 ? <p role="status">{t('papersFirst', { count: missing })}</p> : null}
        </NumberedPart>
        <ActFailure failure={formFailure} underForm />
      </form>
      {form.question}
    </FormPage>
  );
}
