'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  Textarea,
  toast,
  Uploader,
  type UploadControls,
  type UploadResult,
} from '@shakti/ui';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type SyntheticEvent } from 'react';
import {
  cancelDispatch,
  deliverDispatch,
  departDispatch,
  readyDispatch,
  recordEwayBill,
} from '../../actions/dispatch';
import { dueFromLocal } from '../../screens/customers';
import { pickHref, type DispatchActions } from '../../screens/dispatch';
import { fileTypeKey, sizeParts } from '../../screens/files';
import { useSayError } from '../../i18n/use-error-words';
import type { UploadLimitView } from '../companies/branding-dialog';
import { useSendFile } from '../files/send-file';
import { useOpenFile } from '../files/use-open-file';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, type CommandFailure } from '../screens/use-command';
import { useKeptPlace } from './use-kept-place';

/** Q1's labels dialog, fetched when someone first prints a dispatch's labels. */
const LabelsDialog = dynamic(() =>
  import('../inventory/labels-dialog').then((m) => m.LabelsDialog),
);

type Open =
  'ready' | 'eway' | 'depart' | 'deliver' | 'cancel' | 'printLabels' | 'reprintLabels' | undefined;

/** The dispatch facts its dialogs need. */
export interface DispatchFacts {
  id: string;
  entityId: number;
  dispatchNo: number;
  vehicleNo: string | null;
  challanNo: string | null;
  /** The challan to open: the one marked cancelled once the dispatch is cancelled. */
  challanFileId: string | null;
  /** Whether the dispatch is cancelled, and whether its challan had been printed before that. */
  cancelled: boolean;
  printedBefore: boolean;
  arrivalFileId: string | null;
  /** Every picked line, for the one package Ready packs them in. */
  picked: { lineId: string; qty: string }[];
  /** The packages it was packed in, for their labels (INV-07). */
  packageIds: string[];
}

/** The input fields left out when empty, so the command keeps what the dispatch has. */
function optional(data: FormData, name: string): Record<string, string> {
  const value = formText(data, name);
  return value === '' ? {} : { [name]: value };
}

/**
 * What a person may do with the dispatch in its state (`dispatchActions()`): pick on the picking
 * screen, mark it ready (its challan numbered, packed in one package), record its e-way bill, send
 * it off, record its arrival with the photo of the material at the site, or cancel it with a
 * reason; print its packages' labels, and again with why; and open its challan once printed (a
 * cancelled dispatch's marked one, said to follow an earlier one where there was one) and its
 * arrival photo. Each command checks again; the
 * sheet reloads with what the dispatch now is.
 */
