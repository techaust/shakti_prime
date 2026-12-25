import type { ClaimLogDto, WarrantyClaimCostsDto, WarrantyClaimDto } from '@shakti/contracts';
import { StatusBadge, type CardField, type StatusTone } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { StepLine } from '@shakti/ui/step-line';
import { WaitBand } from '@shakti/ui/wait-band';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { dispatchHref } from '../../screens/dispatch';
import { formatDate, formatRupees } from '../../screens/format';
import { serialHref } from '../../screens/inventory';
import { orderHref } from '../../screens/orders';
import {
  ACT_OF,
  CLAIM_STEPS,
  claimStep,
  claimWait,
  mayAct,
  type ClaimRights,
} from '../../screens/warranty';
import { dayWords } from '../dispatch/dispatch-words';
import { ClaimTaskButton } from './claim-tasks';

const muted = 'text-text-muted text-body-dense';
const link = 'text-accent-text hover:underline';

const BADGE: Record<WarrantyClaimDto['state'], StatusTone> = {
  raised: 'warning',
  serial_identified: 'warning',
  replacement_issued: 'warning',
  rma_raised: 'info',
  closed: 'success',
  rejected: 'neutral',
};

/** Which word a claim's badge says; whoever sold the goods named the product, so only the piece is open. */
function badgeOf(claim: WarrantyClaimDto) {
  if (claim.vendorWait?.ask === true) return 'ask';
  return claim.state === 'raised' && claim.item !== null ? 'piece' : claim.state;
}

/** The badge beside a claim's title: what it waits for, or how it ended. */
export async function ClaimBadge({ claim }: { claim: WarrantyClaimDto }) {
  const t = await getTranslations('warranty.record.badge');
  return (
    <StatusBadge tone={claim.vendorWait?.ask === true ? 'warning' : BADGE[claim.state]}>
      {t(badgeOf(claim), {
        vendor: claim.vendor?.name ?? '',
      })}
    </StatusBadge>
  );
}

/**
 * The one thing a claim waits for, with its button for a person who may do it, or who does. A vendor
 * who has not answered for as long as the workshop waits (`warranty.vendorAnswerDays`) is to be
 * asked: the band then says for how many days. The day it was sent is the day the claim went to the
 * vendor, which a count of the stock never hides.
 */
export async function ClaimBand({
  claim,
  customer,
  rights,
  now,
}: {
  claim: WarrantyClaimDto;
  customer: string;
  rights: ClaimRights;
  now: Date;
}) {
  const t = await getTranslations('warranty.record.band');
  const wait = claimWait(claim.state);
  if (wait === undefined) {
    return claim.state === 'rejected' ? (
      <NoticeBand
        tone="plain"
        title={t('turnedDown')}
        {...(claim.rejectedReason === null ? {} : { detail: claim.rejectedReason })}
      />
    ) : null;
  }
  const act = ACT_OF[wait];
  const may = mayAct(act, rights);
  const day = await dayWords(now);
  const said = {
    product: { title: t('product', { customer }), detail: t('productNote') },
    replacement: {
      title: t('replacement', { customer }),
      detail:
        claim.serial?.warrantyUntil == null
          ? t('sameEnd')
          : t('replacementNote', { date: formatDate(claim.serial.warrantyUntil) }),
    },
    send_to_vendor: {
      title: claim.serial?.state === 'faulty' ? t('faultyHere') : t('faultyOut'),
      detail: claim.serial?.state === 'faulty' ? t('faultyHereNote') : t('faultyOutNote'),
    },
    vendor_answer: {
      title: t(claim.vendorWait?.ask === true ? 'askVendor' : 'noAnswer', {
        vendor: claim.vendor?.name ?? '',
        days: claim.vendorWait?.days ?? 0,
      }),
      detail: t(claim.vendorWait?.ask === true ? 'askVendorNote' : 'noAnswerNote', {
        when: day(claim.stateChangedAt),
        reference: claim.supplierRmaRef ?? '',
      }),
    },
  }[wait];
  return (
    <WaitBand
      tone={may ? 'you' : 'others'}
      title={said.title}
      detail={said.detail}
      {...(may
        ? { action: <ClaimTaskButton task={act}>{t(`acts.${act}`)}</ClaimTaskButton> }
        : { who: t(`who.${act}`) })}
    />
  );
}

