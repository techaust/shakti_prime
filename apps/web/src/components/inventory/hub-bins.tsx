import type { BinDto } from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { BIN_KINDS } from '../../screens/contract-values';
import { oneOf } from '../../screens/words';
import type { Hub } from './hub-forms';
import { BinMore } from './hub-tasks';

/** The hub: what kind it is, where it stands and whom it serves first, then its bins. */
export async function HubBins({
  hub,
  bins,
  edits,
  labels,
}: {
  hub: Hub;
  bins: readonly BinDto[];
  edits: boolean;
  labels: boolean;
}) {
  const t = await getTranslations('inventory.hubs');
  const kinds = await getTranslations('inventory.hubKinds');
  const binKinds = await getTranslations('inventory.binKinds');
  const facts = [
    { id: 'kind', label: t('facts.kind'), value: kinds(hub.kind) },
    { id: 'code', label: t('facts.code'), value: hub.code },
    ...(hub.address === null
      ? []
      : [{ id: 'address', label: t('facts.address'), value: hub.address }]),
    ...(hub.pinCode === null
      ? []
      : [{ id: 'pin', label: t('facts.pinCode'), value: hub.pinCode, numeric: true }]),
    ...(hub.pinCodes.length === 0
      ? []
      : [
          {
            id: 'serves',
            label: t('facts.serves'),
            value: t('facts.pinCodes', { count: hub.pinCodes.length }),
          },
        ]),
  ];
  return (
    <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
      <Section title={t('binsCaption', { name: hub.name })}>
        {bins.length === 0 ? (
          <EmptyState title={t('noBins')} message={t('noBinsNote')} />
        ) : (
          <PlainTable
            caption={t('binsCaption', { name: hub.name })}
            rows={bins}
            rowKey={(bin) => bin.id}
            columns={[
              {
                id: 'code',
                header: t('columns.bin'),
                primary: true,
                cell: (bin) => <span className="font-semibold">{bin.code}</span>,
              },
              {
                id: 'kind',
                header: t('columns.kind'),
                cell: (bin) => (oneOf(BIN_KINDS, bin.kind) ? binKinds(bin.kind) : ''),
              },
            ]}
            {...(edits || labels
              ? {
                  actions: {
                    label: t('columns.actions'),
                    cell: (bin: BinDto) => (
                      <BinMore hub={hub} bin={bin} edits={edits} labels={labels} />
                    ),
                  },
                }
              : {})}
          />
        )}
      </Section>
      <Section title={t('aboutHub')}>
        <Facts items={facts} />
      </Section>
    </div>
  );
}
