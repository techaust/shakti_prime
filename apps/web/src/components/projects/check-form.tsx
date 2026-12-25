'use client';

import type { ChecklistDto, ChecklistItem, QcAnswerValue } from '@shakti/contracts';
import {
  Button,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  Uploader,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { useSayError } from '../../i18n/use-error-words';
import { submitQc } from '../../actions/project-qc';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { numberAnswer, withoutProblem } from '../../screens/project-qc';
import type { UploadLimitView } from '../companies/branding-dialog';
import { useSendFile } from '../files/send-file';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { useSentCommas } from '../screens/use-sent-commas';
import { ActFailure } from './act-failure';
import { toFirstWrong } from './to-first-wrong';
import { useLimits } from './use-limits';

type Problem = 'answerMissing' | 'numberWrong' | 'photoMissing';

/**
 * The checklist as a form: one control per item, a photo uploaded for a photo item. It asks before
 * answers not sent are lost.
 */
export function CheckForm({
  entityId,
  projectId,
  stepKey,
  stepName,
  checklist,
  uploadLimit,
  onDone,
}: {
  entityId: number;
  projectId: string;
  stepKey: string;
  stepName: string;
  checklist: ChecklistDto;
  uploadLimit: UploadLimitView;
  onDone: () => void;
}) {
  const t = useTranslations('projects.qc');
  const limits = useLimits();
  const files = useTranslations('files');
  const sendFile = useSendFile();
  const sayError = useSayError();
  const project = useTranslations('projects');
  const router = useRouter();
  const { run, pending, failure } = useCommand(submitQc);
  const [photos, setPhotos] = useState<Record<string, string | undefined>>({});
  const [uploading, setUploading] = useState(0);
  const [problems, setProblems] = useState<Record<string, Problem>>({});
  const commas = useSentCommas();
  const [typed, setTyped] = useState(false);
  const guard = useLeaveGuard(typed && !pending);

  const types = new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(
    uploadLimit.contentTypes.flatMap((type) => {
      const key = fileTypeKey(type);
      return key === undefined ? [] : [files(`shortTypes.${key}`)];
    }),
  );
  const size = sizeParts(uploadLimit.maxBytes);
  const sizeText = files(`size.${size.unit}`, { value: size.value });

  function uploadFor(itemKey: string) {
    return async (file: File, controls: UploadControls): Promise<UploadResult> => {
      setTyped(true);
      setPhotos((now) => ({ ...now, [itemKey]: undefined }));
      setProblems((now) => withoutProblem(now, itemKey));
      setUploading((n) => n + 1);
      let recorded: string | undefined;
      let result: UploadResult | undefined;
      try {
        result = await sendFile(
          file,
          { entityId, purpose: 'qc_photo' },
          controls,
          {
            checking: files('uploader.checking'),
            checkingLong: t('photoChecking'),
            ready: t('photoReady'),
            failed: files('uploader.failed'),
            error: sayError,
          },
          (id) => {
            recorded = id;
          },
        );
        return result;
      } finally {
        // Only a checked photo can be named in the check.
        const ready = !controls.signal.aborted && result?.status === 'done';
        setPhotos((now) => ({ ...now, [itemKey]: ready ? recorded : undefined }));
        setUploading((n) => n - 1);
      }
    };
  }

  function answerOf(
    item: ChecklistItem,
    data: FormData,
  ): { value: QcAnswerValue } | { problem: Problem } {
    const typed = formText(data, `item-${item.key}`);
    switch (item.kind) {
      case 'yes_no':
        return typed === 'yes'
          ? { value: true }
          : typed === 'no'
            ? { value: false }
            : { problem: 'answerMissing' };
      case 'number': {
        if (typed === '') return { problem: 'answerMissing' };
        const value = numberAnswer(typed, item);
        return value === undefined ? { problem: 'numberWrong' } : { value };
      }
      case 'text':
        return typed === '' ? { problem: 'answerMissing' } : { value: typed };
      case 'photo_required': {
        const id = photos[item.key];
        return id === undefined ? { problem: 'photoMissing' } : { value: [id] };
      }
    }
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || uploading > 0) return;
    const data = new FormData(e.currentTarget);
    const found: Record<string, Problem> = {};
    const answers: { key: string; value: QcAnswerValue }[] = [];
    for (const item of checklist.items) {
      const answer = answerOf(item, data);
      if ('problem' in answer) found[item.key] = answer.problem;
      else answers.push({ key: item.key, value: answer.value });
    }
    setProblems(found);
    commas.keep(
      e.currentTarget,
      checklist.items.map((item) => `item-${item.key}`),
    );
    if (Object.keys(found).length > 0) {
      toFirstWrong();
      return;
    }
    run({ entityId, projectId, milestoneKey: stepKey, checklistId: checklist.id, answers }, () => {
      setTyped(false);
      toast.success(t('submitted'));
      onDone();
      router.refresh();
    });
  }

  /** A changed item's error goes, so no sentence stays beside a value it no longer describes. */
  const clear = (itemKey: string) => {
    setTyped(true);
    setProblems((now) => withoutProblem(now, itemKey));
  };

  return (
    <form
      onSubmit={submit}
      className="max-w-form flex flex-col gap-5"
      aria-label={t('fillTitle', { step: stepName })}
      noValidate
    >
      <p className="text-text-muted">{t('fillIntro')}</p>
      {checklist.items.map((item) => {
        const id = `qc-${stepKey}-${item.key}`;
        const problem = problems[item.key];
        const comma = problem === 'numberWrong' ? commas.said(`item-${item.key}`) : undefined;
        const error = problem === undefined ? undefined : (comma ?? t(problem));
        if (item.kind === 'photo_required') {
          return (
            <div key={item.key} className="flex flex-col gap-1">
              <Uploader
                id={id}
                label={item.label}
                hint={`${t('photoHint')} ${files('uploader.limits', { types, size: sizeText })}`}
                accept={uploadLimit.contentTypes}
                maxBytes={uploadLimit.maxBytes}
                text={{
                  choose: files('uploader.choose'),
                  drop: files('uploader.drop'),
                  cancel: files('uploader.cancel'),
                  retry: files('uploader.retry'),
                  started: files('uploader.started'),
                  halfway: files('uploader.halfway'),
                  cancelled: files('uploader.cancelled'),
                  failed: files('uploader.failed'),
                  wrongType: files('uploader.wrongType', { types }),
                  tooLarge: files('uploader.tooLarge', { size: sizeText }),
                  empty: files('uploader.empty'),
                }}
                upload={uploadFor(item.key)}
              />
              {error === undefined ? null : (
                <p role="alert" className="text-danger">
                  {error}
                </p>
              )}
            </div>
          );
        }
        return (
          <Field
            key={item.key}
            id={id}
            label={item.label}
            helper={item.kind === 'number' ? limits(item) : undefined}
            error={error}
          >
            {item.kind === 'yes_no' ? (
              <Select
                name={`item-${item.key}`}
                defaultValue=""
                onChange={() => {
                  clear(item.key);
                }}
              >
                <option value="" disabled>
                  {t('choose')}
                </option>
                <option value="yes">{t('yes')}</option>
                <option value="no">{t('no')}</option>
              </Select>
            ) : item.kind === 'number' ? (
              <Input
                name={`item-${item.key}`}
                inputMode="decimal"
                autoComplete="off"
                onChange={() => {
                  clear(item.key);
                }}
              />
            ) : (
              <Textarea
                name={`item-${item.key}`}
                maxLength={500}
                rows={2}
                onChange={() => {
                  clear(item.key);
                }}
              />
            )}
          </Field>
        );
      })}
      <ActFailure failure={failure} underForm />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            guard.ask(onDone);
          }}
        >
          {project('goBack')}
        </Button>
        <Button type="submit" pending={pending || uploading > 0}>
          {t('submit')}
        </Button>
      </div>
      {guard.question}
    </form>
  );
}
