import { useCallback, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Text, View } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import type { ChecklistDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition } from '../capture/position';
import {
  Actions,
  Band,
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
  usePageScroll,
  Wrong,
  type Part,
} from '../components/ui';
import { saidWhen, savedAt, whenOf } from '../dates';
import { t } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';
import { PhotoTiles } from '../uploads/photo-tiles';
import { useRemovePhoto } from '../uploads/remove-photo';
import {
  answeredCount,
  answersOf,
  answerWords,
  boundsOf,
  earlierAnswers,
  formOf,
  holdsNothing,
  NOTHING_ANSWERED,
  officePhotos,
  PHOTOS_PER_ITEM,
  problemOf,
  typedWrong,
  WORDS_MAX,
  type ChecklistItem,
} from './checklist-answers';
import { keepFieldPhoto, submitChecklist, type ChecklistAnswer } from './job-actions';
import { checklistOf, stepsOf, stepState, useJobRecords, waitingFor } from './job-records';
import { checklistName, jobName } from './names';
import { WorkPage } from './work-page';

interface ChecklistProps {
  projectId: string;
  stepKey: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * A step's checklist (J6's, docs/03-roadmap-appendix/phase4.md §7.3 and §8.4): each item answered
 * as its kind asks (yes or no, a number within its bounds, a few words, one to five photos taken
 * here with their place and time) and saying itself what is wrong with its answer, then sent for
 * sign-off with J6's `projects.qc.submit`, which asks first. One that was sent back opens with the
 * office's reason and the earlier answers filled in. Once sent, it is read; sign-off stays on the
 * website. Works offline: the photos wait on the phone and go with the checklist. Each job's step
 * has a form of its own (the router keeps this screen for every job), kept as it is answered.
 */
export function ChecklistScreen(props: ChecklistProps) {
  return <StepChecklist key={`${props.projectId}:${props.stepKey}`} {...props} />;
}

