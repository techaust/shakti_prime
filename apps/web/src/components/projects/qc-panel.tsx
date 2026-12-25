'use client';

import type {
  ChecklistDto,
  ChecklistItem,
  PhotoCaptureDto,
  ProjectQcDto,
  ProjectQcStepDto,
  QcAnswerValue,
  QcInspectionDto,
} from '@shakti/contracts';
import {
  Button,
  Field,
  Input,
  Select,
  StatusBadge,
  Textarea,
  toast,
  Uploader,
  type StatusTone,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { createContext, useContext, useState, type SyntheticEvent } from 'react';
import { rejectQc, signoffQc, submitQc } from '../../actions/project-qc';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { formatDateTime } from '../../screens/format';
import { liveInspection, mayDecide, numberAnswer, withoutProblem } from '../../screens/project-qc';
import { useSayError } from '../../i18n/use-error-words';
import { PhotoPlace } from '../files/photo-place';
import { useSendFile } from '../files/send-file';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useStepName } from './use-step-name';

/** How each state of a quality check reads as a badge. */
const STATE_TONE: Record<QcInspectionDto['state'], StatusTone> = {
  submitted: 'warning',
  signed_off: 'success',
  rejected: 'neutral',
};

/** F3: where and when each photo the viewer reads was taken, by file id. */
const CapturesContext = createContext<Readonly<Record<string, PhotoCaptureDto>>>({});

export interface UploadLimit {
  contentTypes: readonly string[];
  maxBytes: number;
}

/**
 * The project's QC tab (docs/03-roadmap-appendix/phase4.md §7.3, the QC step of PRD PRJ-02): each
 * step with a checklist, its check waiting or signed off, and the earlier checks sent back. Whoever
 * writes the project fills an open step's checklist, photos included; a holder of
 * `projects.qc.signoff` who did not submit the check signs it off or sends it back with a reason.
 */
export function QcPanel({
  entityId,
  projectId,
  qc,
  viewerId,
  canSubmit,
  holdsSignoff,
  readsAllPhotos,
  uploadLimit,
  captures = {},
}: {
  entityId: number;
  projectId: string;
  qc: ProjectQcDto;
  viewerId: string;
  /** The viewer writes this project and it is in progress. */
  canSubmit: boolean;
  holdsSignoff: boolean;
  /** The viewer reads every photo of the company's checks (`projects.read` for the company). */
  readsAllPhotos: boolean;
  uploadLimit: UploadLimit;
  /** F3: where and when each photo the viewer reads was taken, by file id. */
  captures?: Readonly<Record<string, PhotoCaptureDto>>;
}) {
  const t = useTranslations('projects.qc');
  const names = Object.fromEntries(qc.people.map((p) => [p.id, p.name]));
  if (qc.steps.length === 0) return <p className="text-text-muted">{t('empty')}</p>;
  return (
    <CapturesContext.Provider value={captures}>
      <div className="flex flex-col gap-4">
        <p className="text-text-muted text-sm">{t('intro')}</p>
        {qc.steps.map((step) => (
          <QcStep
            key={step.milestoneId}
            entityId={entityId}
            projectId={projectId}
            step={step}
            names={names}
            viewerId={viewerId}
            canSubmit={canSubmit}
            holdsSignoff={holdsSignoff}
            readsAllPhotos={readsAllPhotos}
            uploadLimit={uploadLimit}
          />
        ))}
      </div>
    </CapturesContext.Provider>
  );
}