export function DispatchActionsBar({
  dispatch,
  allowed,
  photoLimit,
}: {
  dispatch: DispatchFacts;
  allowed: DispatchActions;
  photoLimit: UploadLimitView;
}) {
  const t = useTranslations('dispatch.actions');
  const labels = useTranslations('inventory.labels');
  const router = useRouter();
  const printButton = useRef<HTMLButtonElement>(null);
  const reprintButton = useRef<HTMLButtonElement>(null);
  const packages = dispatch.packageIds.length;
  const [open, setOpen] = useState<Open>();
  const file = useOpenFile();
  const { bar, acted } = useKeptPlace(dispatch);
  const close = () => {
    setOpen(undefined);
  };
  const done = (message: string) => {
    toast.success(message);
    acted();
    setOpen(undefined);
    router.refresh();
  };
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={bar}
        role="group"
        aria-label={t('bar', { number: dispatch.dispatchNo })}
        tabIndex={-1}
        className="flex flex-wrap gap-2"
      >
        {allowed.pick ? (
          <Button asChild>
            <Link href={pickHref(dispatch.id)}>{t('pick')}</Link>
          </Button>
        ) : null}
        {allowed.ready ? (
          <Button
            variant={allowed.pick ? 'secondary' : 'primary'}
            onClick={() => {
              setOpen('ready');
            }}
          >
            {t('markReady')}
          </Button>
        ) : null}
        {allowed.eway ? (
          <Button
            variant="secondary"
            onClick={() => {
              setOpen('eway');
            }}
          >
            {t('eway')}
          </Button>
        ) : null}
        {allowed.depart ? (
          <Button
            onClick={() => {
              setOpen('depart');
            }}
          >
            {t('depart')}
          </Button>
        ) : null}
        {allowed.deliver ? (
          <Button
            onClick={() => {
              setOpen('deliver');
            }}
          >
            {t('deliver')}
          </Button>
        ) : null}
        {dispatch.challanFileId === null ? null : (
          <Button
            variant="secondary"
            pending={file.opening}
            onClick={() => {
              if (dispatch.challanFileId !== null) file.open(dispatch.challanFileId);
            }}
          >
            {t('openChallan')}
          </Button>
        )}
        {allowed.labels && packages > 0 ? (
          <>
            <Button
              ref={printButton}
              variant="secondary"
              onClick={() => {
                setOpen('printLabels');
              }}
            >
              {labels('packages', { count: packages })}
            </Button>
            <Button
              ref={reprintButton}
              variant="secondary"
              onClick={() => {
                setOpen('reprintLabels');
              }}
            >
              {labels('packagesAgain', { count: packages })}
            </Button>
          </>
        ) : null}
        {dispatch.arrivalFileId === null ? null : (
          <Button
            variant="secondary"
            onClick={() => {
              if (dispatch.arrivalFileId !== null) file.open(dispatch.arrivalFileId);
            }}
          >
            {t('openPhoto')}
          </Button>
        )}
        {allowed.cancel ? (
          <Button
            variant="danger"
            onClick={() => {
              setOpen('cancel');
            }}
          >
            {t('cancel')}
          </Button>
        ) : null}
      </div>
      {dispatch.challanNo !== null && dispatch.challanFileId === null ? (
        <p className="text-text-muted text-sm" role="status">
          {t(dispatch.cancelled ? 'cancelledChallanPrinting' : 'challanPrinting', {
            number: dispatch.challanNo,
          })}
        </p>
      ) : null}
      {dispatch.printedBefore && dispatch.challanFileId !== null ? (
        <p className="text-text-muted text-sm">{t('challanPrintedBefore')}</p>
      ) : null}
      {file.failure === undefined ? null : <FailureMessage failure={file.failure} />}
      {open === 'ready' ? <ReadyDialog dispatch={dispatch} onClose={close} onDone={done} /> : null}
      {open === 'eway' ? <EwayDialog dispatch={dispatch} onClose={close} onDone={done} /> : null}
      {open === 'depart' ? (
        <DepartDialog dispatch={dispatch} onClose={close} onDone={done} />
      ) : null}
      {open === 'deliver' ? (
        <DeliverDialog dispatch={dispatch} limit={photoLimit} onClose={close} onDone={done} />
      ) : null}
      {open === 'cancel' ? (
        <CancelDialog dispatch={dispatch} onClose={close} onDone={done} />
      ) : null}
      {open === 'printLabels' ? (
        <LabelsDialog
          mode="print"
          entityId={dispatch.entityId}
          labelKind="package"
          ids={dispatch.packageIds}
          title={labels('printPackagesTitle', { number: dispatch.dispatchNo })}
          intro={labels('printPackagesIntro', { count: packages })}
          returnFocusTo={() => [printButton.current]}
          onClose={close}
        />
      ) : null}
      {open === 'reprintLabels' ? (
        <LabelsDialog
          mode="reprint"
          entityId={dispatch.entityId}
          labelKind="package"
          ids={dispatch.packageIds}
          title={labels('reprintPackagesTitle', { number: dispatch.dispatchNo })}
          intro={labels('reprintPackagesIntro', { count: packages })}
          returnFocusTo={() => [reprintButton.current]}
          onClose={close}
        />
      ) : null}
    </div>
  );
}

/**
 * A dialog with a form, its title, words, fields, failure and buttons (R2's dialogs too). It is
 * drawn when its button is pressed, and gives the keyboard back to that button when it closes.
 */