function StepChecklist({ projectId, stepKey, onBack, capture = deviceCapture }: ChecklistProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, version);
  const project = records.projects.find((p) => p.id === projectId);
  const step = stepsOf(records, projectId).find((s) => s.key === stepKey);
  const checklist = checklistOf(records, projectId, stepKey);
  const draft = useDraft(engine, `checklist:${stepKey}`, projectId, NOTHING_ANSWERED);
  const [camera, setCamera] = useState<ChecklistItem | undefined>(undefined);
  const place = usePosition(engine, capture);
  /** The person pressed Send: every item that holds it back says so. */
  const [tried, setTried] = useState(false);
  const [typing, setTyping] = useState<string | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [full, setFull] = useState(false);
  const scroll = usePageScroll();
  const parts = useRef<Record<string, Part | null>>({});
  const removing = useRemovePhoto();

  const state =
    project === undefined || step === undefined ? undefined : stepState(records, project, step);
  const last = state?.inspections[0];
  const earlier = useMemo(
    () =>
      checklist === undefined ? NOTHING_ANSWERED : earlierAnswers(checklist, last, engine.owner),
    [checklist, last, engine.owner],
  );
  const { change } = draft;
  /** Changes the form as the person sees it: the answers that came back are kept once touched. */
  const edit = useCallback(
    (update: (now: ChecklistDraft) => ChecklistDraft) => {
      change((held) => {
        const next = update(formOf(held, earlier));
        return holdsNothing(next) && holdsNothing(earlier)
          ? undefined
          : { ...next, at: engine.now() };
      });
    },
    [change, earlier, engine],
  );

  const title = step === undefined ? t('checklist.aList') : checklistName(step);
  if (
    project === undefined ||
    step === undefined ||
    checklist === undefined ||
    state === undefined
  ) {
    // It left the phone with the camera open: given back, it does not open by itself.
    if (camera !== undefined) setCamera(undefined);
    return (
      <WorkPage
        title={title}
        project={project}
        records={records}
        nothing={{ title: t('checklist.none'), detail: t('checklist.noneWhy') }}
        onBack={onBack}
      >
        {null}
      </WorkPage>
    );
  }

  const form = formOf(draft.value, earlier);
  const atOffice = officePhotos(state.inspections);

  if (camera !== undefined) {
    const { key, label } = camera;
    return (
      <capture.Camera
        facing="back"
        onTaken={async (photo, replaces) => {
          const at = capture.now().toISOString();
          const local = await keepFieldPhoto(engine, {
            purpose: 'qc_photo',
            entityId: project.entityId,
            photo,
            position: place.here,
            at,
          });
          // Taken again, the new one takes the earlier one's place, which leaves the phone after.
          edit((now) => {
            const taken = now.answers[key];
            const photos = (Array.isArray(taken) ? taken : []).filter((id) => id !== replaces);
            return { ...now, answers: { ...now.answers, [key]: [...photos, local] } };
          });
          if (replaces !== undefined) await engine.removePhoto(replaces);
          return local;
        }}
        onCancel={() => {
          setCamera(undefined);
        }}
        page={{
          title: label,
          who: jobName(project),
          place: place.position,
          onUse: () => {
            setCamera(undefined);
          },
        }}
      />
    );
  }

  const now = capture.now();
  const { inspections, waiting, canFill } = state;
  const before = inspections.filter((i) => i.state === 'rejected' && i !== last);
  const earlierReasons =
    before.length === 0 ? null : (
      <Section title={t('checklist.earlier')}>
        <Facts>
          {before.map((i) => (
            <Fact key={i.id} label={whenOf(i.submittedAt, now)} long>
              {i.rejectReason ?? t('checklist.states.rejected')}
            </Fact>
          ))}
        </Facts>
      </Section>
    );

  if (!canFill) {
    const [sent] = waitingFor(records, 'projects.qc.submit', (w) => w.recordId === step.id);
    const shown = waiting ? 'submitted' : last?.state;
    if (shown === undefined) {
      return (
        <WorkPage
          title={title}
          project={project}
          records={records}
          nothing={{ title: t('checklist.cannotNow'), detail: t('checklist.cannotNowWhy') }}
          onBack={onBack}
        >
          {null}
        </WorkPage>
      );
    }
    const answers = waiting
      ? (sent?.input.answers as { key: string; value: ChecklistAnswer }[] | undefined)
      : last?.answers;
    return (
      <WorkPage
        title={title}
        project={project}
        records={records}
        onBack={onBack}
        badge={
          <StateLabel
            tone={shown === 'signed_off' ? 'success' : shown === 'rejected' ? 'danger' : 'info'}
            icon={shown === 'signed_off' ? 'done' : shown === 'rejected' ? 'needsYou' : 'waits'}
          >
            {t(`checklist.states.${shown}`)}
          </StateLabel>
        }
        {...(waiting
          ? {
              actions: (
                <Actions
                  main={<Button variant="secondary" label={t('jobs.backToJob')} onPress={onBack} />}
                />
              ),
            }
          : {})}
      >
        {shown === 'rejected' ? (
          <>
            <Band
              tone="others"
              title={t('checklist.sentBackBand')}
              detail={last?.rejectReason ?? undefined}
            />
            <Body muted>{t('checklist.cannotNowWhy')}</Body>
          </>
        ) : (
          <Body muted>
            {waiting
              ? t('checklist.sent')
              : shown === 'signed_off'
                ? t('checklist.signedOff')
                : t('checklist.atOffice', {
                    when: last === undefined ? '' : saidWhen(last.submittedAt, now),
                  })}
          </Body>
        )}
        <Section title={t(waiting ? 'checklist.answersKept' : 'checklist.answersSent')}>
          <SentAnswers items={checklist.items} answers={answers ?? []} now={now} />
        </Section>
        {earlierReasons}
      </WorkPage>
    );
  }

  const left = checklist.items.filter((item) => problemOf(item, form) !== undefined);
  const done = answeredCount(checklist.items, form);
  const again = last?.state === 'rejected';

  const send = () => {
    setTyping(undefined);
    const [first] = left;
    if (first === undefined) {
      setAsking(true);
      return;
    }
    setTried(true);
    AccessibilityInfo.announceForAccessibility(t('checklist.leftOut', { count: left.length }));
    scroll.goTo(parts.current[first.key]);
  };
  const confirm = () => {
    setSending(true);
    void submitChecklist(engine, {
      entityId: project.entityId,
      projectId,
      milestoneId: step.id,
      milestoneKey: step.key,
      checklistId: checklist.checklistId,
      answers: answersOf(checklist.items, form),
      atOffice,
    })
      .then(
        () => {
          draft.clear();
          setFull(false);
          setVersion((v) => v + 1);
        },
        () => {
          setFull(true);
        },
      )
      .finally(() => {
        setSending(false);
        setAsking(false);
      });
  };

  return (
    <WorkPage
      title={title}
      project={project}
      records={records}
      ready={draft.ready}
      onBack={onBack}
      scroll={scroll}
      actions={
        <Actions
          main={<Button label={t(again ? 'checklist.again' : 'checklist.submit')} onPress={send} />}
        />
      }
    >
      {again ? (
        <Band
          tone="others"
          title={t('checklist.sentBackBand')}
          detail={last.rejectReason ?? undefined}
        />
      ) : null}
      <Progress
        done={done}
        total={checklist.items.length}
        words={t('checklist.count', { done, total: checklist.items.length })}
        note={
          draft.value.at !== undefined && !draft.unkept ? savedAt(draft.value.at, now) : undefined
        }
      />
      {tried && left.length > 0 ? (
        <Wrong>{t('checklist.leftOut', { count: left.length })}</Wrong>
      ) : (
        <Body muted>
          {t(
            !again
              ? 'checklist.intro'
              : last.checklistId === checklist.checklistId
                ? 'checklist.correctIt'
                : 'checklist.answerAgain',
          )}
        </Body>
      )}
      <NotKept draft={draft} />
      {full ? <Notice>{t('drafts.notDone')}</Notice> : null}
      <View className="gap-6">
        {checklist.items.map((item) => (
          <View
            key={item.key}
            ref={(part) => {
              parts.current[item.key] = part;
            }}
          >
            <Item
              item={item}
              form={form}
              error={
                typing !== item.key && (tried || typedWrong(item, form))
                  ? problemOf(item, form)
                  : undefined
              }
              now={now}
              onAnswer={(value) => {
                edit((held) => ({ ...held, answers: { ...held.answers, [item.key]: value } }));
              }}
              onType={(value) => {
                edit((held) => ({ ...held, typed: { ...held.typed, [item.key]: value } }));
              }}
              onTyping={(is) => {
                setTyping(is ? item.key : undefined);
              }}
              onPhoto={() => {
                place.locate();
                setCamera(item);
              }}
              onRemove={(id) => {
                const sent = atOffice.includes(id);
                removing.ask(
                  () => {
                    edit((held) => {
                      const { [item.key]: taken, ...others } = held.answers;
                      const photos = Array.isArray(taken) ? taken.filter((p) => p !== id) : [];
                      return {
                        ...held,
                        answers: photos.length === 0 ? others : { ...others, [item.key]: photos },
                      };
                    });
                    if (!sent) void engine.removePhoto(id);
                  },
                  sent ? t('photos.askRemoveLeftOut') : undefined,
                );
              }}
            />
          </View>
        ))}
      </View>
      {earlierReasons}
      {removing.question}
      <Question
        open={asking}
        title={t('checklist.askSend')}
        detail={t('checklist.askSendWhy')}
        confirmLabel={t('checklist.sendYes')}
        keepLabel={t('checklist.sendNo')}
        pending={sending}
        onConfirm={confirm}
        onClose={() => {
          setAsking(false);
        }}
      />
    </WorkPage>
  );
}

