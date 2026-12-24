import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import type { SignatureDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition } from '../capture/position';
import {
  Actions,
  Body,
  Button,
  Fact,
  Facts,
  Field,
  Notice,
  Question,
  StateLabel,
  Wrong,
} from '../components/ui';
import { useTextSize } from '../components/text-size';
import { whenOf, whole } from '../dates';
import { t } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';
import { Picture, usePhoto } from '../uploads/photo-state';
import { recordSignature, SIGNATURE_SIZE } from './job-actions';
import { stepsOf, useJobRecords, type JobRecords } from './job-records';
import { signedOnPhone } from './next-work';
import { devicePhotoFiles, type PhotoFiles } from './photo-files';
import { hasInk, type Stroke } from './png';
import { PAD_HEIGHT, SignaturePad } from './signature-pad';
import { WorkPage } from './work-page';

const NOTHING_SIGNED: SignatureDraft = { strokes: [], name: '' };

interface SignatureProps {
  projectId: string;
  onBack: () => void;
  /** The router keeps the screen while another shows; its place is found again after. */
  shown?: boolean;
  capture?: Capture;
  files?: PhotoFiles;
}

/**
 * The customer's signature at handover (docs/03-roadmap-appendix/phase4.md §8.4): above the pad
 * stands what the customer accepts, from the job's own facts; the customer signs with a finger, the
 * person types their name, and Save keeps the signature as a PNG on the phone with its place and
 * time, recorded on the job's handover step once sent. Then the screen says who signed, when, and
 * whether the office has it. A new signature stands for display at the office, and every one is
 * kept. Works offline. Each job has a pad and a name of its own (the router keeps this screen for
 * every job), kept for it until Save.
 */
export function SignatureScreen(props: SignatureProps) {
  return <JobSignature key={props.projectId} {...props} />;
}

