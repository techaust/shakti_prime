import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, AppState, View } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import { SURVEY_CHOICES, type SurveyDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition } from '../capture/position';
import {
  Actions,
  Body,
  Button,
  Choice,
  ChoiceGroup,
  Fact,
  Facts,
  Field,
  Notice,
  Progress,
  Question,
  Section,
  StateLabel,
  Tick,
  usePageScroll,
  Wrong,
  type Part,
} from '../components/ui';
import { savedAt, saidWhen } from '../dates';
import { t, type MessageKey } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';
import { PhotoTiles } from '../uploads/photo-tiles';
import { useRemovePhoto } from '../uploads/remove-photo';
import { addSurveyPhoto, removeSurveyPhoto, saveSurveyAnswers, submitSurvey } from './job-actions';
import { localSurvey, useJobRecords } from './job-records';
import { jobName } from './names';
import {
  REMARKS_MAX,
  SURVEY_FIELDS,
  SURVEY_PAGE,
  surveyLabel,
  surveyLeft,
  surveyMissing,
  surveyProblem,
  surveyReady,
  surveyShown,
  surveyUnit,
  surveyWords,
} from './survey-answers';
import { WellPicture } from './well-picture';
import { WorkPage } from './work-page';

const NOTHING_TYPED: SurveyDraft = {};

interface SurveyProps {
  projectId: string;
  onBack: () => void;
  /** Whether the screen shows: the router keeps it while another does. */
  shown?: boolean;
  capture?: Capture;
}

/**
 * The site survey (docs/03-roadmap-appendix/phase4.md §8.4): the sizing inputs of the job's kind,
 * the depths beside a picture of the well, the photos of the site with where and when each was
 * taken (one may count as J3's site photo), the remarks, and Submit, which asks first.
 *
 * What is typed is kept on the phone as it is typed. It is handed over to be sent when the person
 * leaves the survey, puts the app away, takes the first photo or submits, never at each key; an
 * answer the survey does not take stays in its box, which says why. Each names only the fields the
 * person changed and when each was typed, so two phones' answers merge at the office field by
 * field: an answer someone else gave later stays, however late this one is sent. All of it works
 * offline. Each job has a form of its own (the router keeps this screen for every job).
 */
export function SurveyScreen(props: SurveyProps) {
  const { projectId } = props;
  const handOver = useRef<HandOver>(new Map());
  const job = useRef(projectId);
  // Another job's survey takes the place of this one: what was typed goes as if it were left.
  useEffect(() => {
    if (job.current === projectId) return;
    void handOver.current.get(job.current)?.();
    job.current = projectId;
  }, [projectId]);
  return <JobSurvey key={projectId} {...props} handOver={handOver} />;
}

/** How each job's form is handed over to be sent, by the job. */
type HandOver = Map<string, () => Promise<boolean>>;

