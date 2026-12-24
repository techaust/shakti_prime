import { useCallback, useMemo, useRef, useState } from 'react';
import { PanResponder, View, type LayoutChangeEvent } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import type { SignatureDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition } from '../capture/position';
import { Body, Button, Field, Notice, Screen } from '../components/ui';
import { t } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { useSyncEngine } from '../sync/sync-context';
import { recordSignature } from './job-actions';
import { istDay, istTime, stepsOf, useJobRecords } from './job-records';
import { Card, Heading, JobLine, PositionLine } from './parts';
import { devicePhotoFiles, type PhotoFiles } from './photo-files';
import { hasInk, type Point, type Stroke } from './png';

/** The pad's height on screen; its width is the screen's. */
const PAD_HEIGHT = 200;
/** A drawn line's width, in the pad's pixels. */
const LINE = 3;

/**
 * The signature pad, drawn with plain React Native and no package (docs/runs/phase4/
 * f3-field-jobs.md point 7): the touches are kept as strokes of points, and each segment between
 * two points shows as a thin rotated View. The strokes, not the picture, are what Accept encodes.
 */
export function SignaturePad({
  strokes,
  onChange,
  onSize,
}: {
  strokes: readonly Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onSize: (size: { width: number; height: number }) => void;
}) {
  const current = useRef<Stroke[]>([...strokes]);
  current.current = [...strokes];
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const { locationX: x, locationY: y } = event.nativeEvent;
          onChange([...current.current, [{ x, y }]]);
        },
        onPanResponderMove: (event) => {
          const { locationX: x, locationY: y } = event.nativeEvent;
          const strokesNow = current.current;
          const last = strokesNow.at(-1) ?? [];
          onChange([...strokesNow.slice(0, -1), [...last, { x, y }]]);
        },
      }),
    [onChange],
  );
  const segments: { a: Point; b: Point; key: string }[] = [];
  strokes.forEach((stroke, s) => {
    stroke.forEach((point, i) => {
      const previous = i === 0 ? point : stroke[i - 1];
      if (previous !== undefined) segments.push({ a: previous, b: point, key: `${s}-${i}` });
    });
  });
  return (
    <View
      accessibilityLabel={t('signature.pad')}
      className="overflow-hidden rounded-md border border-border-strong bg-surface"
      style={{ height: PAD_HEIGHT }}
      onLayout={(event: LayoutChangeEvent) => {
        onSize({
          width: event.nativeEvent.layout.width,
          height: event.nativeEvent.layout.height,
        });
      }}
      {...responder.panHandlers}
    >
      {segments.map(({ a, b, key }) => {
        const length = Math.max(LINE, Math.hypot(b.x - a.x, b.y - a.y));
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        return (
          <View
            key={key}
            pointerEvents="none"
            className="absolute bg-text"
            style={{
              left: (a.x + b.x) / 2 - length / 2,
              top: (a.y + b.y) / 2 - LINE / 2,
              width: length,
              height: LINE,
              borderRadius: LINE / 2,
              transform: [{ rotate: `${String(angle)}rad` }],
            }}
          />
        );
      })}
    </View>
  );
}

const NOTHING_SIGNED: SignatureDraft = { strokes: [], name: '' };

interface SignatureProps {
  projectId: string;
  owner: string;
  onBack: () => void;
  /** The router keeps the screen while another shows; its place is found again after. */
  shown?: boolean;
  capture?: Capture;
  files?: PhotoFiles;
}

/**
 * The customer's signature at handover (docs/03-roadmap-appendix/phase4.md §8.4): the customer
 * signs on the pad with a finger, the person types their name, and Accept keeps the signature as a
 * PNG on the phone with its place and time, recorded on the job's handover step once sent. A new
 * signature stands for display at the office, and every one is kept. Works offline. Each job has a
 * pad and a name of its own (the router keeps this screen for every job), kept for it until Accept.
 */
export function SignatureScreen(props: SignatureProps) {
  return <JobSignature key={props.projectId} {...props} />;
}

function JobSignature({
  projectId,
  owner,
  onBack,
  shown = true,
  capture = deviceCapture,
  files = devicePhotoFiles,
}: SignatureProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, owner, version);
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
  const [problem, setProblem] = useState<'needsInk' | 'needsName' | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const place = usePosition(engine, capture, shown);
  const taken = records.signatures.filter((s) => s.projectId === projectId);

  if (project === undefined || handover === undefined) {
    return (
      <Screen title={t('signature.title')}>
        <JobLine project={project} />
        <Body>{t('signature.noHandover')}</Body>
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }

  if (!draft.ready) {
    return (
      <Screen title={t('signature.title')}>
        <JobLine project={project} />
        <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      </Screen>
    );
  }

  const accept = () => {
    if (!hasInk(strokes)) {
      setProblem('needsInk');
      return;
    }
    if (name.trim() === '') {
      setProblem('needsName');
      return;
    }
    setProblem(undefined);
    setSaving(true);
    const at = capture.now().toISOString();
    // Known before the signature is recorded, so closing the app in between never leaves it on the
    // pad to be accepted again.
    const signatureId = draft.value.signatureId ?? engine.newRecordId();
    change((now) => ({ ...now, signatureId }));
    void place
      .here()
      .then((position) =>
        recordSignature(engine, files, {
          entityId: project.entityId,
          projectId,
          signatureId,
          handoverStepId: handover.id,
          strokes,
          pad,
          signerName: name,
          position,
          at,
          owner,
        }),
      )
      .then(() => {
        // What was drawn or typed again while the phone found its place stays.
        change((now) => (now.strokes === strokes && now.name === name ? undefined : now));
        setVersion((v) => v + 1);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  return (
    <Screen title={t('signature.title')}>
      <JobLine project={project} />
      <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      <Body muted>{t('signature.intro')}</Body>
      <SignaturePad strokes={strokes} onChange={draw} onSize={setPad} />
      <Button
        variant="secondary"
        label={t('signature.clear')}
        onPress={() => {
          draw([]);
        }}
      />
      <Field
        label={t('signature.name')}
        value={name}
        onChangeText={(typed) => {
          change((now) => ({ strokes: now.strokes, name: typed }));
        }}
        maxLength={120}
      />
      <PositionLine position={place.position} />
      <NotKept draft={draft} />
      {problem === undefined ? null : <Notice>{t(`signature.${problem}`)}</Notice>}
      <Button label={t('signature.accept')} pending={saving} onPress={accept} />
      {taken.length === 0 ? null : (
        <>
          <Heading>{t('signature.earlier')}</Heading>
          {taken.map((s) => (
            <Card key={s.recordedAt}>
              <Body>
                {t('signature.taken', {
                  name: s.signerName,
                  time: `${istDay(s.recordedAt)} ${istTime(s.recordedAt)}`,
                })}
              </Body>
              {/* F5: where the signature's picture stands. */}
              <PhotoState photoId={s.photoId} />
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}
