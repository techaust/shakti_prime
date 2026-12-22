import { useState } from 'react';
import { View } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import { useDraft } from '../capture/drafts';
import { usePosition } from '../capture/position';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { t } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { Choice } from '../screens/check-in-screen';
import { useSyncEngine } from '../sync/sync-context';
import { keepFieldPhoto, submitChecklist, type ChecklistAnswer } from './job-actions';
import { checklistOf, stepsOf, useJobRecords, waitingFor } from './job-records';
import { Card, Heading, JobLine, PositionLine } from './parts';
import { stepName } from './today-screen';

/** The most photos one photo item takes (`QC_PHOTOS_PER_ITEM_MAX`). */
const PHOTOS_PER_ITEM = 5;

/** A checklist being filled: the choices and photos, and the numbers and words as typed. */
interface ChecklistDraft {
  answers: Record<string, ChecklistAnswer>;
  typed: Record<string, string>;
}
const NOTHING_ANSWERED: ChecklistDraft = { answers: {}, typed: {} };

interface ChecklistProps {
  projectId: string;
  stepKey: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * A step's checklist (J6's, docs/03-roadmap-appendix/phase4.md §7.3 and §8.4): each item answered
 * as its kind asks (yes or no, a number within its bounds, a few words, one to five photos taken
 * here with their place and time), then sent for sign-off with J6's `projects.qc.submit`. The
 * inspections of the step show their state and a turn-down's reason; sign-off stays on the
 * website. Works offline: the photos wait on the phone and go with the checklist. Each job's step
 * has a form of its own (the router keeps this screen for every job), and what is answered and not
 * sent yet is kept for it.
 */
export function ChecklistScreen(props: ChecklistProps) {
  return <StepChecklist key={`${props.projectId}:${props.stepKey}`} {...props} />;
}

