import { Button } from '@shakti/ui';
import { Figure, Figures } from '@shakti/ui/figure';
import { DispatchIcon } from '@shakti/ui/icons';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { dispatchHref } from '../../screens/dispatch';
import { formatCount } from '../../screens/format';
import { withQuery } from '../../screens/grown-list';
import type { HomeReach } from '../../screens/home-waiting';
import { listCompany } from '../../screens/home-work';
import { figureHref } from '../../screens/inventory-home';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { readNow, readStore } from './reads';
import { Rest } from './rest';
import { dispatchNames } from './store-manager';
import { homeWords } from './words';

// The Inventory Manager's own parts of Home (docs/runs/phase7/vs-home-work.md point 14): what is to
// be picked, oldest first, and what does not move. The whole set of figures stays at `/inventory`.

/** How many dispatches the table names before its link opens the rest. */
const ROWS = 5;

/** The dispatches to pick over the companies, the oldest first, and how many there are. */
export async function readToPick() {
  const store = await readStore();
  if (!store.ok) return { ok: false as const, failure: firstFailure(store) };
  return {
    ok: true as const,
    parts: store.data,
    count: store.data.reduce((n, s) => n + (s.figures.toPick ?? 0), 0),
    rows: store.data
      .flatMap((s) => s.toPick)
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  };
}

/** The main button: the oldest dispatch to pick, or Dispatch where none is. */
export async function StartPickingButton() {
  const t = await getTranslations('home.actions');
  const pick = await readToPick();
  const oldest = pick.ok ? pick.rows[0] : undefined;
  return (
    <Button asChild>
      <Link href={oldest === undefined ? '/inventory/dispatch' : dispatchHref(oldest.id)}>
        <DispatchIcon />
        {t(oldest === undefined ? 'openDispatch' : 'startPicking')}
      </Link>
    </Button>
  );
}

export async function ToPick({ reach }: { reach: HomeReach }) {
  const [pick, now] = await Promise.all([readToPick(), readNow()]);
  if (!pick.ok) return <FailedPart part="toPick" failure={pick.failure} />;
  if (pick.parts.length === 0) return null;
  const t = await getTranslations('home.toPick');
  const words = await homeWords(now);
  const rows = pick.rows.slice(0, ROWS);
  const name = await dispatchNames(rows, reach);
  const list = listCompany(pick.parts, reach, 'inventory-dispatch');
  return (
    <Section
      title={t('title')}
      {...(pick.count > rows.length
        ? {
            link: (
              <Rest
                href={
                  list &&
                  withQuery('/inventory/dispatch', { ...list, view: 'to_do', kind: 'to_pick' })
                }
                left={pick.count - rows.length}
              >
                {t('link', { count: formatCount(pick.count) })}
              </Rest>
            ),
          }
        : {})}
    >
      {rows.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <PlainTable
          caption={t('caption')}
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            { id: 'for', header: t('for'), primary: true, cell: name },
            {
              id: 'order',
              header: t('order'),
              phoneLabel: null,
              cell: (r) => r.soNo ?? t('transfer'),
            },
            {
              id: 'items',
              header: t('items'),
              align: 'end',
              numeric: true,
              phonePlace: 'line',
              cell: (r) => formatCount(r.lines - r.linesPicked),
            },
            {
              id: 'since',
              header: t('since'),
              align: 'end',
              numeric: true,
              phonePlace: 'end',
              cell: (r) => words.time(r.createdAt),
            },
          ]}
        />
      )}
    </Section>
  );
}

/**
 * The items with no movement for the workshop's days, a figure a company, since the report each
 * opens is of one company; nothing where every item moves. What a live count hides from who counts
 * is said to be left out.
 */
export async function NotMoving({
  reach,
  companies,
}: {
  reach: HomeReach;
  companies: Record<number, string>;
}) {
  const store = await readStore();
  if (!store.ok) return <FailedPart part="notMoving" failure={firstFailure(store)} />;
  const still = store.data.flatMap(({ entityId, figures }) =>
    (figures.noMovement ?? 0) > 0 ? [{ entityId, count: figures.noMovement ?? 0 }] : [],
  );
  const hidden = store.data.some((s) => s.hiddenByCount);
  if (still.length === 0 && !hidden) return null;
  const t = await getTranslations('home.notMoving');
  const counts = await getTranslations('inventoryHome');
  return (
    <Section title={t('title')} note={t('note', { days: WORKSHOP_DEFAULTS.stock.noMovementDays })}>
      {still.length === 0 ? null : (
        <Figures>
          {still.map(({ entityId, count }) => (
            <Figure
              key={entityId}
              label={store.data.length > 1 ? companies[entityId] : t('label')}
              value={formatCount(count)}
              {...(reach.opens(entityId, 'inventory-home')
                ? {
                    action: (
                      <Link href={figureHref('noMovement', entityId)} className={LINK}>
                        {t('link', { count })}
                      </Link>
                    ),
                  }
                : {})}
            />
          ))}
        </Figures>
      )}
      {hidden ? <p className="text-text-muted text-body-dense">{counts('hiddenByCount')}</p> : null}
    </Section>
  );
}
