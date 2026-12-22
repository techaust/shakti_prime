import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { Position, TakenPhoto } from '../capture/capture';
import { deviceCapture, type Capture } from '../capture/device';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { Choice } from '../screens/check-in-screen';
import { useSyncEngine } from '../sync/sync-context';
import { addSurveyPhoto, removeSurveyPhoto, saveSurveyAnswers, submitSurvey } from './job-actions';
import { localSurvey, useJobRecords } from './job-records';
import { Card, Heading, PositionLine } from './parts';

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

/**
 * The site survey (docs/03-roadmap-appendix/phase4.md §8.4): the sizing inputs of the job's kind,
 * answered field by field and kept on the phone, the remarks, the photos of the site with where
 * and when each was taken (one may count as J3's site photo), and Submit once every field is
 * answered. Each save names only the fields the person changed, so two phones' answers merge at
 * the office field by field. All of it works offline.
 */
export function SurveyScreen({
  projectId,
  onBack,
  capture = deviceCapture,
}: {
  projectId: string;
  onBack: () => void;
  capture?: Capture;
}) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const project = records.projects.find((p) => p.id === projectId);
  const survey = localSurvey(records, projectId);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [edited, setEdited] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const [camera, setCamera] = useState(false);
  const [sitePhoto, setSitePhoto] = useState(false);
  const [position, setPosition] = useState<Position | undefined>(undefined);
  const [newId] = useState(() => engine.newRecordId());
  const surveyId = survey.id ?? newId;
  const fields = [...SURVEY_FIELDS[survey.kind], 'remarks'];
  const closed = survey.state === 'submitted' || survey.submitWaiting;

  useEffect(() => {
    void capture.position().then(setPosition);
  }, [capture]);

  if (project === undefined) {
    return (
      <Screen title={t('survey.title')}>
        <Body>{t('jobs.missing')}</Body>
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }
  const after = (message?: string) => {
    setVersion((v) => v + 1);
    setNotice(message);
  };
  const shown = (field: string): string => {
    const typedNow = typed[field];
    if (typedNow !== undefined) return typedNow;
    const answer = survey.answers[field];
    return typeof answer === 'string' || typeof answer === 'number' ? String(answer) : '';
  };
  const set = (field: string, value: string) => {
    setTyped((now) => ({ ...now, [field]: value }));
    setEdited((now) => new Set([...now, field]));
    setProblem(undefined);
  };

  const save = () => {
    if (edited.size === 0) {
      setProblem(t('survey.nothingChanged'));
      return;
    }
    const answers: Record<string, unknown> = {};
    for (const field of edited) {
      const value = typed[field] ?? '';
      if (field === 'remarks' || CHOICES[field] !== undefined) {
        if (value.trim() !== '') answers[field] = value.trim();
        continue;
      }
      const number = numberOf(value);
      if (number === undefined) {
        setProblem(t('survey.numberInvalid', { field: label(field) }));
        return;
      }
      answers[field] = number;
    }
    const named = Object.keys(answers);
    if (named.length === 0) {
      setProblem(t('survey.nothingChanged'));
      return;
    }
    void saveSurveyAnswers(engine, {
      entityId: project.entityId,
      projectId,
      surveyId,
      answers,
      edited: named,
    }).then(() => {
      setTyped({});
      setEdited(new Set());
      after(t('survey.saved'));
    });
  };

  const missing = SURVEY_FIELDS[survey.kind].filter((f) => survey.answers[f] === undefined);

  if (camera) {
    return (
      <Screen title={t('survey.title')}>
        <PositionLine position={position} />
        <capture.Camera
          facing="back"
          onTaken={(photo: TakenPhoto) => {
            setCamera(false);
            void addSurveyPhoto(engine, {
              entityId: project.entityId,
              projectId,
              surveyId,
              photo,
              position,
              at: capture.now().toISOString(),
              sitePhoto,
            }).then(() => {
              after();
            });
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
                setCamera(true);
              }}
            />
          )}
          {missing.length === 0 ? (
            <Body muted>{t('survey.submitConfirm')}</Body>
          ) : (
            <Body muted>{t('survey.missing', { fields: missing.map(label).join(', ') })}</Body>
          )}
          <Button
            label={t('survey.submit')}
            onPress={() => {
              if (missing.length > 0 || survey.id === null) return;
              void submitSurvey(engine, {
                entityId: project.entityId,
                projectId,
                surveyId: survey.id,
              }).then(() => {
                after();
              });
            }}
          />
        </>
      )}
    </Screen>
  );
}