/** One item, asked as its kind asks, with what is wrong with its answer under it. */
function Item({
  item,
  form,
  error,
  now,
  onAnswer,
  onType,
  onTyping,
  onPhoto,
  onRemove,
}: {
  item: ChecklistItem;
  form: ChecklistDraft;
  error: string | undefined;
  now: Date;
  onAnswer: (value: boolean) => void;
  onType: (value: string) => void;
  onTyping: (is: boolean) => void;
  onPhoto: () => void;
  onRemove: (photoId: string) => void;
}) {
  const answer = form.answers[item.key];
  switch (item.kind) {
    case 'yes_no':
      return (
        <ChoiceGroup label={item.label} pair error={error}>
          {[true, false].map((value) => (
            <Choice
              key={String(value)}
              label={t(value ? 'checklist.yes' : 'checklist.no')}
              selected={answer === value}
              onPress={() => {
                onAnswer(value);
              }}
            />
          ))}
        </ChoiceGroup>
      );
    case 'photo_required': {
      const taken = Array.isArray(answer) ? answer : [];
      return (
        <View className="gap-2">
          <PhotoTitle label={item.label} count={taken.length} />
          <PhotoTiles
            photos={taken.map((photoId, i) => ({
              photoId,
              name: t('photos.number', { number: i + 1 }),
              onRemove: () => {
                onRemove(photoId);
              },
            }))}
            add={
              taken.length < PHOTOS_PER_ITEM
                ? {
                    label: t(taken.length === 0 ? 'checklist.takePhoto' : 'checklist.takeAnother'),
                    name: t('checklist.takeName', { item: item.label }),
                    onPress: onPhoto,
                  }
                : undefined
            }
            error={error}
            now={now}
          />
        </View>
      );
    }
    default:
      return (
        <Field
          label={item.label}
          hint={item.kind === 'number' ? boundsOf(item) : undefined}
          error={error}
          value={form.typed[item.key] ?? ''}
          {...(item.kind === 'number'
            ? { keyboardType: 'decimal-pad' as const }
            : { multiline: true, maxLength: WORDS_MAX })}
          onChangeText={onType}
          onFocus={() => {
            onTyping(true);
          }}
          onBlur={() => {
            onTyping(false);
          }}
        />
      );
  }
}

