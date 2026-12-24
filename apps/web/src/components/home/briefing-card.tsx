import type { BriefingCardDto, ChiefCheckDto, ChiefCheckKey } from '@shakti/contracts';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatDateTime, formatRupees, formatTime } from '../../screens/format';
import { checkTimeLine } from '../../screens/briefing';
import { homeBriefing } from '../../actions/home';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { rupees } from './words';
import { Section } from '@shakti/ui/section';

// The Chief of Staff's morning card (AG3, docs/runs/phase6/ag3-chief-of-staff.md point 10), one
// short block under what waits for the Executive and the General Manager: per company, the summary
// the Chief wrote at 08:00 (when the viewer reads it) and each check that found something, read
// under the viewer as the page renders, each linked to its list. Counts, times and, under
// `finance.read`, the money received: no cost, margin or rate, and no chart.

type CountedCheck = Exclude<ChiefCheckKey, 'cash_received'>;

/** A check's details: when the oldest began (or the first lapses), and its limit. */
function details(
  t: Awaited<ReturnType<typeof getTranslations<'home.briefing'>>>,
  check: ChiefCheckDto,
): string[] {
  const out: string[] = [];
  const line = checkTimeLine(check);
  if (line !== null && check.at !== null) out.push(t(line, { when: formatDateTime(check.at) }));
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
  short = false,
}: {
  cards: readonly BriefingCardDto[];
  companies: Record<number, string>;
  /** Each check's list, where the viewer's menu opens it; a check without one is not linked. */
  links: (check: CountedCheck, entityId: number) => Route | undefined;
  /** The checks in one line, without their times and limits: those stand on the tab Figures. */
  short?: boolean;
}) {
  const t = await getTranslations('home.briefing');
  return (
    <Section title={t('heading')}>
      {cards.map((card) => {
        const found = card.checks.filter(
          (c): c is ChiefCheckDto & { check: CountedCheck } =>
            c.check !== 'cash_received' && c.count > 0,
        );
        const cash = card.checks.find((c) => c.check === 'cash_received');
        // Of several companies, one with nothing written and nothing found has nothing to say.
        if (short && cards.length > 1 && card.narrative === null && found.length === 0) return null;
        return (
          <div
            key={card.entityId}
            className={short ? 'flex flex-col gap-1.5' : 'flex flex-col gap-3'}
          >
            {cards.length > 1 ? (
              <h3 className="font-semibold">{companies[card.entityId]}</h3>
            ) : null}
            {card.narrative === null && short ? null : card.narrative === null ? (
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
              <ul
                aria-label={t('listCaption')}
                className={short ? 'flex flex-wrap gap-x-5 gap-y-1' : 'flex flex-col gap-2'}
              >
                {found.map((check) => {
                  const label = t(`checks.${check.check}`, { count: check.count });
                  const href = links(check.check, card.entityId);
                  return (
                    <li key={check.check} className="flex flex-col gap-0.5">
                      {href === undefined ? (
                        <span className="font-medium">{label}</span>
                      ) : (
                        <Link
                          href={href}
                          className="text-accent-text font-medium underline-offset-2 hover:underline"
                        >
                          {label}
                        </Link>
                      )}
                      {short ? null : (
                        <span className="text-text-muted text-sm">
                          {details(t, check).join(' · ')}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {cash?.received === null || cash?.received === undefined ? null : short ? (
              <p className="text-text-muted text-body-dense">
                {t('cash', { amount: rupees(cash.received) })}
              </p>
            ) : (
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
    </Section>
  );
}

/**
 * The morning card of the person's companies. A check whose records a line above already names has
 * no link of its own here (`links`).
 */
export async function BriefingPart({
  companies,
  links,
  short = false,
}: {
  companies: Record<number, string>;
  links: React.ComponentProps<typeof BriefingCard>['links'];
  short?: boolean;
}) {
  const cards = await homeBriefing();
  if (!cards.ok) return <FailedPart part="briefing" failure={firstFailure(cards)} />;
  return cards.data.length === 0 ? null : (
    <BriefingCard cards={cards.data} companies={companies} links={links} short={short} />
  );
}