export function FormDialog({
  id,
  title,
  intro,
  confirm,
  danger = false,
  pending,
  failure,
  disabled = false,
  onSubmit,
  onClose,
  children,
}: {
  id: string;
  title: string;
  intro: string;
  confirm: string;
  danger?: boolean;
  pending: boolean;
  failure: CommandFailure | undefined;
  disabled?: boolean;
  onSubmit: (data: FormData) => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  const [opener] = useState(() => document.activeElement);
  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit(new FormData(e.currentTarget));
  }
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={common('close')}
        returnFocusTo={() => [opener instanceof HTMLElement ? opener : null]}
      >
        <form id={id} onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{intro}</DialogDescription>
          </DialogHeader>
          {children}
          {failure === undefined ? null : <FailureMessage failure={failure} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button
              type="submit"
              variant={danger ? 'danger' : 'primary'}
              pending={pending}
              disabled={disabled}
            >
              {confirm}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface DialogProps {
  dispatch: DispatchFacts;
  onClose: () => void;
  onDone: (message: string) => void;
}

/** The vehicle and its driver, each optional. */
function VehicleFields({ id, vehicleNo }: { id: string; vehicleNo: string | null }) {
  const t = useTranslations('dispatch.actions');
  return (
    <>
      <Field id={`${id}-vehicle`} label={t('vehicle')} helper={t('vehicleHelper')}>
        <Input name="vehicleNo" defaultValue={vehicleNo ?? ''} maxLength={20} autoComplete="off" />
      </Field>
      <Field id={`${id}-driver`} label={t('driverName')}>
        <Input name="driverName" maxLength={120} autoComplete="off" />
      </Field>
      <Field id={`${id}-phone`} label={t('driverPhone')}>
        <Input name="driverPhone" type="tel" inputMode="tel" maxLength={20} autoComplete="off" />
      </Field>
    </>
  );
}

function ReadyDialog({ dispatch, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const ready = useCommand(readyDispatch);
  return (
    <FormDialog
      id="dispatch-ready"
      title={t('readyTitle', { number: dispatch.dispatchNo })}
      intro={t('readyIntro')}
      confirm={t('readyConfirm')}
      pending={ready.pending}
      failure={ready.failure}
      onClose={onClose}
      onSubmit={(data) => {
        const weight = formText(data, 'weightKg');
        ready.run(
          {
            entityId: dispatch.entityId,
            dispatchId: dispatch.id,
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
      <Field id="dispatch-ready-weight" label={t('weight')} helper={t('weightHelper')}>
        <Input name="weightKg" inputMode="decimal" maxLength={10} autoComplete="off" />
      </Field>
      <VehicleFields id="dispatch-ready" vehicleNo={dispatch.vehicleNo} />
    </FormDialog>
  );
}

function EwayDialog({ dispatch, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const record = useCommand(recordEwayBill);
  return (
    <FormDialog
      id="dispatch-eway"
      title={t('ewayTitle', { number: dispatch.dispatchNo })}
      intro={t('ewayIntro')}
      confirm={t('ewayConfirm')}
      pending={record.pending}
      failure={record.failure}
      onClose={onClose}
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
      <Field id="dispatch-eway-from" label={t('validFrom')}>
        <Input name="validFrom" type="datetime-local" required />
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
    </FormDialog>
  );
}

function DepartDialog({ dispatch, onClose, onDone }: DialogProps) {
  const t = useTranslations('dispatch.actions');
  const depart = useCommand(departDispatch);
  return (
    <FormDialog
      id="dispatch-depart"
      title={t('departTitle', { number: dispatch.dispatchNo })}
      intro={t('departIntro')}
      confirm={t('departConfirm')}
      pending={depart.pending}
      failure={depart.failure}
      onClose={onClose}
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
      <VehicleFields id="dispatch-depart" vehicleNo={dispatch.vehicleNo} />
    </FormDialog>
  );
}

function DeliverDialog({
  dispatch,
  limit,
  onClose,
  onDone,
}: DialogProps & { limit: UploadLimitView }) {
  const t = useTranslations('dispatch.actions');
  const files = useTranslations('files');
  const sendFile = useSendFile();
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

function CancelDialog({ dispatch, onClose, onDone }: DialogProps) {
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