function StepChecklist({ projectId, stepKey, onBack, capture = deviceCapture }: ChecklistProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const project = records.projects.find((p) => p.id === projectId);
  const step = stepsOf(records, projectId).find((s) => s.key === stepKey);
  const checklist = checklistOf(records, projectId, stepKey);
  const draft = useDraft(engine, `checklist:${stepKey}`, projectId, NOTHING_ANSWERED);
  const { answers, typed } = draft.value;
  const [camera, setCamera] = useState<string | undefined>(undefined);
  const place = usePosition(engine, capture);
  const [problem, setProblem] = useState(false);
  const [sent, setSent] = useState(false);

  const title = t('checklist.title', { step: stepName(step) });
  if (project === undefined || step === undefined || checklist === undefined) {
    return (
      <Screen title={title}>
        <JobLine project={project} />
        <Body>{t('checklist.none')}</Body>
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  if (!draft.ready) {
    return (
      <Screen title={title}>
        <JobLine project={project} />
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  const inspections = records.inspections
    .filter((i) => i.projectId === projectId && i.milestoneId === step.id)
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const waiting =
    waitingFor(records, 'projects.qc.submit', (w) => w.recordId === step.id).length > 0;
  const live = inspections.some((i) => i.state !== 'rejected');
  const canFill = project.state === 'active' && step.state === 'open' && !live && !waiting;

  if (camera !== undefined) {
    const key = camera;
    return (
      <Screen title={title}>
        <JobLine project={project} />
        <PositionLine position={place.position} />
        <capture.Camera
          facing="back"
          onTaken={async (photo) => {
            const at = capture.now().toISOString();
            const local = await keepFieldPhoto(engine, {
              purpose: 'qc_photo',
              entityId: project.entityId,
              photo,
              position: place.here,
              at,
            });
            draft.change((now) => {
              const taken = now.answers[key];
              const photos = [...(Array.isArray(taken) ? taken : []), local];
              return { ...now, answers: { ...now.answers, [key]: photos } };
            });
            setCamera(undefined);
          }}
          onCancel={() => {
            setCamera(undefined);
          }}
        />
      </Screen>
    );
  }

  const removePhoto = (key: string, id: string) => {
    draft.change((now) => {
      const { [key]: taken, ...others } = now.answers;
      const photos = Array.isArray(taken) ? taken.filter((photo) => photo !== id) : [];
      return { ...now, answers: photos.length === 0 ? others : { ...others, [key]: photos } };
    });
    void engine.removePhoto(id);
  };

  const send = () => {
    const out: { key: string; value: ChecklistAnswer }[] = [];
    for (const item of checklist.items) {
      if (item.kind === 'number') {
        const value = Number((typed[item.key] ?? '').trim());
        const ok =
          (typed[item.key] ?? '').trim() !== '' &&
          Number.isFinite(value) &&
          (item.min === null || value >= item.min) &&
          (item.max === null || value <= item.max);
        if (!ok) {
          setProblem(true);
          return;
        }
        out.push({ key: item.key, value });
        continue;
      }
      if (item.kind === 'text') {
        const value = (typed[item.key] ?? '').trim();
        if (value === '') {
          setProblem(true);
          return;
        }
        out.push({ key: item.key, value });
        continue;
      }
      const value = answers[item.key];
      if (value === undefined || (Array.isArray(value) && value.length === 0)) {
        setProblem(true);
        return;
      }
      out.push({ key: item.key, value });
    }
    setProblem(false);
    void submitChecklist(engine, {
      entityId: project.entityId,
      projectId,
      milestoneId: step.id,
      milestoneKey: step.key,
      checklistId: checklist.checklistId,
      answers: out,
    }).then(() => {
      draft.clear();
      setSent(true);
      setVersion((v) => v + 1);
    });
  };

  return (
    <Screen title={title}>
      <JobLine project={project} />
      <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      {sent || waiting ? <Notice tone="info">{t('checklist.sent')}</Notice> : null}
      {inspections.map((i) => (
        <Card key={i.id}>
          <Body>{t(`checklist.states.${i.state}`)}</Body>
          {i.rejectReason === null ? null : (
            <Body muted>{t('checklist.sentBack', { reason: i.rejectReason })}</Body>
          )}
        </Card>
      ))}
      {canFill ? (
        <>
          <Body muted>{t('checklist.intro')}</Body>
          {checklist.items.map((item) => {
            if (item.kind === 'yes_no') {
              return (
                <View key={item.key} className="gap-2" accessibilityRole="radiogroup">
                  <Body>{item.label}</Body>
                  {[true, false].map((value) => (
                    <Choice
                      key={String(value)}
                      label={t(value ? 'checklist.yes' : 'checklist.no')}
                      selected={answers[item.key] === value}
                      onPress={() => {
                        draft.change((now) => ({
                          ...now,
                          answers: { ...now.answers, [item.key]: value },
                        }));
                      }}
                    />
                  ))}
                </View>
              );
            }
            if (item.kind === 'photo_required') {
              const taken = answers[item.key];
              const count = Array.isArray(taken) ? taken.length : 0;
              return (
                <Card key={item.key}>
                  <Body>{item.label}</Body>
                  <Body muted>{t('checklist.photos', { count })}</Body>
                  {/* F5: where each photo stands. */}
                  {Array.isArray(taken)
                    ? taken.map((id) => (
                        <View key={id} className="gap-2">
                          <PhotoState photoId={id} />
                          <Button
                            variant="secondary"
                            label={t('photos.remove')}
                            onPress={() => {
                              removePhoto(item.key, id);
                            }}
                          />
                        </View>
                      ))
                    : null}
                  {count < PHOTOS_PER_ITEM ? (
                    <Button
                      variant="secondary"
                      label={t('checklist.takePhoto')}
                      onPress={() => {
                        place.locate();
                        setCamera(item.key);
                      }}
                    />
                  ) : null}
                </Card>
              );
            }
            const hint =
              item.kind !== 'number'
                ? undefined
                : item.min !== null && item.max !== null
                  ? t('checklist.between', { min: item.min, max: item.max })
                  : item.min !== null
                    ? t('checklist.atLeast', { min: item.min })
                    : item.max !== null
                      ? t('checklist.atMost', { max: item.max })
                      : undefined;
            return (
              <Field
                key={item.key}
                label={item.label}
                {...(hint === undefined ? {} : { hint })}
                value={typed[item.key] ?? ''}
                {...(item.kind === 'number' ? { keyboardType: 'decimal-pad' as const } : {})}
                onChangeText={(value) => {
                  draft.change((now) => ({
                    ...now,
                    typed: { ...now.typed, [item.key]: value },
                  }));
                }}
              />
            );
          })}
          {problem ? <Notice>{t('checklist.incomplete')}</Notice> : null}
          <Button label={t('checklist.submit')} onPress={send} />
        </>
      ) : inspections.length === 0 && !waiting ? (
        <Heading>{t('checklist.none')}</Heading>
      ) : null}
    </Screen>
  );
}
