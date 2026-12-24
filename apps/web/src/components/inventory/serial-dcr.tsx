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
  Textarea,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SyntheticEvent } from 'react';
import { setSerialDcrCertificate } from '../../actions/dispatch-gates';
import { DCR_CERTIFICATE_NO_MAX } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** A panel serial the certificate number may be recorded on. */
export interface CertificateSerial {
  id: string;
  serialNo: string;
}

/**
 * Record a DCR certificate number (J8, `inventory.serial.dcr_certificate.set`): one number, with
 * a reason, for the serials chosen, every listed one chosen at first. The button opens the form;
 * the page reloads with what the serials now carry.
 */
export function RecordCertificateButton({
  entityId,
  serials,
  label,
  current = null,
}: {
  entityId: number;
  serials: readonly CertificateSerial[];
  label: string;
  /** The number one serial already carries, offered to change. */
  current?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        onClick={() => {
          setOpen(true);
        }}
      >
        {label}
      </Button>
      {open ? (
        <CertificateDialog
          entityId={entityId}
          serials={serials}
          current={current}
          returnFocusTo={() => [button.current]}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

export function CertificateDialog({
  entityId,
  serials,
  current,
  returnFocusTo,
  onClose,
}: {
  entityId: number;
  serials: readonly CertificateSerial[];
  current: string | null;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
}) {
  const t = useTranslations('dispatch.gates.certificate');
  const common = useTranslations('common');
  const router = useRouter();
  const record = useCommand(setSerialDcrCertificate);
  const [chosen, setChosen] = useState<string[]>(() => serials.map((s) => s.id));
  const many = serials.length > 1;

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    record.run(
      {
        entityId,
        serialIds: chosen,
        certificateNo: formText(data, 'certificateNo'),
        reason: formText(data, 'reason'),
      },
      (answer) => {
        toast.success(t('recorded', { count: answer.changed.length }));
        onClose();
        router.refresh();
      },
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form id="dcr-certificate" onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          {many ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">{t('serials')}</legend>
              <div className="flex max-h-64 flex-col gap-1 overflow-y-auto">
                {serials.map((s) => (
                  <label key={s.id} className="flex items-center gap-2 font-mono text-sm">
                    <input
                      type="checkbox"
                      className="accent-accent size-4"
                      checked={chosen.includes(s.id)}
                      onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setChosen((now) => (on ? [...now, s.id] : now.filter((id) => id !== s.id)));
                      }}
                    />
                    {s.serialNo}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <p className="text-sm">{t('oneSerial', { serial: serials[0]?.serialNo ?? '' })}</p>
          )}
          <Field id="dcr-certificate-number" label={t('number')} helper={t('numberHelper')}>
            <Input
              name="certificateNo"
              defaultValue={current ?? ''}
              maxLength={DCR_CERTIFICATE_NO_MAX}
              required
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
            />
          </Field>
          <Field id="dcr-certificate-reason" label={t('reason')} helper={t('reasonHelper')}>
            <Textarea name="reason" required maxLength={300} rows={2} />
          </Field>
          {record.failure === undefined ? null : <FailureMessage failure={record.failure} />}
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button type="submit" pending={record.pending} disabled={chosen.length === 0}>
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