function JobSignature({
  projectId,
  onBack,
  shown = true,
  capture = deviceCapture,
  files = devicePhotoFiles,
}: SignatureProps) {
  const engine = useSyncEngine();
  const { lines } = useTextSize();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, version);
  const project = records.projects.find((p) => p.id === projectId);
  const handover = stepsOf(records, projectId).find((s) => s.key === 'handover');
  const draft = useDraft(engine, 'signature', projectId, NOTHING_SIGNED);
  const { strokes, name } = draft.value;
  const { change } = draft;
  const draw = useCallback(
    (drawn: Stroke[]) => {
      change((now) => ({ strokes: drawn, name: now.name }));
    },
    [change],
  );
  const [pad, setPad] = useState({ width: 0, height: PAD_HEIGHT });
  /** The person pressed Save: what is still missing says so. */
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [full, setFull] = useState(false);
  const [asking, setAsking] = useState<'clear' | 'again' | undefined>(undefined);
  /** The customer signs once more, over a signature that is kept. */
  const [again, setAgain] = useState(false);
  // Left without signing: the one that is kept shows when the person comes back.
  if (again && !shown) setAgain(false);
  const place = usePosition(engine, capture, shown);
  const signed = signedOnPhone(records, projectId);
  const refused = records.signatures.some(
    (s) => s.projectId === projectId && s.state === 'toCheck',
  );
  const active = project?.state === 'active';
  const nothing =
    project === undefined
      ? undefined
      : handover === undefined
        ? { title: t('signature.noHandover'), detail: t('signature.noHandoverWhy') }
        : !active && signed === undefined
          ? { title: t('signature.closed'), detail: t('signature.closedWhy') }
          : undefined;

  const close = () => {
    setAsking(undefined);
  };
  const question = (
    <Question
      open={asking !== undefined}
      title={t(asking === 'again' ? 'signature.askAgain' : 'signature.askClear')}
      detail={t(asking === 'again' ? 'signature.askAgainWhy' : 'signature.askClearWhy')}
      confirmLabel={t(asking === 'again' ? 'signature.againYes' : 'signature.clearYes')}
      keepLabel={t(asking === 'again' ? 'signature.againNo' : 'signature.clearNo')}
      serious={asking !== 'again'}
      onConfirm={() => {
        if (asking === 'again') setAgain(true);
        else draw([]);
        close();
      }}
      onClose={close}
    />
  );

  if (signed !== undefined && !(active && (again || strokes.length > 0))) {
    return (
      <WorkPage
        title={t('signature.title')}
        project={project}
        records={records}
        ready={draft.ready}
        nothing={nothing}
        onBack={onBack}
        badge={
          <StateLabel tone="success" icon="done">
            {t('signature.signed')}
          </StateLabel>
        }
        actions={
          <Actions
            main={<Button variant="secondary" label={t('jobs.backToJob')} onPress={onBack} />}
            other={
              active ? (
                <Button
                  variant="secondary"
                  label={t('signature.again')}
                  onPress={() => {
                    setAsking('again');
                  }}
                />
              ) : undefined
            }
          />
        }
      >
        <Signed signed={signed} now={capture.now()} />
        {question}
      </WorkPage>
    );
  }

  const ink = hasInk(strokes);
  const save = () => {
    if (project === undefined || handover === undefined) return;
    if (!ink || name.trim() === '') {
      setTried(true);
      return;
    }
    setTried(false);
    setSaving(true);
    const at = capture.now().toISOString();
    // Known before the signature is recorded, so closing the app in between never leaves it on the
    // pad to be accepted again.
    const signatureId = draft.value.signatureId ?? engine.newRecordId();
    change((now) => ({ ...now, signatureId }));
    // The place of the press, however long the phone looks for it: the signature is kept before.
    const here = place.here();
    void recordSignature(engine, files, {
      entityId: project.entityId,
      projectId,
      signatureId,
      handoverStepId: handover.id,
      strokes,
      pad,
      signerName: name,
      position: () => here,
      at,
    })
      .then(
        () => {
          // What was drawn or typed again while it was being kept stays.
          change((now) => (now.strokes === strokes && now.name === name ? undefined : now));
          setAgain(false);
          setFull(false);
          setVersion((v) => v + 1);
        },
        () => {
          setFull(true);
        },
      )
      .finally(() => {
        setSaving(false);
      });
  };

  return (
    <WorkPage
      title={t('signature.title')}
      project={project}
      records={records}
      ready={draft.ready}
      nothing={nothing}
      onBack={onBack}
      actions={
        <Actions main={<Button label={t('signature.accept')} pending={saving} onPress={save} />} />
      }
    >
      {refused ? <Notice>{t('signature.signedCheck')}</Notice> : null}
      <Body muted>{t('signature.intro')}</Body>
      <View className="gap-2">
        <View
          className={`rounded-xl bg-surface ${
            tried && !ink ? 'border-2 border-danger' : 'border border-border-strong'
          }`}
        >
          <Text className="px-4 pt-4 text-body-phone font-medium text-text">
            {project === undefined ? '' : lines(acceptance(project, records))}
          </Text>
          <SignaturePad strokes={strokes} onChange={draw} onSize={setPad} />
        </View>
        <Wrong>{tried && !ink ? t('signature.needsInk') : undefined}</Wrong>
        {strokes.length === 0 ? null : (
          <View className="flex-row">
            <Button
              variant="quiet"
              label={t('signature.clear')}
              disabled={saving}
              onPress={() => {
                setAsking('clear');
              }}
            />
          </View>
        )}
      </View>
      <Field
        label={t('signature.name')}
        value={name}
        error={tried && name.trim() === '' ? t('signature.needsName') : undefined}
        onChangeText={(typed) => {
          change((now) => ({ strokes: now.strokes, name: typed }));
        }}
        maxLength={120}
      />
      <NotKept draft={draft} />
      {full ? <Notice>{t('drafts.notDone')}</Notice> : null}
      {question}
    </WorkPage>
  );
}

/** What the customer signs for, in one sentence from the job's own facts. */
function acceptance(project: JobRecords['projects'][number], records: JobRecords): string {
  const facts = {
    customer: project.customerName ?? t('signature.theCustomer'),
    company: records.companies[project.entityId] ?? t('signature.ourCompany'),
    number: whole(project.projectNo),
  };
  return project.village === null
    ? t('signature.acceptsNoPlace', facts)
    : t('signature.accepts', { ...facts, place: project.village });
}

/** A signature that is kept: the picture while the phone has it, who signed, when, and where it is. */
function Signed({ signed, now }: { signed: JobRecords['signatures'][number]; now: Date }) {
  const photo = usePhoto(signed.photoId);
  return (
    <>
      <Body muted>
        {t(signed.state === 'sent' ? 'signature.signedSent' : 'signature.signedWaits')}
      </Body>
      {photo?.uri === undefined ? (
        photo === undefined ? null : (
          <Body>{t('signature.pictureGone')}</Body>
        )
      ) : (
        <View
          className="overflow-hidden rounded-xl border border-border"
          style={{ aspectRatio: SIGNATURE_SIZE.width / SIGNATURE_SIZE.height }}
        >
          <Picture photo={photo} label={t('signature.picture')} fit="contain" />
        </View>
      )}
      <Facts>
        {signed.signerName === undefined ? null : (
          <Fact label={t('signature.by')}>{signed.signerName}</Fact>
        )}
        <Fact label={t('signature.at')}>{whenOf(signed.recordedAt, now)}</Fact>
      </Facts>
    </>
  );
}
