'use client';

import type { DocumentKind, PaperToCheckDto } from '@shakti/contracts';
import { Button, Field, Select, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { DoneIcon } from '@shakti/ui/icons';
import { NoticeBand } from '@shakti/ui/notice-band';
import { RadioField } from '@shakti/ui/radio-field';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useState } from 'react';
import {
  fileWaitingDocument,
  openWaitingDocument,
  rejectWaitingDocument,
} from '../../actions/document-collection';
import {
  approvalsHref,
  countsFor,
  kindsFor,
  paperChoices,
  paperHref,
  type ApprovalsFilters,
  type PaperChoice,
} from '../../screens/approvals';
import { projectHref } from '../../screens/projects';
import { PictureViewer } from '../files/picture-viewer';
import { ActFailure } from '../projects/act-failure';
import { ActButton } from '../projects/act-question';
import { useStepName } from '../projects/use-step-name';
import { usePageForm } from '../schedule/use-page-form';
import { toFirstWrong } from '../projects/to-first-wrong';
import { useFieldFailure } from '../screens/failure';
import { useCommand, useSentWith } from '../screens/use-command';
import { FormPage } from '../shell/form-page';

/** The choice of a kind that is not offered by itself. */
const ANOTHER = 'another';
const REASON_MAX = 300;

/**
 * One paper a customer sent, beside what it is (docs/runs/phase7/vs-visits.md, point 13): it opens
 * on our own guess, says what it will count for, and is filed or rejected; the next paper then
 * opens by itself, and after the last the list does.
 */