/** The steps of a claim, with the days that are recorded; one turned down has none to show. */
export async function ClaimSteps({
  claim,
  log,
}: {
  claim: WarrantyClaimDto;
  log: ClaimLogDto | undefined;
}) {
  const now = claimStep(claim.state);
  if (now === undefined) return null;
  const t = await getTranslations('warranty.record.steps');
  const at = (kind: ClaimLogDto['steps'][number]['kind']) => {
    const step = log?.steps.find((each) => each.kind === kind);
    return step === undefined ? undefined : formatDate(step.at);
  };
  // When the faulty product was found is not recorded.
  const days = [
    formatDate(claim.createdAt),
    undefined,
    at('replacement_given'),
    at('sent_to_vendor'),
    at('settled'),
  ];
  // The step it reached last has its day on the claim itself, whatever the log could not tell.
  const reached = CLAIM_STEPS.findIndex((step) => step === claim.state);
  if (reached > 1) days[reached] = formatDate(claim.stateChangedAt);
  const after = CLAIM_STEPS[now + 1];
  const stateOf = (i: number) => (i < now ? 'done' : i === now ? 'now' : 'next');
  return (
    <StepLine
      label={t('label')}
      steps={CLAIM_STEPS.map((step, i) => {
        const day = i <= now ? days[i] : undefined;
        return {
          id: step,
          name: t(`names.${step}`),
          state: stateOf(i),
          stateText: t(`state.${stateOf(i)}`),
          ...(day === undefined ? {} : { detail: day }),
        };
      })}
      progressText={t('progress', {
        step: Math.min(now + 1, CLAIM_STEPS.length),
        steps: CLAIM_STEPS.length,
        name: t(`names.${CLAIM_STEPS[now] ?? 'closed'}`),
      })}
      {...(after === undefined ? {} : { nextText: t('next', { name: t(`names.${after}`) }) })}
      allLabel={t('all')}
    />
  );
}