function QcStep({
  entityId,
  projectId,
  step,
  names,
  viewerId,
  canSubmit,
  holdsSignoff,
  readsAllPhotos,
  uploadLimit,
}: {
  entityId: number;
  projectId: string;
  step: ProjectQcStepDto;
  names: Readonly<Record<string, string>>;
  viewerId: string;
  canSubmit: boolean;
  holdsSignoff: boolean;
  /** The viewer reads every photo of the company's checks (`projects.read` for the company). */
  readsAllPhotos: boolean;
  uploadLimit: UploadLimit;
}) {
  const t = useTranslations('projects.qc');
  const stepName = useStepName();
  const [filling, setFilling] = useState(false);
  const live = liveInspection(step.inspections);
  const earlier = step.inspections.filter((i) => i !== live);
  const name = stepName(step);
  const headingId = `qc-step-${step.milestoneId}`;
  const mayFill =
    canSubmit && live === undefined && step.state === 'open' && step.checklist !== null;
  return (
    <section
      aria-labelledby={headingId}
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id={headingId} className="text-h3">
            {name}
          </h2>
          <p className="text-text-muted text-sm">
            {step.checklist === null
              ? t('takenOff')
              : t('version', { version: step.checklist.version })}
          </p>
        </div>
        {mayFill && !filling ? (
          <Button
            size="sm"
            onClick={() => {
              setFilling(true);
            }}
          >
            {t('fill')}
          </Button>
        ) : null}
      </div>
      {filling && step.checklist !== null ? (
        <QcForm
          entityId={entityId}
          projectId={projectId}
          stepKey={step.key}
          stepName={name}
          checklist={step.checklist}
          uploadLimit={uploadLimit}
          onDone={() => {
            setFilling(false);
          }}
        />
      ) : null}
      {live === undefined ? null : (
        <InspectionCard
          entityId={entityId}
          inspection={live}
          names={names}
          viewerId={viewerId}
          holdsSignoff={holdsSignoff}
          readsAllPhotos={readsAllPhotos}
        />
      )}
      {earlier.length === 0 ? null : (
        <details className="flex flex-col gap-2">
          <summary className="text-text-muted cursor-pointer text-sm">{t('earlier')}</summary>
          <div className="mt-2 flex flex-col gap-2">
            {earlier.map((i) => (
              <InspectionCard
                key={i.id}
                entityId={entityId}
                inspection={i}
                names={names}
                viewerId={viewerId}
                holdsSignoff={false}
                readsAllPhotos={readsAllPhotos}
              />
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

function InspectionCard({
  entityId,
  inspection,
  names,
  viewerId,
  holdsSignoff,
  readsAllPhotos,
}: {
  entityId: number;
  inspection: QcInspectionDto;
  names: Readonly<Record<string, string>>;
  viewerId: string;
  holdsSignoff: boolean;
  /** The viewer reads every photo of the company's checks (`projects.read` for the company). */
  readsAllPhotos: boolean;
}) {
  const t = useTranslations('projects.qc');
  const common = useTranslations('common');
  const router = useRouter();
  const signoff = useCommand(signoffQc);
  const reject = useCommand(rejectQc);
  const photo = useOpenFile();
  const [sendingBack, setSendingBack] = useState(false);
  const [reasonMissing, setReasonMissing] = useState(false);
  const who = (id: string | null) => (id === null ? t('someone') : (names[id] ?? t('someone')));
  const decides = mayDecide(inspection, viewerId, holdsSignoff);
  const byKey = new Map(inspection.answers.map((a) => [a.key, a.value]));

  function sendBack(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (reject.pending) return;
    const reason = formText(new FormData(e.currentTarget), 'reason');
    if (reason === '') {
      setReasonMissing(true);
      return;
    }
    setReasonMissing(false);
    reject.run({ entityId, inspectionId: inspection.id, reason }, () => {
      toast.success(t('sentBack'));
      setSendingBack(false);
      router.refresh();
    });
  }

  return (
    <article className="border-border flex flex-col gap-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge tone={STATE_TONE[inspection.state]}>
          {t(`states.${inspection.state}`)}
        </StatusBadge>
        <span className="text-text-muted text-sm" data-dynamic>
          {t('submittedBy', {
            date: formatDateTime(inspection.submittedAt),
            name: who(inspection.submittedBy),
          })}
        </span>
      </div>
      {inspection.decidedAt === null ? null : (
        <p className="text-text-muted text-sm" data-dynamic>
          {t(inspection.state === 'rejected' ? 'sentBackBy' : 'signedBy', {
            date: formatDateTime(inspection.decidedAt),
            name: who(inspection.decidedBy),
          })}
        </p>
      )}
      {inspection.rejectReason === null ? null : (
        <p className="text-sm">{t('sentBackReason', { reason: inspection.rejectReason })}</p>
      )}
      <dl aria-label={t('answers')} className="grid gap-2 sm:grid-cols-2">
        {inspection.items.map((item) => (
          <div key={item.key} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-text-muted text-sm">{item.label}</dt>
            <dd>
              <AnswerValue
                value={byKey.get(item.key)}
                onOpen={(fileId) => {
                  photo.open(fileId);
                }}
                opening={photo.opening}
                // A reader at `own` scope opens only the photos they took (review L5).
                canOpen={readsAllPhotos || inspection.submittedBy === viewerId}
              />
            </dd>
          </div>
        ))}
      </dl>
      <FailureMessage failure={photo.failure ?? signoff.failure ?? reject.failure} />
      {holdsSignoff && inspection.state === 'submitted' && !decides ? (
        <p className="text-text-muted text-sm">{t('ownCheck')}</p>
      ) : null}
      {decides && !sendingBack ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            pending={signoff.pending}
            onClick={() => {
              signoff.run({ entityId, inspectionId: inspection.id }, () => {
                toast.success(t('signedOff'));
                router.refresh();
              });
            }}
          >
            {t('signOff')}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setSendingBack(true);
            }}
          >
            {t('sendBack')}
          </Button>
        </div>
      ) : null}
      {decides && sendingBack ? (
        <form onSubmit={sendBack} className="flex flex-col gap-3" noValidate>
          <Field
            id={`qc-reason-${inspection.id}`}
            label={t('reason')}
            error={reasonMissing ? t('reasonMissing') : undefined}
          >
            <Textarea name="reason" maxLength={300} rows={2} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setSendingBack(false);
              }}
            >
              {common('cancel')}
            </Button>
            <Button size="sm" type="submit" pending={reject.pending}>
              {t('sendBackSubmit')}
            </Button>
          </div>
        </form>
      ) : null}
    </article>
  );
}

function AnswerValue({
  value,
  onOpen,
  opening,
  canOpen,
}: {
  value: QcAnswerValue | undefined;
  onOpen: (fileId: string) => void;
  opening: boolean;
  canOpen: boolean;
}) {
  const t = useTranslations('projects.qc');
  const captures = useContext(CapturesContext);
  if (value === undefined) return null;
  if (typeof value === 'boolean') return <span>{value ? t('yes') : t('no')}</span>;
  if (typeof value === 'number') return <span className="tabular-nums">{value}</span>;
  if (typeof value === 'string') return <span className="break-words">{value}</span>;
  if (!canOpen) return <span className="text-text-muted">{t('photoAdded')}</span>;
  return (
    <span className="flex flex-col gap-2">
      {value.map((fileId) => (
        <span key={fileId} className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={opening}
            onClick={() => {
              onOpen(fileId);
            }}
          >
            {t('openPhoto')}
          </Button>
          {/* F3: where and when the photo was taken. */}
          <PhotoPlace capture={captures[fileId] ?? null} />
        </span>
      ))}
    </span>
  );
}

type Problem = 'answerMissing' | 'numberWrong' | 'photoMissing';

/** The checklist as a form: one control per item, a photo uploaded for a photo item. */
function QcForm({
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
  uploadLimit: UploadLimit;
  onDone: () => void;
}) {
  const t = useTranslations('projects.qc');
  const files = useTranslations('files');
  const sendFile = useSendFile();
  const sayError = useSayError();
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(submitQc);
  const [photos, setPhotos] = useState<Record<string, string | undefined>>({});
  const [uploading, setUploading] = useState(0);
  const [problems, setProblems] = useState<Record<string, Problem>>({});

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
    if (Object.keys(found).length > 0) return;
    run({ entityId, projectId, milestoneKey: stepKey, checklistId: checklist.id, answers }, () => {
      toast.success(t('submitted'));
      onDone();
      router.refresh();
    });
  }

  /** A changed item's error goes, so no sentence stays beside a value it no longer describes. */
  const clear = (itemKey: string) => {
    setProblems((now) => withoutProblem(now, itemKey));
  };

  const boundText = (item: ChecklistItem) =>
    item.min !== null && item.max !== null
      ? t('range', { min: item.min, max: item.max })
      : item.min !== null
        ? t('atLeast', { min: item.min })
        : item.max !== null
          ? t('atMost', { max: item.max })
          : undefined;

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4"
      aria-label={t('fillTitle', { step: stepName })}
      noValidate
    >
      <p className="text-text-muted text-sm">{t('fillIntro')}</p>
      {checklist.items.map((item) => {
        const id = `qc-${stepKey}-${item.key}`;
        const problem = problems[item.key];
        const error = problem === undefined ? undefined : t(problem);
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
                <p role="alert" className="text-danger text-sm">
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
            helper={item.kind === 'number' ? boundText(item) : undefined}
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
      <FailureMessage failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onDone}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending || uploading > 0}>
          {t('submit')}
        </Button>
      </div>
    </form>
  );
}
