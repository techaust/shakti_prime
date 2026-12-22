import { useState } from 'react';
import { deviceCapture, type Capture } from '../capture/device';
import { usePosition } from '../capture/position';
import { Body, Button, Notice, Screen } from '../components/ui';
import { t, type MessageKey } from '../i18n';
import { PhotoState } from '../uploads/photo-state';
import { useSyncEngine } from '../sync/sync-context';
import { recordArrival } from './job-actions';
import { istDay, istTime, useJobRecords, waitingFor } from './job-records';
import { Card, JobLine, PositionLine } from './parts';

/** A quantity as people read it: `2.000` → `2`, `1.500` → `1.5`. */
const plain = (qty: string) => String(Number(qty));

interface MaterialProps {
  projectId: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * The material of a job (docs/03-roadmap-appendix/phase4.md §8.4, §14): each delivery for the job
 * that has left the store, with its challan, vehicle and driver's name, and what was sent on it with
 * the serial numbers, never a value or a cost. For a delivery on the way, Record arrival takes the
 * photo of the material at the site (`inventory.dispatch.arrive`); it works offline. Each job has
 * a screen of its own (the router keeps this one for every job), so a camera left open for one
 * job's delivery never records it under another.
 */
export function MaterialScreen(props: MaterialProps) {
  return <JobMaterial key={props.projectId} {...props} />;
}

function JobMaterial({ projectId, onBack, capture = deviceCapture }: MaterialProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, undefined, version);
  const [camera, setCamera] = useState<string | undefined>(undefined);
  const place = usePosition(capture);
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
            const at = capture.now().toISOString();
            await recordArrival(engine, {
              entityId: project.entityId,
              projectId,
              dispatchId,
              photo,
              position: await place.here(),
              at,
            });
            setCamera(undefined);
            setVersion((v) => v + 1);
          }}
          onCancel={() => {
            setCamera(undefined);
          }}
        />
      </Screen>
    );
  }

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
            {d.state === 'in_transit' && !waiting && project?.state === 'active' ? (
              <Button
                label={t('material.recordArrival')}
                onPress={() => {
                  place.locate();
                  setCamera(d.id);
                }}
              />
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