/** What is recorded of a claim, the last first; who raised it, and of no later step who took it. */
export async function ClaimLog({
  claim,
  log,
  now,
}: {
  claim: WarrantyClaimDto;
  log: ClaimLogDto;
  now: Date;
}) {
  const t = await getTranslations('warranty.record.log');
  const day = await dayWords(now);
  const detailOf = (kind: ClaimLogDto['steps'][number]['kind']): string | null => {
    switch (kind) {
      case 'raised':
        return claim.raisedBy === null ? null : t('by', { name: claim.raisedBy });
      case 'replacement_given':
        return claim.replacementSerial === null
          ? null
          : t('serial', { serial: claim.replacementSerial.serialNo });
      case 'faulty_back':
        return claim.serial === null ? null : t('serial', { serial: claim.serial.serialNo });
      case 'sent_to_vendor':
        return claim.supplierRmaRef === null
          ? null
          : t('theirNumber', { reference: claim.supplierRmaRef });
      case 'settled':
        return claim.settlement === 'replacement' && claim.supplierSerial !== null
          ? t('newOne', { serial: claim.supplierSerial.serialNo })
          : t('credit');
      case 'turned_down':
        return claim.rejectedReason;
    }
  };
  return (
    <Section title={t('title')}>
      <ol className="border-border border-l pl-4">
        {[...log.steps].reverse().map(({ kind, at }) => {
          const detail = detailOf(kind);
          return (
            <li key={kind} className="flex flex-col pb-4 last:pb-0">
              <time dateTime={at} className={`${muted} tabular-nums`}>
                {day(at)}
              </time>
              <span className="font-medium">
                {t(`kinds.${kind}`, { vendor: claim.vendor?.name ?? '' })}
              </span>
              {detail === null ? null : <span className="text-text-muted">{detail}</span>}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

/**
 * The product with its warranty and the delivery it came with, what was given in its place, and,
 * for a holder of `finance.cost.read` alone, what the claim cost.
 */
export async function ClaimAside({
  claim,
  log,
  costs,
  opensOrder,
}: {
  claim: WarrantyClaimDto;
  log: ClaimLogDto | undefined;
  /** Only for a holder of `finance.cost.read`. */
  costs: WarrantyClaimCostsDto | undefined;
  opensOrder: boolean;
}) {
  const t = await getTranslations('warranty.record.product');
  const fact = (id: string, label: string, value: ReactNode): CardField => ({ id, label, value });
  const serialFacts = (serial: NonNullable<WarrantyClaimDto['serial']>): CardField[] => [
    fact(
      'serial',
      t('serial'),
      <Link href={serialHref(claim.entityId, serial.id)} className={link}>
        {serial.serialNo}
      </Link>,
    ),
    fact(
      'until',
      t('until'),
      serial.warrantyUntil === null ? t('noWarranty') : formatDate(serial.warrantyUntil),
    ),
  ];
  const delivery = log?.delivery ?? null;
  return (
    <aside aria-label={t('label')} className="flex min-w-0 flex-col gap-8">
      <Section title={t('title')}>
        {claim.item === null ? (
          <p className="text-text-muted">
            {claim.state === 'rejected' ? t('neverFound') : t('unknown')}
          </p>
        ) : (
          <Facts
            items={[
              fact('item', t('item'), claim.item.name),
              ...(claim.serial === null
                ? [fact('serial', t('serial'), t('serialUnknown'))]
                : serialFacts(claim.serial)),
              ...(delivery === null
                ? []
                : [
                    fact(
                      'delivered',
                      t('delivered'),
                      <Link href={dispatchHref(delivery.dispatchId)} className={link}>
                        {delivery.deliveredAt === null
                          ? t('dispatch', { number: String(delivery.dispatchNo) })
                          : formatDate(delivery.deliveredAt)}
                      </Link>,
                    ),
                    ...(delivery.soNo === null
                      ? []
                      : [
                          fact(
                            'order',
                            t('order'),
                            opensOrder && delivery.salesOrderId !== null ? (
                              <Link
                                href={orderHref(claim.entityId, delivery.salesOrderId)}
                                className={link}
                              >
                                {delivery.soNo}
                              </Link>
                            ) : (
                              delivery.soNo
                            ),
                          ),
                        ]),
                  ]),
              ...(claim.vendor === null ? [] : [fact('vendor', t('vendor'), claim.vendor.name)]),
            ]}
          />
        )}
      </Section>
      {claim.replacementSerial === null ? null : (
        <Section title={t('given')}>
          <Facts items={serialFacts(claim.replacementSerial)} />
        </Section>
      )}
      {claim.supplierSerial === null ? null : (
        <Section title={t('came')}>
          <Facts items={serialFacts(claim.supplierSerial)} />
        </Section>
      )}
      {costs === undefined || claim.replacementSerial === null ? null : (
        <Section title={t('cost')}>
          <Facts
            items={[
              {
                ...fact(
                  'new',
                  t('newOne'),
                  costs.replacementCost === null
                    ? t('notRecorded')
                    : formatRupees(costs.replacementCost),
                ),
                numeric: true,
              },
              ...(claim.settlement === 'replacement'
                ? []
                : [
                    {
                      ...fact(
                        'credit',
                        t('credit'),
                        costs.supplierCreditAmount === null
                          ? t('notYet')
                          : formatRupees(costs.supplierCreditAmount),
                      ),
                      numeric: true,
                    },
                  ]),
            ]}
          />
        </Section>
      )}
    </aside>
  );
}
