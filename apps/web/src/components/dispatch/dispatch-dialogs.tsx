'use client';

import type { DispatchKind } from '@shakti/contracts';
import {
  Field,
  Input,
  Select,
  Textarea,
  Uploader,
  type ReturnFocusTo,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import {
  cancelDispatch,
  deliverDispatch,
  departDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../actions/dispatch';
import { dueFromLocal, localFromIso } from '../../screens/customers';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { useSayError } from '../../i18n/use-error-words';
import type { UploadLimitView } from '../companies/branding-dialog';
import { sendFile } from '../files/send-file';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { FormDialog } from './dispatch-actions';

/** The dispatch facts its forms need. */
export interface DispatchFacts {
  id: string;
  entityId: number;
  dispatchNo: number;
  kind: DispatchKind;
  vehicleNo: string | null;
  driverName: string | null;
  driverPhone: string | null;
  challanNo: string | null;
  /** Every picked line, for the one package Ready packs them in. */
  picked: { lineId: string; qty: string }[];
  /** What is not picked of each line, its quantity in words too, for the question before Ready. */
  left: { lineId: string; qty: string; item: string; words: string }[];
}

interface DialogProps {
  dispatch: DispatchFacts;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** The input fields left out when empty, so the command keeps what the dispatch has. */
function optional(data: FormData, name: string): Record<string, string> {
  const value = formText(data, name);
  return value === '' ? {} : { [name]: value };
}

/** The vehicle and its driver, each optional. */
function VehicleFields({ id, dispatch }: { id: string; dispatch: DispatchFacts }) {
  const t = useTranslations('dispatch.actions');
  return (
    <>
      <Field id={`${id}-vehicle`} label={t('vehicle')} helper={t('vehicleHelper')}>
        <Input
          name="vehicleNo"
          defaultValue={dispatch.vehicleNo ?? ''}
          maxLength={20}
          autoComplete="off"
        />
      </Field>
      <Field id={`${id}-driver`} label={t('driverName')}>
        <Input
          name="driverName"
          defaultValue={dispatch.driverName ?? ''}
          maxLength={120}
          autoComplete="off"
        />
      </Field>
      <Field id={`${id}-phone`} label={t('driverPhone')}>
        <Input
          name="driverPhone"
          type="tel"
          inputMode="tel"
          defaultValue={dispatch.driverPhone ?? ''}
          maxLength={20}
          autoComplete="off"
        />
      </Field>
    </>
  );
}

/**
 * Marks a dispatch ready. One that is not picked whole asks first: it names what does not leave,
 * and sends exactly that, so a slip never prints a challan for a part (W21).
 */
export function ReadyDialog({ dispatch: now, returnFocusTo, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const ready = useCommand(readyDispatch);
  // As the question was read, whatever the page is read again beneath it.
  const [dispatch] = useState(now);
  const { left } = dispatch;
  const inPart = left.length > 0;
  return (
    <FormDialog
      id="dispatch-ready"
      title={t(inPart ? 'readyPartTitle' : 'readyTitle', { number: dispatch.dispatchNo })}
      intro={t('readyIntro')}
      confirm={t(inPart ? 'readyPartConfirm' : 'readyConfirm')}
      pending={ready.pending}
      failure={ready.failure}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      onSubmit={(data) => {
        const weight = formText(data, 'weightKg');
        ready.run(
          {
            entityId: dispatch.entityId,
            dispatchId: dispatch.id,
            without: left.map(({ lineId, qty }) => ({ lineId, qty })),
            packages:
              dispatch.picked.length === 0
                ? []
                : [{ ...(weight === '' ? {} : { weightKg: weight }), lines: dispatch.picked }],
            ...optional(data, 'vehicleNo'),
            ...optional(data, 'driverName'),
            ...optional(data, 'driverPhone'),
          },
          (answer) => {
            onDone(t('readied', { number: answer.challanNo ?? '' }));
          },
        );
      }}
    >
      {inPart ? (
        <div className="border-border flex flex-col gap-2 rounded-lg border p-4">
          <h3 id="dispatch-ready-left" className="font-semibold">
            {t('readyPartLeft')}
          </h3>
          <ul
            aria-labelledby="dispatch-ready-left"
            className="flex max-h-60 flex-col gap-1 overflow-y-auto"
          >
            {left.map((line) => (
              <li key={line.lineId} className="flex justify-between gap-4">
                <span className="min-w-0 break-words">{line.item}</span>
                <span className="shrink-0 tabular-nums">{line.words}</span>
              </li>
            ))}
          </ul>
          {dispatch.kind === 'transfer' ? null : (
            <p className="text-text-muted text-body-dense">{t('readyPartStays')}</p>
          )}
        </div>
      ) : null}
      <Field id="dispatch-ready-weight" label={t('weight')} helper={t('weightHelper')}>
        <Input name="weightKg" inputMode="decimal" maxLength={10} autoComplete="off" />
      </Field>
      <VehicleFields id="dispatch-ready" dispatch={dispatch} />
    </FormDialog>
  );
}

export function EwayDialog({ dispatch, returnFocusTo, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const record = useCommand(recordEwayBill);
  // Most bills start when they are made; the box under the fold changes it.
  const [now] = useState(() => localFromIso(new Date().toISOString()));
  return (
    <FormDialog
      id="dispatch-eway"
      title={t('ewayTitle', { number: dispatch.dispatchNo })}
      intro={t('ewayIntro')}
      confirm={t('ewayConfirm')}
      pending={record.pending}
      failure={record.failure}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      onSubmit={(data) => {
        record.run(
          {
            entityId: dispatch.entityId,
            dispatchId: dispatch.id,
            ewbNo: formText(data, 'ewbNo'),
            validFrom: dueFromLocal(formText(data, 'validFrom')) ?? '',
            validUntil: dueFromLocal(formText(data, 'validUntil')) ?? '',
            ...optional(data, 'vehicleNo'),
            linkedRefType: formText(data, 'linkedRefType'),
            linkedRef: formText(data, 'linkedRef'),
          },
          () => {
            onDone(t('ewayRecorded'));
          },
        );
      }}
    >
      <Field id="dispatch-eway-number" label={t('ewbNo')} helper={t('ewbNoHelper')}>
        <Input name="ewbNo" inputMode="numeric" maxLength={20} required autoComplete="off" />
      </Field>
      <Field id="dispatch-eway-until" label={t('validUntil')}>
        <Input name="validUntil" type="datetime-local" required />
      </Field>
      <Field id="dispatch-eway-vehicle" label={t('vehicle')} helper={t('ewayVehicleHelper')}>
        <Input
          name="vehicleNo"
          defaultValue={dispatch.vehicleNo ?? ''}
          maxLength={20}
          autoComplete="off"
        />
      </Field>
      <Fold
        title={t('ewayLink')}
        open={dispatch.challanNo === null || record.failure !== undefined}
      >
        <div className="flex flex-col gap-4 pt-2">
          <Field id="dispatch-eway-from" label={t('validFrom')}>
            <Input name="validFrom" type="datetime-local" defaultValue={now} required />
          </Field>
          <Field id="dispatch-eway-ref-type" label={t('linkedRefType')}>
            <Select name="linkedRefType" defaultValue="challan">
              <option value="challan">{t('refTypes.challan')}</option>
              <option value="invoice">{t('refTypes.invoice')}</option>
            </Select>
          </Field>
          <Field id="dispatch-eway-ref" label={t('linkedRef')}>
            <Input
              name="linkedRef"
              defaultValue={dispatch.challanNo ?? ''}
              maxLength={60}
              required
              autoComplete="off"
            />
          </Field>
        </div>
      </Fold>
    </FormDialog>
  );
}

export function DepartDialog({ dispatch, returnFocusTo, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const depart = useCommand(departDispatch);
  return (
    <FormDialog
      id="dispatch-depart"
      title={t('departTitle', { number: dispatch.dispatchNo })}
      intro={dispatch.kind === 'delivery' ? t('departIntroTold') : t('departIntro')}
      confirm={t('departConfirm')}
      pending={depart.pending}
      failure={depart.failure}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      onSubmit={(data) => {
        depart.run(
          {
            entityId: dispatch.entityId,
            dispatchId: dispatch.id,
            ...optional(data, 'vehicleNo'),
            ...optional(data, 'driverName'),
            ...optional(data, 'driverPhone'),
          },
          () => {
            onDone(t('departed', { number: dispatch.dispatchNo }));
          },
        );
      }}
    >
      <VehicleFields id="dispatch-depart" dispatch={dispatch} />
    </FormDialog>
  );
}

export function DeliverDialog({
  dispatch,
  limit,
  returnFocusTo,
  onClose,
  onDone,
}: DialogProps & { limit: UploadLimitView }) {
  const t = useTranslations('dispatch.actions');
  const files = useTranslations('files');
  const sayError = useSayError();
  const deliver = useCommand(deliverDispatch);
  const [photo, setPhoto] = useState<string | undefined>();
  const [uploading, setUploading] = useState(false);
  const recorded = useRef<string | undefined>(undefined);
  const types = new Intl.ListFormat('en-IN', { type: 'disjunction' }).format(
    limit.contentTypes.flatMap((type) => {
      const key = fileTypeKey(type);
      return key === undefined ? [] : [files(`shortTypes.${key}`)];
    }),
  );
  const size = sizeParts(limit.maxBytes);
  const sizeText = files(`size.${size.unit}`, { value: size.value });

  async function upload(file: File, controls: UploadControls): Promise<UploadResult> {
    recorded.current = undefined;
    setPhoto(undefined);
    setUploading(true);
    let result: UploadResult | undefined;
    try {
      result = await sendFile(
        file,
        { entityId: dispatch.entityId, purpose: 'arrival_photo' },
        controls,
        {
          checking: files('uploader.checking'),
          checkingLong: t('photoCheckingLong'),
          ready: t('photoReady'),
          failed: files('uploader.failed'),
          error: sayError,
        },
        (fileId) => {
          recorded.current = fileId;
        },
      );
      return result;
    } finally {
      const kept = !controls.signal.aborted && result !== undefined && result.status !== 'failed';
      setPhoto(kept ? recorded.current : undefined);
      setUploading(false);
    }
  }

  return (
    <FormDialog
      id="dispatch-deliver"
      title={t('deliverTitle', { number: dispatch.dispatchNo })}
      intro={t('deliverIntro')}
      confirm={t('deliverConfirm')}
      pending={deliver.pending || uploading}
      failure={deliver.failure}
      disabled={photo === undefined && !uploading}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      onSubmit={() => {
        if (photo === undefined) return;
        deliver.run(
          { entityId: dispatch.entityId, dispatchId: dispatch.id, arrivalPhotoFileId: photo },
          () => {
            onDone(t('delivered', { number: dispatch.dispatchNo }));
          },
        );
      }}
    >
      <Uploader
        id={`arrival-photo-${dispatch.id}`}
        label={t('photo')}
        hint={`${t('photoHelper')} ${files('uploader.limits', { types, size: sizeText })}`}
        accept={limit.contentTypes}
        maxBytes={limit.maxBytes}
        text={{
          choose: files('uploader.choose'),
          drop: files('uploader.drop'),
          cancel: files('uploader.cancel'),
          retry: files('uploader.retry'),
          started: files('uploader.started'),
          halfway: files('uploader.halfway'),
          cancelled: files('uploader.cancelled'),
          failed: files('uploader.failed'),
          wrongType: files('uploader.wrongType', { types }),
          tooLarge: files('uploader.tooLarge', { size: sizeText }),
          empty: files('uploader.empty'),
        }}
        upload={upload}
      />
    </FormDialog>
  );
}

export function CancelDialog({ dispatch, returnFocusTo, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const cancel = useCommand(cancelDispatch);
  return (
    <FormDialog
      id="dispatch-cancel"
      title={t('cancelTitle', { number: dispatch.dispatchNo })}
      intro={t('cancelIntro')}
      confirm={t('cancelConfirm')}
      danger
      pending={cancel.pending}
      failure={cancel.failure}
      onClose={onClose}
      returnFocusTo={returnFocusTo}
      onSubmit={(data) => {
        cancel.run(
          {
            entityId: dispatch.entityId,
            dispatchId: dispatch.id,
            reason: formText(data, 'reason'),
          },
          () => {
            onDone(t('cancelled', { number: dispatch.dispatchNo }));
          },
        );
      }}
    >
      <Field id="dispatch-cancel-reason" label={t('reason')}>
        <Textarea name="reason" required maxLength={300} rows={3} />
      </Field>
    </FormDialog>
  );
}
