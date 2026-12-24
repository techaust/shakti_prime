import { useState } from 'react';
import { Text, View } from 'react-native';
import { deviceCapture, type Capture } from '../capture/device';
import type { ArrivalDraft } from '../capture/draft-kinds';
import { useDraft } from '../capture/drafts';
import { NotKept } from '../capture/not-kept';
import { usePosition } from '../capture/position';
import {
  Actions,
  Body,
  Button,
  Fact,
  Facts,
  Notice,
  Rows,
  Section,
  StateLabel,
} from '../components/ui';
import { whenOf, whole } from '../dates';
import { t, type MessageKey } from '../i18n';
import { useSyncEngine } from '../sync/sync-context';
import { PhotoTiles } from '../uploads/photo-tiles';
import { useRemovePhoto } from '../uploads/remove-photo';
import { keepFieldPhoto, recordArrival } from './job-actions';
import { arrivalState, useJobRecords, type JobRecords } from './job-records';
import { deliveryName, jobName } from './names';
import { onTheWay } from './next-work';
import { WorkPage } from './work-page';

type Delivery = JobRecords['material'][number];

/** A quantity as people read it: `2.000` → `2`, `1.500` → `1.5`. */
const plain = (qty: string) => String(Number(qty));

const NOTHING_TAKEN: ArrivalDraft = {};

interface MaterialProps {
  projectId: string;
  onBack: () => void;
  capture?: Capture;
}

/**
 * The material of a job (docs/03-roadmap-appendix/phase4.md §8.4, §14): each delivery for the job
 * that has left the store, those on the way first, with its challan, vehicle and driver's name, and
 * what was sent on it with the serial numbers, never a value or a cost. An arrival takes two
 * presses, so that nothing is recorded as arrived without the person's own word: the photo of the
 * material at the site, kept for the delivery, then the record with it
 * (`inventory.dispatch.arrive`); between them a photo of the wrong delivery can still be removed.
 * It works offline. Each job has a screen of its own (the router keeps this one for every job), so
 * a camera left open for one job's delivery never records it under another.
 */
export function MaterialScreen(props: MaterialProps) {
  return <JobMaterial key={props.projectId} {...props} />;
}

