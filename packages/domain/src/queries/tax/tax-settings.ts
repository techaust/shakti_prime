import { type TakeBackDto, TaxSettingsDto } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { lastDayBefore } from '../../tax/last-day';
import { planTakeBack, type TaxPeriod } from '../../tax/periods';
import { sameRate, sameSplit } from '../../tax/same-terms';

/**
 * Whether the request acts for every active company (`app.request_covers_group()`), as a change
 * to a shared price list, a GST rate or a composite split needs (AUDIT H2, 0048).
 */
export async function requestCoversAllCompanies(ctx: Pick<RequestContext, 'tx'>): Promise<boolean> {
  const rows = (await ctx.tx.execute(sql`select app.request_covers_group() as ok`)) as unknown as {
    ok: boolean;
  }[];
  return rows[0]?.ok === true;
}

/** The most rows the screen lists of either table; the group's rates run to a few hundred. */
const MOST = 2000;

/** The rates and splits this caller may take back: none to one who may not change them from here. */
async function unusedRows(ctx: Pick<RequestContext, 'tx'>): Promise<ReadonlySet<string>> {
  const rows = (await ctx.tx.execute(sql`select app.unused_tax_rows() as id`)) as unknown as {
    id: string;
  }[];
  return new Set(rows.map((r) => r.id));
}

/** The rows of each code or item, or of each business line. */
function byTarget<T>(
  rows: readonly T[],
  target: (row: T) => string | null,
): Map<string | null, T[]> {
  const groups = new Map<string | null, T[]>();
  for (const row of rows) {
    const key = target(row);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return groups;
}

/** What taking `row` back would leave among the others of its code, item or business line. */
function takeBackOf<T extends TaxPeriod>(
  row: T,
  others: readonly T[],
  sameTerms: (a: T, b: T) => boolean,
  unused: ReadonlySet<string>,
): TakeBackDto | null {
  if (!unused.has(row.id)) return null;
  const { goesOn } = planTakeBack(others, row, sameTerms, (p) => unused.has(p.id));
  return {
    goesOnId: goesOn?.period.id ?? null,
    goesOnLastDay: goesOn === null ? null : lastDayBefore(goesOn.effectiveTo),
  };
}

/**
 * Settings › Tax (SAL-02, ADR 0007): every GST rate by HSN code or item, and every
 * composite-supply rule by segment, each with its first and last day, newest first within its code,
 * and what taking it back would leave when nobody has used it. The tables carry no company: every
 * reader with a request context reads the same rows.
 */
export async function readTaxSettings(ctx: Pick<RequestContext, 'tx'>): Promise<TaxSettingsDto> {
  const tr = schema.taxRates;
  const i = schema.items;
  const rates = await ctx.tx
    .select({
      id: tr.id,
      hsn: tr.hsn,
      itemId: tr.itemId,
      ratePct: tr.ratePct,
      effectiveFrom: tr.effectiveFrom,
      effectiveTo: tr.effectiveTo,
      plannedTo: tr.plannedTo,
      sourceRef: tr.sourceRef,
      itemSku: i.sku,
      itemName: i.name,
    })
    .from(tr)
    .leftJoin(i, eq(i.id, tr.itemId))
    .orderBy(asc(tr.hsn), asc(i.sku), desc(tr.effectiveFrom), asc(tr.id))
    .limit(MOST);
  const cr = schema.compositeSupplyRules;
  const compositeRules = await ctx.tx
    .select({
      id: cr.id,
      segment: cr.segment,
      goodsSharePct: cr.goodsSharePct,
      servicesSharePct: cr.servicesSharePct,
      goodsRatePct: cr.goodsRatePct,
      servicesRatePct: cr.servicesRatePct,
      effectiveFrom: cr.effectiveFrom,
      effectiveTo: cr.effectiveTo,
      plannedTo: cr.plannedTo,
    })
    .from(cr)
    .orderBy(asc(cr.segment), desc(cr.effectiveFrom), asc(cr.id))
    .limit(MOST);
  const coversAllCompanies = await requestCoversAllCompanies(ctx);
  const unused = coversAllCompanies ? await unusedRows(ctx) : new Set<string>();
  const ratesOf = byTarget(rates, (r) => r.hsn ?? r.itemId);
  const rulesOf = byTarget(compositeRules, (r) => r.segment);
  return TaxSettingsDto.parse({
    rates: rates.map(({ effectiveTo, plannedTo, ...rate }) => ({
      ...rate,
      lastDay: lastDayBefore(effectiveTo),
      takeBack: takeBackOf(
        { ...rate, effectiveTo, plannedTo },
        ratesOf.get(rate.hsn ?? rate.itemId) ?? [],
        sameRate,
        unused,
      ),
    })),
    compositeRules: compositeRules.map(({ effectiveTo, plannedTo, ...rule }) => ({
      ...rule,
      lastDay: lastDayBefore(effectiveTo),
      takeBack: takeBackOf(
        { ...rule, effectiveTo, plannedTo },
        rulesOf.get(rule.segment) ?? [],
        sameSplit,
        unused,
      ),
    })),
    coversAllCompanies,
  });
}