function JobSurvey({
  projectId,
  onBack,
  shown = true,
  capture = deviceCapture,
  handOver,
}: SurveyProps & { handOver: RefObject<HandOver> }) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, version);
  const project = records.projects.find((p) => p.id === projectId);
  const survey = localSurvey(records, projectId);
  const draft = useDraft(engine, 'survey', projectId, NOTHING_TYPED);
  const typed = draft.value;
  const [camera, setCamera] = useState(false);
  const [sitePhoto, setSitePhoto] = useState(false);
  /** The person pressed Submit: every box that holds it back says so. */
  const [tried, setTried] = useState(false);
  /** The box being typed in: what is half typed is not wrong yet. */
  const [typing, setTyping] = useState<string | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** The phone could not keep the submission: it is full. */
  const [full, setFull] = useState(false);
  const place = usePosition(engine, capture, shown);
  const [newId] = useState(() => engine.newRecordId());
  const scroll = usePageScroll();
  const parts = useRef<Record<string, Part | null>>({});
  const removing = useRemovePhoto();
  /** The survey photos taken since the screen opened, by the photo's id on the phone. */
  const taken = useRef(new Map<string, string>());

  const surveyId = survey.id ?? newId;
  const submitted = survey.state === 'submitted' || survey.submitWaiting;
  const closed = submitted || project?.state !== 'active';
  const entityId = project?.entityId;

  /** What was handed over already, by what was typed: nothing is handed over twice. */
  const handed = useRef(new WeakSet());
  /** The last of the handing over, one after another: whether the phone kept it. */
  const last = useRef(Promise.resolve(true));
  const refresh = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);
  const { change } = draft;
  const flush = useCallback((): Promise<boolean> => {
    if (closed || entityId === undefined) return last.current;
    const now = Object.fromEntries(
      Object.entries(typed).filter(([, answer]) => !handed.current.has(answer)),
    );
    const answers = surveyReady(now);
    const going = Object.entries(now).filter(([field]) => field in answers);
    if (going.length === 0) return last.current;
    for (const [, answer] of going) handed.current.add(answer);
    last.current = last.current
      .then(() =>
        saveSurveyAnswers(engine, {
          entityId,
          projectId,
          surveyId,
          answers,
          edited: Object.keys(answers),
          editedAt: Object.fromEntries(going.map(([field, { at }]) => [field, at])),
        }),
      )
      .then(() => {
        // What was typed again while it was being kept stays typed.
        change((held) => {
          const left = Object.entries(held).filter(([, answer]) => !handed.current.has(answer));
          return left.length === 0 ? undefined : Object.fromEntries(left);
        });
        refresh();
        return true;
      })
      .catch(() => {
        // A full phone: it stays typed, and goes at the next chance.
        for (const [, answer] of going) handed.current.delete(answer);
        return false;
      });
    return last.current;
  }, [change, closed, engine, entityId, projectId, refresh, surveyId, typed]);

  const latest = useRef(flush);
  useEffect(() => {
    latest.current = flush;
    handOver.current.set(projectId, flush);
  });
  // Leaving the survey, for the job or another place of the app: the router keeps the screen.
  useEffect(() => {
    if (!shown) void latest.current();
  }, [shown]);
  useEffect(() => {
    if (!shown) return;
    const away = AppState.addEventListener('change', (next) => {
      if (next !== 'active') void latest.current();
    });
    return () => {
      away.remove();
    };
  }, [shown]);

  // The job left the phone with the camera open: given back, it does not open by itself.
  if (camera && project === undefined) setCamera(false);
  if (camera && project !== undefined) {
    return (
      <capture.Camera
        facing="back"
        onTaken={async (photo, replaces) => {
          const at = capture.now().toISOString();
          const here = place.here();
          // A photo belongs to a survey the office can find: its first answers go before it.
          if (!(await flush())) throw new Error('the answers were not kept');
          const added = await addSurveyPhoto(engine, {
            entityId: project.entityId,
            projectId,
            surveyId,
            photo,
            position: () => here,
            at,
            sitePhoto,
          });
          taken.current.set(added.local, added.photoId);
          // Taken again: the earlier one goes only once the new one is kept.
          const earlier = replaces === undefined ? undefined : taken.current.get(replaces);
          if (earlier !== undefined) {
            await removeSurveyPhoto(engine, {
              entityId: project.entityId,
              projectId,
              surveyId,
              photoId: earlier,
            });
          }
          refresh();
          return added.local;
        }}
        onCancel={() => {
          setCamera(false);
        }}
        page={{
          title: t('survey.camera'),
          who: jobName(project),
          note: t('survey.cameraHint'),
          place: place.position,
          onUse: () => {
            setCamera(false);
            setSitePhoto(false);
          },
        }}
      />
    );
  }

  const now = capture.now();
  const page = SURVEY_PAGE[survey.kind];
  const total = SURVEY_FIELDS[survey.kind].length;
  const left = surveyLeft(survey, typed);
  const remarks = surveyShown(survey, typed, 'remarks');
  const remarksEmptied =
    remarks.trim() === '' && typeof survey.answers.remarks === 'string'
      ? t('survey.remarksKept')
      : undefined;
  const photos = survey.photos.map((photo, i) => ({
    photoId: photo.photoId ?? photo.id,
    name: t('photos.number', { number: i + 1 }),
    note: photo.sitePhoto ? t('survey.sitePhoto') : undefined,
  }));

  const photosTaken =
    photos.length === 0 ? undefined : t('checklist.photos', { count: photos.length });

  if (closed) {
    return (
      <WorkPage
        title={t('survey.title')}
        project={project}
        records={records}
        onBack={onBack}
        badge={
          submitted ? (
            <StateLabel tone="success" icon="done">
              {t('survey.state')}
            </StateLabel>
          ) : undefined
        }
      >
        <Body muted>
          {survey.submitWaiting
            ? t('survey.submittedWaiting')
            : !submitted
              ? t('survey.readOnly')
              : survey.submittedAt === null
                ? t('survey.submitted')
                : t('survey.submittedAt', { when: saidWhen(survey.submittedAt, now) })}
        </Body>
        {page.depths.length === 0 ? null : (
          <Section title={t('survey.depths')}>
            <Answers fields={page.depths} read={(f) => surveyShown(survey, typed, f)} />
          </Section>
        )}
        <Section title={t(survey.kind === 'pump' ? 'survey.pump' : 'survey.roof')}>
          <Answers fields={page.rest} read={(f) => surveyShown(survey, typed, f)} />
        </Section>
        <Section title={t('survey.photosTitle')} note={photosTaken}>
          {photos.length === 0 ? (
            <Body muted>{t('survey.noPhotos')}</Body>
          ) : (
            <PhotoTiles photos={photos} now={now} />
          )}
        </Section>
        {remarks.trim() === '' ? null : (
          <Section title={t('survey.remarksTitle')}>
            <Body>{remarks}</Body>
          </Section>
        )}
      </WorkPage>
    );
  }

  const set = (field: string, text: string) => {
    draft.change((held) => ({ ...held, [field]: { text, at: engine.now() } }));
  };
  const wrong = (field: string): string | undefined => {
    if (typing === field) return undefined;
    const text = surveyShown(survey, typed, field);
    return (
      surveyProblem(field, text) ?? (tried && text.trim() === '' ? surveyMissing(field) : undefined)
    );
  };
  const partOf = (field: string) => (part: Part | null) => {
    parts.current[field] = part;
  };
  const wrongRemarks = typing === 'remarks' ? undefined : remarksEmptied;

  const box = (field: string, mark?: number) => {
    const choices = SURVEY_CHOICES[field];
    const text = surveyShown(survey, typed, field);
    return (
      <View key={field} ref={partOf(field)}>
        {choices !== undefined ? (
          <ChoiceGroup label={surveyLabel(field)} error={wrong(field)}>
            {choices.map((value) => (
              <Choice
                key={value}
                label={t(`survey.choices.${field}.${value}` as MessageKey)}
                selected={text === value}
                onPress={() => {
                  set(field, value);
                }}
              />
            ))}
          </ChoiceGroup>
        ) : (
          <Field
            label={surveyLabel(field)}
            mark={mark}
            unit={surveyUnit(field)}
            error={wrong(field)}
            value={text}
            keyboardType="decimal-pad"
            onChangeText={(value) => {
              set(field, value);
            }}
            onFocus={() => {
              setTyping(field);
            }}
            onBlur={() => {
              setTyping(undefined);
            }}
          />
        )}
      </View>
    );
  };

  const submit = () => {
    setTyping(undefined);
    const first = [...page.depths, ...page.rest].find((f) => left.some((l) => l === f));
    const missing = first ?? (remarksEmptied === undefined ? undefined : 'remarks');
    if (missing === undefined) {
      setAsking(true);
      return;
    }
    setTried(true);
    if (left.length > 0) {
      AccessibilityInfo.announceForAccessibility(t('survey.leftOut', { count: left.length }));
    }
    scroll.goTo(parts.current[missing]);
  };
  /** What is typed goes with the survey: once submitted, it could no longer be sent. */
  const confirm = () => {
    if (entityId === undefined) return;
    setSubmitting(true);
    setFull(false);
    void (async () => {
      try {
        if (await flush()) {
          await submitSurvey(engine, { entityId, projectId, surveyId });
          refresh();
        } else setFull(true);
      } catch {
        setFull(true);
      } finally {
        setSubmitting(false);
        setAsking(false);
      }
    })();
  };
  const newest = Math.max(
    ...Object.values(typed).map(({ at }) => at),
    survey.savedAt === null ? 0 : Date.parse(survey.savedAt),
  );
  const started = survey.id !== null || Object.keys(surveyReady(typed)).length > 0;

  return (
    <WorkPage
      title={t('survey.title')}
      project={project}
      records={records}
      ready={draft.ready}
      onBack={onBack}
      scroll={scroll}
      actions={<Actions main={<Button label={t('survey.submit')} onPress={submit} />} />}
    >
      <Progress
        done={total - left.length}
        total={total}
        words={t('survey.count', { done: total - left.length, total })}
        note={newest > 0 && !draft.unkept ? savedAt(newest, now) : undefined}
      />
      {tried && left.length > 0 ? (
        <Wrong>{t('survey.leftOut', { count: left.length })}</Wrong>
      ) : (
        <Body muted>{t('survey.intro')}</Body>
      )}
      <NotKept draft={draft} />
      {full ? <Notice>{t('drafts.notDone')}</Notice> : null}
      {page.depths.length === 0 ? null : (
        <Section title={t('survey.depths')}>
          <WellPicture />
          <View className="gap-5 pt-2">{page.depths.map((field, i) => box(field, i + 1))}</View>
        </Section>
      )}
      <Section title={t(survey.kind === 'pump' ? 'survey.pump' : 'survey.roof')}>
        <View className="gap-5">{page.rest.map((field) => box(field))}</View>
      </Section>
      <Section title={t('survey.photosTitle')} note={photosTaken}>
        {started ? (
          <>
            {photos.length === 0 ? <Body muted>{t('survey.noPhotos')}</Body> : null}
            <PhotoTiles
              photos={photos.map((photo, i) => ({
                ...photo,
                onRemove: () => {
                  const held = survey.photos[i];
                  if (held === undefined || entityId === undefined) return;
                  removing.ask(
                    () => {
                      void removeSurveyPhoto(engine, {
                        entityId,
                        projectId,
                        surveyId,
                        photoId: held.id,
                      }).then(refresh, () => {
                        setFull(true);
                      });
                    },
                    held.waiting ? undefined : t('photos.askRemoveSent'),
                  );
                },
              }))}
              add={{
                label: t(photos.length === 0 ? 'survey.takePhoto' : 'survey.takeAnother'),
                name: t('survey.takeName'),
                onPress: () => {
                  place.locate();
                  void flush();
                  setCamera(true);
                },
              }}
              now={now}
            />
            <Tick
              label={t('survey.sitePhoto')}
              detail={t('survey.sitePhotoHint')}
              checked={sitePhoto}
              onPress={() => {
                setSitePhoto((v) => !v);
              }}
            />
          </>
        ) : (
          <Notice tone="info">{t('survey.saveFirst')}</Notice>
        )}
      </Section>
      <View ref={partOf('remarks')} className="pt-2">
        <Field
          label={surveyLabel('remarks')}
          hint={t('survey.remarksHint')}
          error={wrongRemarks}
          value={remarks}
          multiline
          maxLength={REMARKS_MAX}
          onChangeText={(value) => {
            set('remarks', value);
          }}
          onFocus={() => {
            setTyping('remarks');
          }}
          onBlur={() => {
            setTyping(undefined);
          }}
        />
      </View>
      {removing.question}
      <Question
        open={asking}
        title={t('survey.askSubmit')}
        detail={t(photos.length === 0 ? 'survey.askSubmitNoPhoto' : 'survey.askSubmitWhy')}
        confirmLabel={t('survey.submitYes')}
        keepLabel={t('survey.submitNo')}
        pending={submitting}
        onConfirm={confirm}
        onClose={() => {
          setAsking(false);
        }}
      />
    </WorkPage>
  );
}

/** Answers to be read: each with what it is counted in, or that there is none. */
function Answers({ fields, read }: { fields: readonly string[]; read: (field: string) => string }) {
  return (
    <Facts>
      {fields.map((field) => (
        <Fact key={field} label={surveyLabel(field)}>
          {surveyWords(field, read(field))}
        </Fact>
      ))}
    </Facts>
  );
}