function JobMaterial({ projectId, onBack, capture = deviceCapture }: MaterialProps) {
  const engine = useSyncEngine();
  const [version, setVersion] = useState(0);
  const records = useJobRecords(engine, version);
  const [camera, setCamera] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState<string | undefined>(undefined);
  const [full, setFull] = useState(false);
  const draft = useDraft(engine, 'arrival', projectId, NOTHING_TAKEN);
  const place = usePosition(engine, capture);
  const removing = useRemovePhoto();
  const project = records.projects.find((p) => p.id === projectId);
  const coming = project === undefined ? [] : onTheWay(records, project);
  const deliveries = [
    ...coming,
    ...records.material
      .filter((m) => m.projectId === projectId && !coming.some((d) => d.id === m.id))
      .sort((a, b) => b.dispatchNo - a.dispatchNo),
  ];

  // The job left the phone with the camera open: given back, it does not open by itself.
  if (camera !== undefined && project === undefined) setCamera(undefined);
  if (camera !== undefined && project !== undefined) {
    const dispatchId = camera;
    return (
      <capture.Camera
        facing="back"
        onTaken={async (photo, replaces) => {
          const photoId = await keepFieldPhoto(engine, {
            purpose: 'arrival_photo',
            entityId: project.entityId,
            photo,
            position: place.here,
            at: capture.now().toISOString(),
          });
          draft.change((now) => ({ ...now, [dispatchId]: photoId }));
          if (replaces !== undefined) await engine.removePhoto(replaces);
          return photoId;
        }}
        onCancel={() => {
          setCamera(undefined);
        }}
        page={{
          title: t('material.camera'),
          who: jobName(project),
          note: t('material.cameraHint'),
          place: place.position,
          onUse: () => {
            setCamera(undefined);
          },
        }}
      />
    );
  }

  /** The delivery's photo is no longer waiting: its arrival is recorded, or it was removed. */
  const settled = (dispatchId: string) => {
    draft.change((now) =>
      Object.fromEntries(Object.entries(now).filter(([id]) => id !== dispatchId)),
    );
  };
  const record = (entityId: number, dispatchId: string, photoId: string) => {
    setSaving(dispatchId);
    void recordArrival(engine, { entityId, projectId, dispatchId, photoId })
      .then(
        () => {
          settled(dispatchId);
          setFull(false);
          setVersion((v) => v + 1);
        },
        () => {
          setFull(true);
        },
      )
      .finally(() => {
        setSaving(undefined);
      });
  };
  /** The delivery's next press: its photo, then the record of its arrival with it. */
  const press = (delivery: Delivery, main: boolean) => {
    if (project === undefined || !draft.ready) return undefined;
    const taken = draft.value[delivery.id];
    const variant = main ? 'primary' : 'secondary';
    const number = delivery.dispatchNo;
    return taken === undefined ? (
      <Button
        variant={variant}
        icon="photo"
        label={t('material.photograph')}
        name={t('material.photographNamed', { number })}
        onPress={() => {
          place.locate();
          setCamera(delivery.id);
        }}
      />
    ) : (
      <Button
        variant={variant}
        label={t('material.recordArrival')}
        name={t('material.recordNamed', { number })}
        pending={saving === delivery.id}
        onPress={() => {
          record(project.entityId, delivery.id, taken);
        }}
      />
    );
  };

  const [first] = coming;
  const recorded = records.waiting.some(
    (w) => w.name === 'inventory.dispatch.arrive' && w.input.projectId === projectId,
  );
  const main =
    first !== undefined ? (
      press(first, true)
    ) : recorded ? (
      <Button variant="secondary" label={t('jobs.backToJob')} onPress={onBack} />
    ) : undefined;

  return (
    <WorkPage
      title={t('material.title')}
      project={project}
      records={records}
      ready={draft.ready}
      nothing={
        deliveries.length === 0
          ? { title: t('material.none'), detail: t('material.noneWhy') }
          : undefined
      }
      onBack={onBack}
      actions={main === undefined ? undefined : <Actions main={main} />}
    >
      <NotKept draft={draft} />
      {full ? <Notice>{t('drafts.notDone')}</Notice> : null}
      {deliveries.map((d) => {
        const { arrival, canRecord } = arrivalState(records, project, d);
        const taken = draft.value[d.id];
        const photo = canRecord ? taken : arrival?.photos[0];
        return (
          <Section key={d.id} title={deliveryName(d)}>
            <View className="flex-row">
              {d.state === 'delivered' || arrival !== undefined ? (
                <StateLabel tone="success" icon="done">
                  {t('material.delivered')}
                </StateLabel>
              ) : (
                <StateLabel tone="info" icon="dispatch">
                  {t('material.inTransit')}
                </StateLabel>
              )}
            </View>
            {arrival !== undefined ? (
              <Body muted>{t('material.arrivalWaiting')}</Body>
            ) : d.state !== 'delivered' && !canRecord ? (
              <Body muted>{t('material.held')}</Body>
            ) : null}
            {photo === undefined ? null : (
              <>
                {canRecord ? <Body>{t('material.photoTaken')}</Body> : null}
                <PhotoTiles
                  photos={[
                    {
                      photoId: photo,
                      name: t('material.photoOf'),
                      onRemove: canRecord
                        ? () => {
                            removing.ask(() => {
                              settled(d.id);
                              void engine.removePhoto(photo);
                            });
                          }
                        : undefined,
                    },
                  ]}
                  now={capture.now()}
                />
              </>
            )}
            <Facts>
              {d.challanNo === null ? null : (
                <Fact label={t('material.challanLabel')}>{whole(d.challanNo)}</Fact>
              )}
              {d.departedAt === null ? null : (
                <Fact label={t('material.leftLabel')}>{whenOf(d.departedAt, capture.now())}</Fact>
              )}
              {d.vehicleNo === null ? null : (
                <Fact label={t('material.vehicleLabel')}>{d.vehicleNo}</Fact>
              )}
              {d.driverName === null ? null : (
                <Fact label={t('material.driverLabel')}>{d.driverName}</Fact>
              )}
            </Facts>
            <Rows label={t('material.onIt')}>
              {d.lines.map((line) => (
                <Line key={line.itemId} line={line} />
              ))}
            </Rows>
            {canRecord && d.id !== first?.id ? press(d, false) : null}
          </Section>
        );
      })}
      {removing.question}
    </WorkPage>
  );
}

/** One thing on a delivery: its name, how much of it, and its serial numbers. */
function Line({ line }: { line: Delivery['lines'][number] }) {
  return (
    <View accessible className="gap-1 border-b border-border py-3">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-4">
        <Text className="shrink text-body-phone font-medium text-text">{line.name}</Text>
        <Text className="text-body-phone text-text">
          {t('material.quantity', {
            qty: plain(line.qty),
            unit: t(`material.units.${line.unit}` as MessageKey),
          })}
        </Text>
      </View>
      {line.serialNos.length === 0 ? null : (
        <Text className="text-body-dense text-text-muted">
          {t('material.serials', { serials: line.serialNos.join(', ') })}
        </Text>
      )}
    </View>
  );
}
