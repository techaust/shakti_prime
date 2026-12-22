import { useState } from 'react';
import { View } from 'react-native';
import type { TakenPhoto } from '../capture/capture';
import { deviceCapture, type Capture } from '../capture/device';
import { useDraft } from '../capture/drafts';
import { usePosition } from '../capture/position';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { Choice } from '../screens/check-in-screen';
import { useSyncEngine } from '../sync/sync-context';
import { addSurveyPhoto, removeSurveyPhoto, saveSurveyAnswers, submitSurvey } from './job-actions';
import { localSurvey, useJobRecords } from './job-records';
import { Card, Heading, JobLine, PositionLine } from './parts';

/** The fields of each kind, in the order the survey asks them (`SURVEY_FIELDS`). */
export const SURVEY_FIELDS = {
  pump: [
    'pumpType',
    'drive',
    'pipeMaterial',
    'staticLevelM',
    'drawdownM',
    'deliveryHeightM',
    'pipeLengthM',
    'pipeInnerDiameterMm',
    'flowLph',
  ],
  rooftop: ['monthlyUnitsKwh', 'roofAreaSqm', 'sanctionedLoadKw'],
} as const;

/** The fields answered by a choice, with their values. */
const CHOICES: Readonly<Record<string, readonly string[]>> = {
  pumpType: ['submersible', 'surface'],
  drive: ['grid', 'solar'],
  pipeMaterial: ['hdpe', 'gi'],
};

const label = (field: string) => t(`survey.fields.${field}` as MessageKey);

/** A typed number as the survey keeps it, or undefined. */
function numberOf(typed: string): number | undefined {
  const value = Number(typed.trim().replace(',', '.'));
  return typed.trim() === '' || !Number.isFinite(value) ? undefined : value;
}

/** The answers typed and not saved, by field. */
type SurveyDraft = Record<string, string>;
const NOTHING_TYPED: SurveyDraft = {};

