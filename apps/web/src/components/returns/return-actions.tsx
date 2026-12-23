'use client';

import type { ReturnLineDto } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cancelReturn, disposeReturn, receiveReturn, sendReturn } from '../../actions/returns';
import { dueFromLocal } from '../../screens/customers';
import { plainQty } from '../../screens/dispatch';
import { typedQty, undecided, type ReturnActions } from '../../screens/returns';
import { FormDialog } from '../dispatch/dispatch-actions';
import { useKeptPlace } from '../dispatch/use-kept-place';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/** The return facts its dialogs need. */
export interface ReturnFacts {
  id: string;
  entityId: number;
  returnNo: number;
  kind: 'customer' | 'supplier';
  lines: ReturnLineDto[];
  storageBins: { id: string; code: string }[];
}

type Open = 'receive' | 'send' | 'cancel' | { decide: string } | undefined;

/**
 * What a person may do with the return in its state (`returnActions()`): receive a customer's goods
 * into the hub's quarantine bin, decide each received line (to a storage bin, to leftover stock, or
 * written off with why), send a supplier return (above the e-way bill threshold with its e-way bill
 * and vehicle), or cancel a draft with why. Each command checks again; the sheet reloads.
 */
export function ReturnActionsBar({ ret, allowed }: { ret: ReturnFacts; allowed: ReturnActions }) {
  const t = useTranslations('returns.actions');
  const router = useRouter();
  const [open, setOpen] = useState<Open>();
  const place = useKeptPlace(ret);
  const close = () => {
    setOpen(undefined);
  };
  const done = (message: string) => {
    toast.success(message);
    place.acted();
    setOpen(undefined);
    router.refresh();
  };
  const openLines = ret.lines.filter((l) => undecided(l) > 0);
  const deciding =
    typeof open === 'object' ? ret.lines.find((l) => l.id === open.decide) : undefined;
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={place.bar}
        role="group"
        aria-label={t('bar', { number: ret.returnNo })}
        tabIndex={-1}
        className="flex flex-wrap gap-2"
      >
        {allowed.receive ? (
          <Button
            onClick={() => {
              setOpen('receive');
            }}
          >
            {t('receive')}
          </Button>
        ) : null}
        {allowed.send ? (
          <Button
            onClick={() => {
              setOpen('send');
            }}
          >
            {t('send')}
          </Button>
        ) : null}
        {allowed.dispose
          ? openLines.map((l) => (
              <Button
                key={l.id}
                variant="secondary"
                onClick={() => {
                  setOpen({ decide: l.id });
                }}
              >
                {t('decide', { item: l.itemName })}
              </Button>
            ))
          : null}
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
      {open === 'receive' ? <ReceiveDialog ret={ret} onClose={close} onDone={done} /> : null}
      {open === 'send' ? <SendDialog ret={ret} onClose={close} onDone={done} /> : null}
      {open === 'cancel' ? <CancelDialog ret={ret} onClose={close} onDone={done} /> : null}
      {deciding === undefined ? null : (
        <DecideDialog ret={ret} line={deciding} onClose={close} onDone={done} />
      )}
    </div>
  );
}

interface DialogProps {
  ret: ReturnFacts;
  onClose: () => void;
  onDone: (message: string) => void;
}

function ReceiveDialog({ ret, onClose, onDone }: DialogProps) {
  const t = useTranslations('returns.actions');
  const receive = useCommand(receiveReturn);
  return (
    <FormDialog
      id="return-receive"
      title={t('receiveTitle', { number: ret.returnNo })}
      intro={t('receiveIntro')}
      confirm={t('receiveConfirm')}
      pending={receive.pending}
      failure={receive.failure}
      onClose={onClose}
      onSubmit={() => {
        receive.run({ entityId: ret.entityId, returnId: ret.id }, () => {
          onDone(t('received', { number: ret.returnNo }));
        });
      }}
    >
      {null}
    </FormDialog>
  );
}

function SendDialog({ ret, onClose, onDone }: DialogProps) {
  const t = useTranslations('returns.actions');
  const send = useCommand(sendReturn);
  return (
    <FormDialog
      id="return-send"
      title={t('sendTitle', { number: ret.returnNo })}
      intro={t('sendIntro')}
      confirm={t('sendConfirm')}
      pending={send.pending}
      failure={send.failure}
      onClose={onClose}
      onSubmit={(data) => {
        const ewbNo = formText(data, 'ewbNo');
        const vehicleNo = formText(data, 'vehicleNo');
        const until = dueFromLocal(formText(data, 'ewbValidUntil'));
        send.run(
          {
            entityId: ret.entityId,
            returnId: ret.id,
            ...(vehicleNo === '' ? {} : { vehicleNo }),
            ...(ewbNo === '' ? {} : { ewbNo, ewbValidUntil: until ?? '' }),
          },
          () => {
            onDone(t('sent', { number: ret.returnNo }));
          },
        );
      }}
    >
      <Field id="return-send-vehicle" label={t('vehicle')} helper={t('vehicleHelper')}>
        <Input name="vehicleNo" maxLength={20} autoComplete="off" />
      </Field>
      <Field id="return-send-ewb" label={t('ewbNo')} helper={t('ewbNoHelper')}>
        <Input name="ewbNo" inputMode="numeric" maxLength={20} autoComplete="off" />
      </Field>
      <Field id="return-send-until" label={t('ewbValidUntil')}>
        <Input name="ewbValidUntil" type="datetime-local" />
      </Field>
    </FormDialog>
  );
}