export function PaperForm({
  paper,
  name,
  description,
  sure,
  filters,
}: {
  paper: PaperToCheckDto;
  /** The customer and village. */
  name: string;
  description: string;
  /** Our guess is as sure as filing it by ourselves asks. */
  sure: boolean;
  /** The queue's filters, which the way back and the next paper keep. */
  filters: ApprovalsFilters;
}) {
  const t = useTranslations('approvals.paper');
  const documents = useTranslations('documents');
  const stepName = useStepName();
  const { entityId, intakeId } = paper;
  const choices = paperChoices(paper);
  const first = choices[0];
  const form = usePageForm<{
    pick: DocumentKind | typeof ANOTHER | undefined;
    /** The kind chosen from the full list. */
    other: string;
    /** What it counts for, chosen where more than one paper takes its kind. */
    counts: string;
  }>({ pick: first?.why === 'suggested' ? first.kind : undefined, other: '', counts: '' });
  const { values, set } = form;
  const [missing, setMissing] = useState(false);
  const file = useCommand(fileWaitingDocument);
  const { fieldError, formFailure } = useFieldFailure(file.failure, ['kind', 'requirementKey']);
  const sentWith = useSentWith();
  const sign = useCallback(
    (id: string) => openWaitingDocument({ entityId, intakeId: id }, sentWith()),
    [entityId, sentWith],
  );

  const others = kindsFor(paper).filter((kind) => !choices.some((one) => one.kind === kind));
  const kind = values.pick === ANOTHER ? others.find((one) => one === values.other) : values.pick;
  const counts = kind === undefined ? [] : countsFor(paper, kind);
  const requirementKey = counts.find((key) => key === values.counts) ?? counts[0] ?? null;
  const next =
    paper.next === null ? approvalsHref('todo', filters) : paperHref(paper.next, filters);
  const back = { href: approvalsHref('todo', filters), label: t('backToList') };

  const why = (choice: PaperChoice) =>
    choice.why === 'suggested'
      ? t(sure ? 'sure' : 'unsure')
      : t(choice.why === 'asked' ? 'needed' : 'neededOnly');
  const wrong = missing && kind === undefined ? t('missing') : fieldError('kind');

  function save() {
    if (file.pending) return;
    setMissing(kind === undefined);
    if (kind === undefined) {
      toFirstWrong();
      return;
    }
    file.run({ entityId, intakeId, kind, requirementKey }, () => {
      toast.success(t('filed'));
      form.done(next);
    });
  }

  return (
    <FormPage
      title={name}
      description={description}
      back={back}
      width="full"
      changes={form.changes}
      cancel={
        paper.mayFile ? (
          <ActButton
            variant="secondary"
            action={rejectWaitingDocument}
            input={(reason) => ({ entityId, intakeId, reason })}
            title={t('ask.title')}
            detail={t('ask.detail')}
            serious
            reason={{
              label: t('ask.reason'),
              helper: t('ask.reasonHelper'),
              missingText: t('ask.reasonMissing'),
              required: true,
              maxLength: REASON_MAX,
            }}
            confirmLabel={t('ask.confirm')}
            done={t('rejected')}
            onDone={() => {
              form.done(next);
            }}
          >
            {t('reject')}
          </ActButton>
        ) : undefined
      }
      failure={<ActFailure failure={formFailure} />}
      save={
        paper.mayFile ? (
          <Button pending={file.pending} onClick={save}>
            <DoneIcon aria-hidden />
            {t('file')}
          </Button>
        ) : undefined
      }
    >
      {paper.mayFile ? (
        <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-3">
            <PictureViewer
              files={[{ id: intakeId, alt: t('picture', { name }) }]}
              shown={0}
              onShow={() => undefined}
              sign={sign}
            />
            <p className="text-text-muted text-body-dense">{t('hidden')}</p>
          </div>
          <form
            noValidate
            className="flex min-w-0 flex-col gap-8"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <div className="flex min-w-0 flex-col gap-4">
              {/* Too narrow for two cards side by side: one kind under the other. */}
              <div className="w-full max-w-104">
                <RadioField
                  legend={t('question')}
                  look="cards"
                  name="paper-kind"
                  value={values.pick}
                  onValueChange={(pick) => {
                    setMissing(false);
                    set({ pick, counts: '' });
                  }}
                  options={[
                    ...choices.map((choice) => ({
                      value: choice.kind,
                      label: documents(`kind.${choice.kind}`),
                      detail: why(choice),
                    })),
                    ...(others.length === 0
                      ? []
                      : [
                          {
                            value: ANOTHER,
                            label: t('another'),
                            detail: t('anotherDetail'),
                          } as const,
                        ]),
                  ]}
                  error={values.pick === ANOTHER ? undefined : wrong}
                />
              </div>
              {values.pick === ANOTHER ? (
                <Field id="paper-other" label={t('anotherKind')} error={wrong}>
                  <Select
                    value={values.other}
                    onChange={(event) => {
                      setMissing(false);
                      set({ other: event.currentTarget.value, counts: '' });
                    }}
                  >
                    <option value="">{t('choose')}</option>
                    {others.map((one) => (
                      <option key={one} value={one}>
                        {documents(`kind.${one}`)}
                      </option>
                    ))}
                  </Select>
                </Field>
              ) : null}
            </div>
            <Section title={t('where')}>
              <div className="flex min-w-0 flex-col gap-4">
                <Facts
                  items={[
                    {
                      id: 'project',
                      label: t('project'),
                      value: (
                        <Link
                          href={projectHref(entityId, paper.projectId, { tab: 'papers' })}
                          className="text-accent-text hover:underline"
                        >
                          {paper.projectNo}
                        </Link>
                      ),
                    },
                    {
                      id: 'step',
                      label: t('neededFor'),
                      value: stepName({ key: paper.stepKey, title: null }),
                    },
                    ...(kind === undefined || counts.length > 1
                      ? []
                      : [
                          {
                            id: 'counts',
                            label: t('counts'),
                            value:
                              requirementKey === null
                                ? t('countsNothing')
                                : documents(`requirement.${requirementKey}`),
                          },
                        ]),
                  ]}
                />
                {counts.length > 1 ? (
                  <Field
                    id="paper-counts"
                    label={t('countsWhich')}
                    error={fieldError('requirementKey')}
                  >
                    <Select
                      value={requirementKey ?? ''}
                      onChange={(event) => {
                        set({ counts: event.currentTarget.value });
                      }}
                    >
                      {counts.map((key) => (
                        <option key={key} value={key}>
                          {documents(`requirement.${key}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </div>
            </Section>
            <button type="submit" hidden />
          </form>
        </div>
      ) : (
        <NoticeBand
          tone="plain"
          title={t('protectedTitle')}
          detail={t(paper.sensitive ? 'protected' : 'othersCustomer')}
        />
      )}
      {form.question}
    </FormPage>
  );
}
