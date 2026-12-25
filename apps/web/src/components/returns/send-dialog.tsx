'use client';

import { Field, Input } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { Fold } from '@shakti/ui/fold';
import { useTranslations } from 'next-intl';
import { sendReturn } from '../../actions/returns';
import { dueFromLocal } from '../../screens/customers';
import { FormDialog } from '../dispatch/dispatch-actions';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import type { ReturnAskProps } from './return-tasks';
import { useReturnAsRead } from './use-return-as-read';

/**
 * Goods leave for their vendor, with the vehicle's number; above the e-way bill's limit the command
 * asks for the bill too, whose boxes then stand open.
 */
export function SendDialog({ ret, returnFocusTo, onClose, onDone }: ReturnAskProps) {
  const t = useTranslations('returns.ask');
  const send = useCommand(sendReturn);
  const { seen, changed, otherFailure } = useReturnAsRead(ret.lines, send.failure);
  return (
    <FormDialog
      id="return-send"
      title={t('sendTitle', { party: ret.party })}
      intro={t('sendNote')}
      confirm={t('send')}
      pending={send.pending}
      failure={otherFailure}
      returnFocusTo={returnFocusTo}
      onClose={onClose}
      onSubmit={(data) => {
        const vehicleNo = formText(data, 'vehicleNo');
        const ewbNo = formText(data, 'ewbNo');
        const until = dueFromLocal(formText(data, 'ewbValidUntil'));
        send.run(
          {
            entityId: ret.entityId,
            returnId: ret.id,
            seen,
            ...(vehicleNo === '' ? {} : { vehicleNo }),
            ...(ewbNo === '' ? {} : { ewbNo, ewbValidUntil: until ?? '' }),
          },
          () => {
            onDone(t('sent', { party: ret.party }));
          },
        );
      }}
    >
      <Field id="return-send-vehicle" label={t('vehicle')} helper={t('vehicleNote')}>
        <Input name="vehicleNo" maxLength={20} autoComplete="off" />
      </Field>
      <Fold title={t('ewayBill')} open={send.failure !== undefined}>
        <div className="flex flex-col gap-4 pt-2">
          <p className="text-text-muted">{t('ewayNote')}</p>
          <Field id="return-send-ewb" label={t('ewbNo')} helper={t('ewbNoNote')}>
            <Input name="ewbNo" inputMode="numeric" maxLength={20} autoComplete="off" />
          </Field>
          <Field id="return-send-until" label={t('ewbValidUntil')}>
            <Input name="ewbValidUntil" type="datetime-local" />
          </Field>
        </div>
      </Fold>
      {changed === undefined ? null : <ChangedFacts {...changed} />}
    </FormDialog>
  );
}
