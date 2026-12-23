import type { SerialDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import { SERIAL_STATES } from '../../screens/contract-values';
import { formatDate, formatDateTime } from '../../screens/format';
import { stockCardHref } from '../../screens/inventory';
import { oneOf, wordsOf } from '../../screens/words';
import { Page } from '../shell/page';
import { MovementsList } from './item-parts';
import { RaiseClaimButton } from './raise-claim-button';
import { SerialMore } from './serial-more';

/**
 * One piece by its serial number: the item it is, where it stands now, its warranty, and every
 * movement, newest first. A holder of `inventory.warranty.write` raises a claim on one that is with
 * its customer (R3); the rest of what a person may do with it is under More.
 */
export async function SerialScreen({
  serial,
  company,
  hubs,
  canPrint,
  canRaiseClaim,
  canChangeCertificate,
}: {
  serial: SerialDto;
  company: string;
  /** Hubs' names by their code. */
  hubs: ReadonlyMap<string, string>;
  canPrint: boolean;
  /** R3: the caller raises warranty claims. */
  canRaiseClaim: boolean;
  /** J8: the caller records a DCR item's certificate number (`inventory.stock.adjust`). */
  canChangeCertificate: boolean;
}) {
  const t = await getTranslations('inventory.serial');
  const states = await getTranslations('inventory.serialStates');
  const { bin, state, item, entityId } = serial;
  const certificate =
    canChangeCertificate && serial.isDcr ? { current: serial.dcrCertificateNo } : undefined;
  const day = (value: string | null) =>
    value === null ? t('notSet') : <span className="tabular-nums">{formatDate(value)}</span>;
  return (
    <Page
      title={item.name}
      description={t('about', { serial: serial.serialNo, sku: item.sku, company })}
      back={{ href: stockCardHref(entityId, item.id), label: item.name }}
      {...(canRaiseClaim && state === 'with_customer'
        ? {
            secondary: (
              <RaiseClaimButton
                entityId={entityId}
                on={{ kind: 'serial', serialId: serial.id, serialNo: serial.serialNo }}
              />
            ),
          }
        : {})}
      {...(canPrint || certificate !== undefined
        ? {
            more: (
              <SerialMore
                entityId={entityId}
                serialId={serial.id}
                serialNo={serial.serialNo}
                canPrint={canPrint}
                certificate={certificate}
              />
            ),
          }
        : {})}
    >
      <NoticeBand
        tone="plain"
        title={oneOf(SERIAL_STATES, state) ? states(state) : wordsOf(state)}
        detail={
          bin === null
            ? serial.deliveredAt === null
              ? t('noBin')
              : t('deliveredOn', { date: formatDate(serial.deliveredAt) })
            : t('binIn', { bin: bin.code, hub: hubs.get(bin.hubCode) ?? bin.hubCode })
        }
      />
      <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
        <Section title={t('movements')}>
          {serial.movements.length === 0 ? (
            <p className="text-text-muted">{t('noMovements')}</p>
          ) : (
            <MovementsList
              entityId={entityId}
              movements={serial.movements}
              hubs={hubs}
              canReverse={false}
              serials={false}
            />
          )}
        </Section>
        <div className="flex min-w-0 flex-col gap-8">
          <Section title={t('warranty')}>
            <Facts
              items={[
                // J11: the warranty's first day, from the project's handover.
                { id: 'from', label: t('warrantyStartsOn'), value: day(serial.warrantyStartsOn) },
                { id: 'until', label: t('warrantyUntil'), value: day(serial.warrantyUntil) },
                {
                  id: 'supplier',
                  label: t('supplierWarrantyUntil'),
                  value: day(serial.supplierWarrantyUntil),
                },
              ]}
            />
          </Section>
          {serial.isDcr ? (
            <Section title={t('panelCheck')}>
              <Facts
                layout="stacked"
                items={[
                  {
                    id: 'certificate',
                    label: t('dcrCertificate'),
                    value: serial.dcrCertificateNo ?? t('dcrNotRecorded'),
                  },
                  { id: 'almm', label: t('almmRef'), value: serial.almmRef ?? t('notSet') },
                  {
                    id: 'checked',
                    label: t('dcrValidatedAt'),
                    value:
                      serial.dcrValidatedAt === null
                        ? t('dcrNotValidated')
                        : formatDateTime(serial.dcrValidatedAt),
                  },
                ]}
              />
            </Section>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
