import { useState } from 'react';
import { deviceCapture, type Capture } from '../capture/device';
import { useDraft } from '../capture/drafts';
import { usePosition } from '../capture/position';
import { Body, Button, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { useSyncEngine } from '../sync/sync-context';
import { keepFieldPhoto, recordArrival } from './job-actions';
import { istDay, istTime, useJobRecords, waitingFor } from './job-records';
import { Card, JobLine, PositionLine } from './parts';

/** A quantity as people read it: `2.000` → `2`, `1.500` → `1.5`. */
const plain = (qty: string) => String(Number(qty));

/** The photos taken of deliveries not recorded as arrived yet, by delivery: the local ids. */
export type ArrivalDraft = Record<string, string>;
const NOTHING_TAKEN: ArrivalDraft = {};

interface MaterialProps {
  projectId: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * The material of a job (docs/03-roadmap-appendix/phase4.md §8.4, §14): each delivery for the job
 * that has left the store, with its challan, vehicle and driver's name, and what was sent on it with
 * the serial numbers, never a value or a cost. For a delivery on the way, Record arrival takes the
 * photo of the material at the site, which is kept for the delivery; pressed again, it records the
 * arrival with it (`inventory.dispatch.arrive`), so a photo of the wrong delivery can still be
 * removed. It works offline. Each job has a screen of its own (the router keeps this one for every
 * job), so a camera left open for one job's delivery never records it under another.
 */
export function MaterialScreen(props: MaterialProps) {
  return <JobMaterial key={props.projectId} {...props} />;
}

function JobMaterial({ projectId, onBack, capture = deviceCapture }: MaterialProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const [camera, setCamera] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const draft = useDraft(engine, 'arrival', projectId, NOTHING_TAKEN);
  const place = usePosition(engine, capture);
  const project = records.projects.find((p) => p.id === projectId);
  const deliveries = records.material
    .filter((m) => m.projectId === projectId)
    .sort((a, b) => a.dispatchNo - b.dispatchNo);

  if (camera !== undefined && project !== undefined) {
    const dispatchId = camera;
    return (
      <Screen title={t('material.title')}>
        <JobLine project={project} />
        <Body>{t('material.arrivalIntro')}</Body>
        <PositionLine position={place.position} />
        <capture.Camera
          facing="back"
          onTaken={async (photo) => {
            const photoId = await keepFieldPhoto(engine, {
              purpose: 'arrival_photo',
              entityId: project.entityId,
              photo,
              position: place.here,
              at: capture.now().toISOString(),
            });
            draft.change((now) => ({ ...now, [dispatchId]: photoId }));
            setCamera(undefined);
          }}
          onCancel={() => {
            setCamera(undefined);
          }}
        />
      </Screen>
    );
  }

  /** The delivery's photo is no longer waiting: its arrival is recorded, or it was removed. */
  const settled = (dispatchId: string) => {
    draft.change((now) =>
      Object.fromEntries(Object.entries(now).filter(([id]) => id !== dispatchId)),
    );
  };
  const record = (entityId: number, dispatchId: string, photoId: string) => {
    setSaving(true);
    void recordArrival(engine, { entityId, projectId, dispatchId, photoId })
      .then(() => {
        settled(dispatchId);
        setVersion((v) => v + 1);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  return (
    <Screen title={t('material.title')}>
      <JobLine project={project} />
      <Button variant="secondary" label={t('jobs.back')} onPress={onBack} />
      <Body muted>{t('material.intro')}</Body>
      {deliveries.length === 0 ? <Body>{t('material.none')}</Body> : null}
      {deliveries.map((d) => {
        const arrival = waitingFor(
          records,
          'inventory.dispatch.arrive',
          (w) => w.recordId === d.id,
        )[0];
        const waiting = arrival !== undefined;
        const taken = draft.value[d.id];
        return (
          <Card key={d.id}>
            <Body>
              {d.challanNo === null
                ? t('material.noChallan', { number: d.dispatchNo })
                : t('material.challan', { number: d.challanNo })}
            </Body>
            <Body muted>
              {d.state === 'delivered' ? t('material.delivered') : t('material.inTransit')}
            </Body>
            {d.departedAt === null ? null : (
              <Body muted>
                {t('material.left', {
                  time: `${istDay(d.departedAt)} ${istTime(d.departedAt)}`,
                })}
              </Body>
            )}
            {d.vehicleNo === null ? null : (
              <Body muted>{t('material.vehicle', { number: d.vehicleNo })}</Body>
            )}
            {d.driverName === null ? null : (
              <Body muted>{t('material.driver', { name: d.driverName })}</Body>
            )}
            {d.lines.map((line) => (
              <Body key={line.itemId}>
                {t('material.line', {
                  name: line.name,
                  qty: plain(line.qty),
                  unit: t(`material.units.${line.unit}` as MessageKey),
                })}
                {line.serialNos.length === 0
                  ? ''
                  : `\n${t('material.serials', { serials: line.serialNos.join(', ') })}`}
              </Body>
            ))}
            {waiting ? <Notice tone="info">{t('material.arrivalWaiting')}</Notice> : null}
            {/* F5: where the arrival photo stands. */}
            {arrival?.photos[0] === undefined ? null : <PhotoState photoId={arrival.photos[0]} />}
            {d.state !== 'in_transit' ||
            waiting ||
            project?.state !== 'active' ||
            !draft.ready ? null : taken === undefined ? (
              <Button
                label={t('material.recordArrival')}
                onPress={() => {
                  place.locate();
                  setCamera(d.id);
                }}
              />
            ) : (
              <>
                <Notice tone="info">{t('material.photoTaken')}</Notice>
                <PhotoState photoId={taken} />
                <Button
                  label={t('material.recordArrival')}
                  pending={saving}
                  onPress={() => {
                    record(project.entityId, d.id, taken);
                  }}
                />
                <Button
                  variant="secondary"
                  label={t('photos.remove')}
                  pending={saving}
                  onPress={() => {
                    settled(d.id);
                    void engine.removePhoto(taken);
                  }}
                />
              </>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
