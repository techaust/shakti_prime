'use client';

import { DataGrid, EmptyState, Field, type DataGridColumn } from '@shakti/ui';
import { RadioField } from '@shakti/ui/radio-field';
import { UnitInput } from '@shakti/ui/unit-input';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Shelf } from './shelf';

const DETAIL = {
  shelf: 'shelfDetail',
  vendor: 'vendorDetail',
  writeOff: 'writeOffDetail',
} as const;

/** A list on its way, a choice as a switch and as cards, and boxes with their units. */
export function ChoiceGallery({ panel, theme }: { panel: string; theme: string }) {
  const t = useTranslations('design.rows');
  const [period, setPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [leads, setLeads] = useState<'mine' | 'team'>('mine');
  const [goes, setGoes] = useState<'shelf' | 'vendor' | 'writeOff'>('shelf');
  const columns: DataGridColumn<string>[] = [
    { id: 'village', header: t('col.village'), cell: () => null },
    { id: 'waits', header: t('col.waits'), cell: () => null },
    { id: 'total', header: t('col.total'), cell: () => null, align: 'end', numeric: true },
  ];
  return (
    <>
      <Shelf title={t('waiting')}>
        <DataGrid
          // The regions of a page need names of their own, and this list stands in each panel.
          caption={`${t('waitingList')}, ${theme}`}
          columns={columns}
          rows={[]}
          rowKey={(row) => row}
          loading
          skeletonRows={3}
          empty={null}
        />
        <DataGrid
          caption={t('orders')}
          columns={columns}
          rows={[]}
          rowKey={(row) => row}
          empty={<EmptyState message={t('empty')} />}
        />
      </Shelf>
      <Shelf title={t('choice')}>
        <RadioField
          legend={t('period')}
          name={`${panel}-shows`}
          look="switch"
          value={period}
          onValueChange={setPeriod}
          options={(['today', 'week', 'month'] as const).map((value) => ({
            value,
            label: t(value),
          }))}
        />
        <RadioField
          legend={t('leads')}
          legendHidden
          name={`${panel}-leads`}
          look="switch"
          value={leads}
          onValueChange={setLeads}
          options={(['mine', 'team'] as const).map((value) => ({ value, label: t(value) }))}
        />
        <RadioField
          legend={t('goes')}
          name={`${panel}-goes`}
          look="cards"
          value={goes}
          onValueChange={setGoes}
          options={(['shelf', 'vendor', 'writeOff'] as const).map((value) => ({
            value,
            label: t(value),
            detail: t(DETAIL[value]),
            disabled: value === 'writeOff',
          }))}
        />
      </Shelf>
      <Shelf title={t('units')}>
        <Field id={`${panel}-price`} label={t('price')}>
          <UnitInput unit={t('rupee')} unitFirst inputMode="decimal" defaultValue="48,50,900" />
        </Field>
        <Field id={`${panel}-depth`} label={t('depth')} error={t('depthMissing')}>
          <UnitInput unit={t('metre')} inputMode="decimal" />
        </Field>
        <Field id={`${panel}-share`} label={t('share')}>
          <UnitInput unit={t('percent')} inputMode="numeric" defaultValue="60" />
        </Field>
        <Field id={`${panel}-water`} label={t('water')}>
          <UnitInput unit={t('litres')} inputMode="numeric" defaultValue="18,000" />
        </Field>
        <Field id={`${panel}-fixed`} label={t('fixed')} helper={t('fixedHint')}>
          <UnitInput unit={t('hours')} defaultValue="8" disabled />
        </Field>
      </Shelf>
    </>
  );
}
