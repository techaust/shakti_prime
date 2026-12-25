'use client';

import type { BinDto, HubPageDto } from '@shakti/contracts';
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
  type ReturnFocusTo,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode, type SyntheticEvent } from 'react';
import { createBin, createHub, updateBin, updateHub } from '../../actions/inventory';
import { EDITABLE_BIN_KINDS, WAREHOUSE_KINDS } from '../../screens/contract-values';
import { useFieldFailure } from '../screens/failure';
import { SaveFailure } from '../screens/save-failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useBinKindText, useHubKindText } from './use-inventory-text';

/** A hub without its bins. */
export type Hub = HubPageDto['hub'];

function Frame({
  returnFocusTo,
  onClose,
  children,
}: {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

const STATE = /^[0-9]{2}$/;
const PIN = /^[1-9][0-9]{5}$/;
/** At most this many PIN codes a hub serves first (`HubPinCodesSchema`). */
const MAX_PIN_CODES = 2000;
const CODE = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

export function HubForm({
  hub,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  /** The hub to change, or undefined for a new one. */
  hub: Hub | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: (hubId: string) => void;
}) {
  const t = useTranslations('inventory.hubs.form');
  const common = useTranslations('common');
  const hubKind = useHubKindText();
  const create = useCommand(createHub);
  const update = useCommand(updateHub);
  const { pending, failure } = hub === undefined ? create : update;
  const { fieldError, formFailure } = useFieldFailure(failure, [
    'code',
    'name',
    'pinCode',
    'pinCodes',
  ]);
  const [kind, setKind] = useState<string>(hub?.kind ?? 'godown');
  const [problem, setProblem] = useState<'code' | 'name' | 'state' | 'pin' | 'pins' | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const code = formText(data, 'code');
    const name = formText(data, 'name');
    const address = formText(data, 'address');
    const stateCode = formText(data, 'stateCode');
    const pinCode = formText(data, 'pinCode');
    // H2: the PIN codes the hub serves first, separated by commas, spaces or lines.
    const pinCodes = [
      ...new Set(
        formText(data, 'pinCodes')
          .split(/[\s,]+/)
          .filter((p) => p !== ''),
      ),
    ];
    const site = kind !== 'transit';
    if (!CODE.test(code) || code.length > 20) {
      setProblem('code');
      return;
    }
    if (name.length < 2 || name.length > 80) {
      setProblem('name');
      return;
    }
    if ((site || stateCode !== '') && !STATE.test(stateCode)) {
      setProblem('state');
      return;
    }
    if ((site || pinCode !== '') && !PIN.test(pinCode)) {
      setProblem('pin');
      return;
    }
    if (pinCodes.length > MAX_PIN_CODES || pinCodes.some((p) => !PIN.test(p))) {
      setProblem('pins');
      return;
    }
    setProblem(undefined);
    const fields = {
      code,
      name,
      address: address === '' ? null : address,
      stateCode: stateCode === '' ? null : stateCode,
      pinCode: pinCode === '' ? null : pinCode,
      pinCodes: site ? pinCodes : [],
    };
    const done = (saved: { id: string }) => {
      toast.success(t('saved'));
      onSaved(saved.id);
    };
    if (hub === undefined) create.run({ ...fields, kind }, done);
    else update.run({ ...fields, hubId: hub.id }, done);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>
            {hub === undefined ? t('addTitle') : t('editTitle', { name: hub.name })}
          </DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        {hub === undefined ? (
          <Field id="hub-kind" label={t('kind')} helper={t('kindHelper')}>
            <Select
              name="kind"
              value={kind}
              onChange={(e) => {
                setKind(e.currentTarget.value);
              }}
            >
              {WAREHOUSE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {hubKind(k)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          id="hub-code"
          label={t('code')}
          helper={t('codeHelper')}
          error={problem === 'code' ? t('codeInvalid') : fieldError('code')}
        >
          <Input name="code" maxLength={20} autoComplete="off" defaultValue={hub?.code ?? ''} />
        </Field>
        <Field
          id="hub-name"
          label={t('name')}
          error={problem === 'name' ? t('nameInvalid') : fieldError('name')}
        >
          <Input name="name" maxLength={80} defaultValue={hub?.name ?? ''} />
        </Field>
        <Field id="hub-address" label={t('address')}>
          <Input name="address" maxLength={300} defaultValue={hub?.address ?? ''} />
        </Field>
        <Field
          id="hub-state"
          label={t('stateCode')}
          helper={t('stateCodeHelper')}
          error={problem === 'state' ? t('stateCodeInvalid') : undefined}
        >
          <Input
            name="stateCode"
            inputMode="numeric"
            maxLength={2}
            autoComplete="off"
            defaultValue={hub?.stateCode ?? ''}
          />
        </Field>
        <Field
          id="hub-pin"
          label={t('pinCode')}
          error={problem === 'pin' ? t('pinCodeInvalid') : fieldError('pinCode')}
        >
          <Input
            name="pinCode"
            inputMode="numeric"
            maxLength={6}
            autoComplete="postal-code"
            defaultValue={hub?.pinCode ?? ''}
          />
        </Field>
        {kind === 'transit' ? null : (
          <Field
            id="hub-pin-codes"
            label={t('pinCodes')}
            helper={t('pinCodesHelper')}
            error={problem === 'pins' ? t('pinCodesInvalid') : fieldError('pinCodes')}
          >
            <Textarea
              name="pinCodes"
              inputMode="numeric"
              rows={3}
              autoComplete="off"
              defaultValue={hub?.pinCodes.join(', ') ?? ''}
            />
          </Field>
        )}
        <SaveFailure failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
          <Button type="submit" pending={pending}>
            {t('submit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}

export function BinForm({
  hub,
  bin,
  returnFocusTo,
  onClose,
  onSaved,
}: {
  hub: Hub;
  bin: BinDto | undefined;
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('inventory.hubs.binForm');
  const common = useTranslations('common');
  const binKind = useBinKindText();
  const create = useCommand(createBin);
  const update = useCommand(updateBin);
  const { pending, failure } = bin === undefined ? create : update;
  const { fieldError, formFailure } = useFieldFailure(failure, ['code', 'kind']);
  const [problem, setProblem] = useState(false);
  const editableKind =
    bin === undefined || (EDITABLE_BIN_KINDS as readonly string[]).includes(bin.kind);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const code = formText(data, 'code');
    if (!CODE.test(code) || code.length > 41) {
      setProblem(true);
      return;
    }
    setProblem(false);
    const kind = formText(data, 'kind');
    const done = () => {
      toast.success(t('saved'));
      onSaved();
    };
    if (bin === undefined) create.run({ hubId: hub.id, code, kind }, done);
    else update.run({ binId: bin.id, code, ...(editableKind ? { kind } : {}) }, done);
  }

  return (
    <Frame returnFocusTo={returnFocusTo} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <DialogHeader>
          <DialogTitle>
            {bin === undefined
              ? t('addTitle', { name: hub.name })
              : t('editTitle', { bin: bin.code })}
          </DialogTitle>
          <DialogDescription>{t('intro')}</DialogDescription>
        </DialogHeader>
        <Field
          id="bin-code"
          label={t('code')}
          helper={t('codeHelper')}
          error={problem ? t('codeInvalid') : fieldError('code')}
        >
          <Input name="code" maxLength={41} autoComplete="off" defaultValue={bin?.code ?? ''} />
        </Field>
        {editableKind ? (
          <Field id="bin-kind" label={t('kind')} error={fieldError('kind')}>
            <Select name="kind" defaultValue={bin?.kind ?? 'storage'}>
              {EDITABLE_BIN_KINDS.map((k) => (
                <option key={k} value={k}>
                  {binKind(k)}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <SaveFailure failure={formFailure} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {common('notNow')}
          </Button>
          <Button type="submit" pending={pending}>
            {t('submit')}
          </Button>
        </DialogFooter>
      </form>
    </Frame>
  );
}