interface SurveyProps {
  projectId: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * The site survey (docs/03-roadmap-appendix/phase4.md §8.4): the sizing inputs of the job's kind,
 * answered field by field and kept on the phone, the remarks, the photos of the site with where
 * and when each was taken (one may count as J3's site photo), and Submit once every field is
 * answered. Each save names only the fields the person changed, so two phones' answers merge at
 * the office field by field. All of it works offline. Each job has a form of its own (the router
 * keeps this screen for every job), and what is typed and not saved is kept for it.
 */
export function SurveyScreen(props: SurveyProps) {
  return <JobSurvey key={props.projectId} {...props} />;
}

function JobSurvey({ projectId, onBack, capture = deviceCapture }: SurveyProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const project = records.projects.find((p) => p.id === projectId);
  const survey = localSurvey(records, projectId);
  const draft = useDraft(engine, 'survey', projectId, NOTHING_TYPED);
  const typed = draft.value;
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [camera, setCamera] = useState(false);
  const [sitePhoto, setSitePhoto] = useState(false);
  const place = usePosition(capture);
  const [newId] = useState(() => engine.newRecordId());
  const surveyId = survey.id ?? newId;
  const fields = [...SURVEY_FIELDS[survey.kind], 'remarks'];
  const closed = survey.state === 'submitted' || survey.submitWaiting;

  if (project === undefined) {
    return (
      <Screen title={t('survey.title')}>
        <Body>{t('jobs.missing')}</Body>
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  if (!draft.ready) {
    return (
      <Screen title={t('survey.title')}>
        <JobLine project={project} />
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  const after = (message?: string) => {
    setVersion((v) => v + 1);
    setNotice(message);
  };
  const shown = (field: string): string => {
    const typedNow = closed ? undefined : typed[field];
    if (typedNow !== undefined) return typedNow;
    const answer = survey.answers[field];
    return typeof answer === 'string' || typeof answer === 'number' ? String(answer) : '';
  };
  const set = (field: string, value: string) => {
    draft.change((now) => ({ ...now, [field]: value }));
    setProblem(undefined);
  };

  /** What was typed as the survey keeps it, or undefined when a box says it is no number. */
  const typedAnswers = (): Record<string, unknown> | undefined => {
    const answers: Record<string, unknown> = {};
    for (const [field, value] of Object.entries(typed)) {
      if (field === 'remarks' || CHOICES[field] !== undefined) {
        if (value.trim() !== '') answers[field] = value.trim();
        continue;
      }
      const number = numberOf(value);
      if (number === undefined) {
        setProblem(t('survey.numberInvalid', { field: label(field) }));
        return undefined;
      }
      answers[field] = number;
    }
    return answers;
  };
  const keep = async (answers: Record<string, unknown>) => {
    const saved = typed;
    await saveSurveyAnswers(engine, {
      entityId: project.entityId,
      projectId,
      surveyId,
      answers,
      edited: Object.keys(answers),
    });
    // What was typed again while it was being kept stays typed.
    draft.change((now) => {
      const left = Object.entries(now).filter(([field, value]) => saved[field] !== value);
      return left.length === 0 ? undefined : Object.fromEntries(left);
    });
  };
  const save = () => {
    const answers = typedAnswers();
    if (answers === undefined) return;
    if (Object.keys(answers).length === 0) {
      setProblem(t('survey.nothingChanged'));
      return;
    }
    void keep(answers).then(() => {
      after(t('survey.saved'));
    });
  };

  const missing = SURVEY_FIELDS[survey.kind].filter((f) => shown(f).trim() === '');
  /** What is typed goes with the survey: once submitted, it could no longer be saved. */
  const submit = () => {
    if (missing.length > 0) return;
    const answers = typedAnswers();
    if (answers === undefined) return;
    void (async () => {
      if (Object.keys(answers).length > 0) await keep(answers);
      await submitSurvey(engine, { entityId: project.entityId, projectId, surveyId });
      after();
    })();
  };

  if (camera) {
    return (
      <Screen title={t('survey.title')}>
        <JobLine project={project} />
        <PositionLine position={place.position} />
        <capture.Camera
          facing="back"
          onTaken={async (photo: TakenPhoto) => {
            const at = capture.now().toISOString();
            await addSurveyPhoto(engine, {
              entityId: project.entityId,
              projectId,
              surveyId,
              photo,
              position: await place.here(),
              at,
              sitePhoto,
            });
            setCamera(false);
            after();
          }}
          onCancel={() => {
            setCamera(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t('survey.title')}>
      <JobLine project={project} />
      <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      {notice === undefined ? null : <Notice tone="info">{notice}</Notice>}
      {survey.state === 'submitted' ? (
        <Notice tone="info">{t('survey.submitted')}</Notice>
      ) : survey.submitWaiting ? (
        <Notice tone="info">{t('survey.submittedWaiting')}</Notice>
      ) : (
        <Body muted>{t('survey.intro')}</Body>
      )}
      {fields.map((field) => {
        const choices = CHOICES[field];
        if (choices !== undefined) {
          return (
            <View key={field} className="gap-2" accessibilityRole="radiogroup">
              <Body>{label(field)}</Body>
              {choices.map((value) => (
                <Choice
                  key={value}
                  label={t(`survey.choices.${field}.${value}` as MessageKey)}
                  selected={shown(field) === value}
                  onPress={() => {
                    if (!closed) set(field, value);
                  }}
                />
              ))}
            </View>
          );
        }
        return (
          <Field
            key={field}
            label={label(field)}
            value={shown(field)}
            editable={!closed}
            {...(field === 'remarks' ? { multiline: true } : { keyboardType: 'decimal-pad' })}
            onChangeText={(value) => {
              set(field, value);
            }}
          />
        );
      })}
      {problem === undefined ? null : <Notice>{problem}</Notice>}
      {closed ? null : <Button label={t('survey.save')} onPress={save} />}

      <Heading>{t('survey.photos')}</Heading>
      {survey.photos.length === 0 ? <Body muted>{t('survey.noPhotos')}</Body> : null}
      {survey.photos.map((photo, i) => (
        <Card key={photo.id}>
          <Body>
            {t(photo.waiting ? 'survey.photoWaiting' : 'survey.photoNumber', { number: i + 1 })}
          </Body>
          {photo.sitePhoto ? <Body muted>{t('survey.sitePhoto')}</Body> : null}
          {/* F5: where the photo stands; one the office has is sent. */}
          <PhotoState photoId={photo.photoId ?? photo.id} />
          {closed ? null : (
            <Button
              variant="secondary"
              label={t('survey.remove')}
              onPress={() => {
                void removeSurveyPhoto(engine, {
                  entityId: project.entityId,
                  projectId,
                  surveyId,
                  photoId: photo.id,
                }).then(() => {
                  after();
                });
              }}
            />
          )}
        </Card>
      ))}
      {closed ? null : (
        <>
          <Choice
            label={t('survey.sitePhoto')}
            selected={sitePhoto}
            onPress={() => {
              setSitePhoto((v) => !v);
            }}
          />
          {survey.id === null ? (
            <Body muted>{t('survey.saveFirst')}</Body>
          ) : (
            <Button
              variant="secondary"
              label={t('survey.takePhoto')}
              onPress={() => {
                place.locate();
                setCamera(true);
              }}
            />
          )}
          {missing.length === 0 ? (
            <Body muted>{t('survey.submitConfirm')}</Body>
          ) : (
            <Body muted>{t('survey.missing', { fields: missing.map(label).join(', ') })}</Body>
          )}
          <Button label={t('survey.submit')} onPress={submit} />
        </>
      )}
    </Screen>
  );
}