function CancelDialog({ ret, onClose, onDone }: DialogProps) {
  const t = useTranslations('returns.actions');
  const cancel = useCommand(cancelReturn);
  return (
    <FormDialog
      id="return-cancel"
      title={t('cancelTitle', { number: ret.returnNo })}
      intro={t('cancelIntro')}
      confirm={t('cancelConfirm')}
      danger
      pending={cancel.pending}
      failure={cancel.failure}
      onClose={onClose}
      onSubmit={(data) => {
        cancel.run(
          {
            entityId: ret.entityId,
            returnId: ret.id,
            kind: ret.kind,
            reason: formText(data, 'reason'),
          },
          () => {
            onDone(t('cancelled', { number: ret.returnNo }));
          },
        );
      }}
    >
      <Field id="return-cancel-reason" label={t('reason')}>
        <Textarea name="reason" required maxLength={300} rows={3} />
      </Field>
    </FormDialog>
  );
}

const DECISIONS = ['storage', 'surplus', 'scrapped'] as const;
type Decision = (typeof DECISIONS)[number];

function DecideDialog({ ret, line, onClose, onDone }: DialogProps & { line: ReturnLineDto }) {
  const t = useTranslations('returns.actions');
  const decisions = useTranslations('returns.decisions');
  const dispose = useCommand(disposeReturn);
  const [decision, setDecision] = useState<Decision>('storage');
  const open = line.serials.filter((s) => s.decision === null).map((s) => s.serialNo);
  const [chosen, setChosen] = useState<string[]>(open.slice(0, 1));
  const left = undecided(line);
  return (
    <FormDialog
      id="return-decide"
      title={t('decideTitle', { item: line.itemName })}
      intro={t('decideIntro', { left: plainQty(String(left)) })}
      confirm={t(`decideConfirm.${decision}`)}
      danger={decision === 'scrapped'}
      pending={dispose.pending}
      failure={dispose.failure}
      disabled={line.tracked && chosen.length === 0}
      onClose={onClose}
      onSubmit={(data) => {
        const note = formText(data, 'note');
        const binId = formText(data, 'binId');
        dispose.run(
          {
            entityId: ret.entityId,
            returnId: ret.id,
            lineId: line.id,
            decision,
            ...(line.tracked
              ? { serialNos: chosen }
              : { qty: typedQty(formText(data, 'qty')) ?? '' }),
            ...(decision === 'storage' ? { binId } : {}),
            ...(decision === 'scrapped' ? { note } : {}),
          },
          () => {
            onDone(t('decided', { item: line.itemName }));
          },
        );
      }}
    >
      <Field id="return-decide-decision" label={t('decision')}>
        <Select
          name="decision"
          value={decision}
          onChange={(e) => {
            setDecision(e.currentTarget.value as Decision);
          }}
        >
          {DECISIONS.map((d) => (
            <option key={d} value={d}>
              {decisions(d)}
            </option>
          ))}
        </Select>
      </Field>
      {line.tracked ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t('serials')}</legend>
          {open.map((serialNo) => (
            <label key={serialNo} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="accent-accent size-4"
                checked={chosen.includes(serialNo)}
                onChange={(e) => {
                  const on = e.currentTarget.checked;
                  setChosen((now) => (on ? [...now, serialNo] : now.filter((s) => s !== serialNo)));
                }}
              />
              {serialNo}
            </label>
          ))}
        </fieldset>
      ) : (
        <Field id="return-decide-qty" label={t('qty')}>
          <Input
            name="qty"
            inputMode="decimal"
            defaultValue={plainQty(String(left))}
            required
            autoComplete="off"
          />
        </Field>
      )}
      {decision === 'storage' ? (
        <Field id="return-decide-bin" label={t('bin')}>
          <Select name="binId" defaultValue={ret.storageBins[0]?.id ?? ''}>
            {ret.storageBins.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {decision === 'scrapped' ? (
        <Field id="return-decide-note" label={t('writeOffReason')}>
          <Textarea name="note" required maxLength={300} rows={3} />
        </Field>
      ) : null}
    </FormDialog>
  );
}
