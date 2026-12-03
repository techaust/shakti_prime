import type { BriefingCardDto, ChiefCheckDto, ChiefCheckKey } from '@shakti/contracts';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDateTime, formatRupees, formatTime } from '../../screens/format';
import { HomeBlock } from './progress';

// The Chief of Staff's morning card (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 10), at the
// top of the Executive's and the General Manager's home: per company, the summary the Chief wrote
// at 08:00 (when the viewer reads it) and each check that found something, read under the viewer
// as the page renders, each linked to its list. Counts, times and, under `finance.read`, the money
// received: no cost, margin or rate, and no chart.

type CountedCheck = Exclude<ChiefCheckKey, 'cash_received'>;

/** A check's details: when the oldest began (or the first lapses), and its limit. */
function details(
  t: Awaited<ReturnType<typeof getTranslations<'home.briefing'>>>,
  check: ChiefCheckDto,
  now: number,
): string[] {
  const out: string[] = [];
  if (check.at !== null) {
    const when = formatDateTime(check.at);
    // A lapsing item whose time has already passed (an e-way bill on the road) says so.
    const lapsed = check.time === 'until' && Date.parse(check.at) <= now;
    out.push(
      check.time === 'since'
        ? t('since', { when })
        : lapsed
          ? t('lapsedAt', { when })
          : t('firstLapses', { when }),
    );
  }
  if (!check.limitSet) out.push(t('noLimit'));
  else if (check.pastLimit !== null && check.pastLimit > 0) {
    out.push(
      check.time === 'until'
        ? t('lapsed', { count: check.pastLimit })
        : t('pastLimit', { count: check.pastLimit }),
    );
  }
  return out;
}

export async function BriefingCard({
  cards,
  companies,
  links,
}: {
  cards: readonly BriefingCardDto[];
  companies: Record<number, string>;
  /** Each check's list, where the viewer's menu opens it; a check without one is not linked. */
  links: Partial<Record<CountedCheck, Route>>;
}) {
  const t = await getTranslations('home.briefing');
  // The moment the card renders, against which a lapsing item's time reads as past or to come.
  const renderedAt = Date.now();
  return (
    <HomeBlock id="home-briefing" title={t('heading')}>
      {cards.map((card) => {
        const found = card.checks.filter(
          (c): c is ChiefCheckDto & { check: CountedCheck } =>
            c.check !== 'cash_received' && c.count > 0,
        );
        const cash = card.checks.find((c) => c.check === 'cash_received');
        return (
          <div
            key={card.entityId}
            className="bg-surface border-border flex flex-col gap-3 rounded-lg border p-4"
          >
            {cards.length > 1 ? (
              <h3 className="font-semibold">{companies[card.entityId]}</h3>
            ) : null}
            {card.narrative === null ? (
              <p className="text-text-muted">{t('noSummary')}</p>
            ) : (
              <div className="flex flex-col gap-1">
                <p>{card.narrative.text}</p>
                <p className="text-text-muted text-sm">
                  {t.rich('writtenAt', {
                    time: formatTime(card.narrative.writtenAt),
                    at: (chunks) => <time dateTime={card.narrative?.writtenAt}>{chunks}</time>,
                  })}
                </p>
              </div>
            )}
            {found.length === 0 ? (
              <p>{t('nothingWaiting')}</p>
            ) : (
              <ul aria-label={t('listCaption')} className="flex flex-col gap-2">
                {found.map((check) => {
                  const label = t(`checks.${check.check}`, { count: check.count });
                  const href = links[check.check];
                  return (
                    <li key={check.check} className="flex flex-col gap-0.5">
                      {href === undefined ? (
                        <span className="font-medium">{label}</span>
                      ) : (
                        <Link
                          href={href}
                          className="text-accent font-medium underline-offset-2 hover:underline"
                        >
                          {label}
                        </Link>
                      )}
                      <span className="text-text-muted text-sm">
                        {details(t, check, renderedAt).join(' · ')}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {cash?.received === null || cash?.received === undefined ? null : (
              <p className="flex flex-col gap-0.5">
                <span>{t('cash', { amount: formatRupees(cash.received) })}</span>
                <span className="text-text-muted text-sm">
                  {cash.floor === null
                    ? t('cashNoFloor')
                    : cash.pastLimit === 1
                      ? t('cashBelow', { floor: formatRupees(cash.floor) })
                      : t('cashAbove', { floor: formatRupees(cash.floor) })}
                </span>
              </p>
            )}
          </div>
        );
      })}
    </HomeBlock>
  );
}
