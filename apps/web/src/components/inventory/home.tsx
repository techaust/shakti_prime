import type { InventoryHomeFigure } from '@shakti/contracts';
import { getTranslations } from 'next-intl/server';
import type { Route } from 'next';
import Link from 'next/link';
import { readInventoryHome } from '../../actions/inventory-reports';
import { FIGURE_GROUPS, figureHref, LATER_GROUP } from '../../screens/inventory-home';
import { firstFailure } from '../../screens/result';
import { FailureMessage } from '../screens/failure';
import { HomeStockHealth } from './home-stock-health';
import { FoldedFigures, HomeFigures, type HomeFigure } from './home-tile';

/** A company of the home: its name and the figures whose lists open for the person there. */
export interface HomeCompany {
  entityId: number;
  name: string;
  figures: readonly InventoryHomeFigure[];
}

/**
 * The Inventory home's figures (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-01), one
 * company after another, each a count and a link to the list it counts, those of zero folded
 * in one line; counts only, never a
 * value. The one component `/inventory`, the Inventory Manager's `/home` and the Inventory view of
 * the General Manager's and the Executive's `/home` draw. Every figure but stock health is read
 * here, under the person's own grants; stock health is read after the page (`HomeStockHealth`).
 */
export async function InventoryHome({
  companies,
  noMovementDays,
  headingLevel = 2,
}: {
  companies: readonly HomeCompany[];
  noMovementDays: number;
  /** The level of the company's heading: 2 on `/inventory`, 3 inside a section of `/home`. */
  headingLevel?: 2 | 3;
}) {
  const t = await getTranslations('inventoryHome');
  const label = (f: InventoryHomeFigure) =>
    f === 'noMovement' ? t('figures.noMovement', { days: noMovementDays }) : t(`figures.${f}`);
  // The line that folds the figures of zero, for each number of them there can be.
  const zero = FIGURE_GROUPS.flatMap((g) => g.figures).map((_, i) => t('zero', { count: i + 1 }));
  const now = FIGURE_GROUPS.filter((g) => g.id !== LATER_GROUP).flatMap((g) => g.figures);
  const answers = await Promise.all(
    companies.map(async (c) => {
      const figures = c.figures.filter((f) => (now as readonly string[]).includes(f));
      return figures.length === 0
        ? undefined
        : readInventoryHome({ entityId: c.entityId, figures });
    }),
  );
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  const GroupHeading = headingLevel === 2 ? 'h3' : 'h4';
  return (
    <div className="flex flex-col gap-8">
      {companies.map((company, i) => {
        const answer = answers[i];
        const headingId = `inventory-home-${String(company.entityId)}`;
        const read = (figures: readonly InventoryHomeFigure[]): HomeFigure[] =>
          figures.flatMap((f) => {
            const count = answer?.ok === true ? answer.data.figures[f] : undefined;
            return count === undefined
              ? []
              : [{ key: f, label: label(f), count, href: figureHref(f, company.entityId) }];
          });
        const shown = read(company.figures);
        const drawGroup = (group: (typeof FIGURE_GROUPS)[number]) => {
          const figures = group.figures.filter((f) => company.figures.includes(f));
          // A group with nothing in it is left to the folded line under these.
          const nothing =
            group.id !== LATER_GROUP && read(figures).every((figure) => figure.count === 0);
          if (figures.length === 0 || nothing) return null;
          const groupId = `${headingId}-${group.id}`;
          return (
            <section key={group.id} aria-labelledby={groupId} className="flex flex-col gap-1">
              <GroupHeading id={groupId} className="text-text-muted font-semibold">
                {t(`groups.${group.id}`)}
              </GroupHeading>
              {group.id === LATER_GROUP ? (
                <HomeStockHealth
                  entityId={company.entityId}
                  figures={figures}
                  labels={Object.fromEntries(figures.map((f) => [f, label(f)]))}
                  hrefs={Object.fromEntries(
                    figures.map((f) => [f, figureHref(f, company.entityId)]),
                  )}
                  loading={t('loading')}
                  hiddenByCount={t('hiddenByCount')}
                  title={t(`groups.${group.id}`)}
                  zero={zero}
                />
              ) : (
                <HomeFigures label={t(`groups.${group.id}`)} figures={read(figures)} />
              )}
            </section>
          );
        };
        return (
          <section
            key={company.entityId}
            aria-labelledby={headingId}
            className="flex flex-col gap-4"
          >
            <Heading id={headingId} className={headingLevel === 2 ? 'text-h2' : 'text-h3'}>
              {company.name}
            </Heading>
            {answer !== undefined && !answer.ok ? (
              <FailureMessage failure={firstFailure(answer)} />
            ) : null}
            {answer?.ok === true && shown.every((figure) => figure.count === 0) ? (
              <p className="text-text-muted">{t('nothing')}</p>
            ) : null}
            {FIGURE_GROUPS.filter((g) => g.id !== LATER_GROUP).map(drawGroup)}
            <FoldedFigures figures={shown} names={zero} />
            {FIGURE_GROUPS.filter((g) => g.id === LATER_GROUP).map(drawGroup)}
            <p>
              <Link
                href={`/inventory/reports?company=${String(company.entityId)}` as Route}
                className="text-accent-text underline-offset-4 hover:underline"
              >
                {t('reportsLink')}
              </Link>
            </p>
          </section>
        );
      })}
    </div>
  );
}
