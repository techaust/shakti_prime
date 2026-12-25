'use client';

import type { CmcRenewedDto, CmcState } from '@shakti/contracts';
import { Select, type ButtonProps } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { renewCmc } from '../../actions/project-handover';
import { CMC_RENEW_YEARS_MAX, CMC_RENEW_YEARS_MIN } from '../../screens/contract-values';
import { formatDate } from '../../screens/format';
import { ActButton } from './act-question';

const YEARS = Array.from(
  { length: CMC_RENEW_YEARS_MAX - CMC_RENEW_YEARS_MIN + 1 },
  (_, i) => CMC_RENEW_YEARS_MIN + i,
);

/**
 * Renew a maintenance contract that is due or has ended (`projects.cmc.renew`), for one to five
 * years: the next one starts the day after this one ends, or today once it has ended. No price is
 * kept; it is agreed with the customer as a sale.
 */
export function RenewContract({
  contract,
  name,
  label,
  onDone,
  ...look
}: {
  contract: { id: string; entityId: number; endsOn: string; state: CmcState };
  /** The customer it is with. */
  name: string;
  label?: string;
  onDone?: (renewed: CmcRenewedDto) => void;
} & Pick<ButtonProps, 'size' | 'variant'>) {
  const t = useTranslations('projects.contractsView.ask');
  const words = useTranslations('projects.cmc');
  const [years, setYears] = useState(String(CMC_RENEW_YEARS_MIN));
  return (
    <ActButton
      {...look}
      label={label}
      action={renewCmc}
      {...(onDone === undefined ? {} : { onDone })}
      input={() => ({ entityId: contract.entityId, cmcId: contract.id, years: Number(years) })}
      title={t('title', { name })}
      detail={words(contract.state === 'expired' ? 'renew.introExpired' : 'renew.introDue', {
        date: formatDate(contract.endsOn),
      })}
      field={{
        label: words('renew.years'),
        helper: words('renew.yearsHelper'),
        control: (
          <Select
            value={years}
            onChange={(event) => {
              setYears(event.target.value);
            }}
          >
            {YEARS.map((n) => (
              <option key={n} value={String(n)}>
                {words('renew.yearsOption', { count: n })}
              </option>
            ))}
          </Select>
        ),
      }}
      confirmLabel={t('confirm')}
      done={words('renewed')}
    >
      {words('renewButton')}
    </ActButton>
  );
}