/** A photo item's question, and how many photos it has once there is one. */
function PhotoTitle({ label, count }: { label: string; count: number }) {
  return (
    <View accessible className="gap-1">
      <Text className="text-body-phone font-medium text-text">{label}</Text>
      <Body muted>{count === 0 ? t('checklist.noPhoto') : t('checklist.photos', { count })}</Body>
    </View>
  );
}

/** What was sent, to be read: each answer beside its item, the photos under theirs. */
function SentAnswers({
  items,
  answers,
  now,
}: {
  items: readonly ChecklistItem[];
  answers: readonly { key: string; value: ChecklistAnswer }[];
  now: Date;
}) {
  // An item of a newer checklist was not asked then.
  const asked = items.flatMap((item) => {
    const value = answers.find((a) => a.key === item.key)?.value;
    return value === undefined ? [] : [{ item, value }];
  });
  return (
    <View className="gap-4">
      {asked.map(({ item, value }) =>
        Array.isArray(value) ? (
          <View key={item.key} className="gap-2">
            <Text className="text-body-phone font-medium text-text">{item.label}</Text>
            <PhotoTiles
              photos={value.map((photoId, i) => ({
                photoId,
                name: t('photos.number', { number: i + 1 }),
              }))}
              now={now}
            />
          </View>
        ) : (
          <Fact key={item.key} label={item.label} long={item.kind === 'text'}>
            {answerWords(value)}
          </Fact>
        ),
      )}
    </View>
  );
}
