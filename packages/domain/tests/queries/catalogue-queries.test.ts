import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { runCommand } from '../../src/command/run-command';
import { approvePriceList, createPriceList } from '../../src/commands/pricing/price-lists';
import { setPrice } from '../../src/commands/pricing/set-price';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { getItem, getKit, listKits } from '../../src/queries/catalogue/catalogue-queries';
import { listItems } from '../../src/queries/catalogue/list-items';
import { listKitPrices, listPriceChanges } from '../../src/queries/pricing/price-history';
import { readTaxSettings } from '../../src/queries/tax/tax-settings';
import { asShown } from '../as-shown';

afterAll(closeDb);

// The catalogue is shared and never cleaned, so this run's rows carry a tag in their code and
// name, and each list is read with a filter on the tag.
const tag = testTag(8).toUpperCase();
/** The items of the last case, which the lists above are not read of. */
const slipTag = testTag(8).toUpperCase();
const ids = {
  pumpA: newId(),
  pumpB: newId(),
  cable: newId(),
  archived: newId(),
  kit: newId(),
  kitArchived: newId(),
  sharedList: newId(),
  entity2List: newId(),
  nextList: newId(),
  withdrawnList: newId(),
  draftList: newId(),
};
/** A tier of this run's own: only one approved list a tier and company may stand on a day. */
const tier = { id: newId(), code: `cq_${tag.toLowerCase()}` };
/** Another, for the lists the commands make, and the items typed on them. */
const draftTier = { id: newId(), code: `cd_${tag.toLowerCase()}` };
const slips = { typed: newId(), undone: newId(), left: newId(), added: newId() };
const PUMP_SPECS = {
  hp: 5,
  kw: 3.7,
  phase: 'three',
  pumpType: 'submersible',
  outletMm: 65,
  maxHeadM: 90,
};
let exec: Principal;
let priceReader: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  priceReader = await createTestPrincipal('tele_caller_cc', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, specs_json) values
        (${ids.pumpA}, ${`Q-${tag}-B`}, ${`${tag} alpha pump`}, 'pump', '8413', 'nos',
          ${tx.json(PUMP_SPECS)}),
        (${ids.pumpB}, ${`Q-${tag}-A`}, ${`${tag} beta pump`}, 'pump', '8413', 'nos', '{}'),
        (${ids.cable}, ${`Q-${tag}-C`}, ${`${tag} cable`}, 'cable', '8544', 'metre', '{}')`;
      await tx`insert into items (id, sku, name, category, hsn, archived_at, is_active) values
        (${ids.archived}, ${`Q-${tag}-Z`}, ${`${tag} old pump`}, 'pump', '8413', now(), false)`;
      await tx`insert into pump_curves (id, item_id, head_m, flow_lph) values
        (${newId()}, ${ids.pumpA}, 90.00, 0.00), (${newId()}, ${ids.pumpA}, 45.50, 6000.00)`;
      await tx`insert into kits (id, sku, name) values (${ids.kit}, ${`Q-${tag}-K`}, ${`${tag} kit`})`;
      await tx`insert into kits (id, sku, name, archived_at, is_active) values
        (${ids.kitArchived}, ${`Q-${tag}-KZ`}, ${`${tag} old kit`}, now(), false)`;
      await tx`insert into kit_components (id, kit_id, item_id, qty) values
        (${newId()}, ${ids.kit}, ${ids.pumpA}, 1.000), (${newId()}, ${ids.kit}, ${ids.cable}, 30.500)`;
      await tx`insert into price_tiers (id, code, name) values (${tier.id}, ${tier.code}, ${`Tier ${tag}`}),
        (${draftTier.id}, ${draftTier.code}, ${`Draft tier ${tag}`})`;
      for (const [name, id] of Object.entries(slips)) {
        await tx`insert into items (id, sku, name, category, hsn, unit, specs_json) values
          (${id}, ${`QD-${slipTag}-${name}`}, ${`Slip ${slipTag} ${name}`}, 'cable', '8544', 'metre', '{}')`;
      }
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, effective_to, approved_by, approved_at) values
        (${ids.sharedList}, ${tier.id}, null, 1, '2026-04-01', '2099-01-01', ${exec.id}, now()),
        (${ids.nextList}, ${tier.id}, null, 2, '2099-01-01', '2099-06-01', ${exec.id}, now()),
        (${ids.withdrawnList}, ${tier.id}, null, 3, '2099-06-01', null, ${exec.id}, now()),
        (${ids.draftList}, ${tier.id}, null, 4, '2099-03-01', null, null, null),
        (${ids.entity2List}, ${tier.id}, 2, 1, '2026-04-01', null, ${exec.id}, now())`;
    }),
  );
  for (const [priceListId, price] of [
    [ids.sharedList, '1000.00'],
    [ids.sharedList, '1200.00'],
    [ids.entity2List, '900.00'],
  ] as const) {
    await asPrincipal(exec, async (context) =>
      runCommand(
        setPrice,
        { context, audit, outbox },
        await asShown(exec, setPrice, {
          priceListId,
          itemId: ids.pumpA,
          price,
          reason: `${tag} change`,
        }),
      ),
    );
  }
  await asPrincipal(exec, async (context) =>
    runCommand(
      setPrice,
      { context, audit, outbox },
      await asShown(exec, setPrice, {
        priceListId: ids.sharedList,
        kitId: ids.kit,
        price: '9000.00',
      }),
    ),
  );
});

afterAll(async () => {
  await asMigrator(
    (m) =>
      m`update price_lists set archived_at = now() where tier_id in (${tier.id}, ${draftTier.id}) and archived_at is null`,
  );
  await asMigrator(
    (m) =>
      m`update price_tiers set is_active = false, archived_at = now() where id in (${tier.id}, ${draftTier.id})`,
  );
});

/** Who reads the prices is a person the database knows. */
const reader = () => priceReader;

describe('listItems (Catalogue › Items)', () => {
  it('filters by part of the name or code and by category, leaving archived items out unless asked', async () => {
    const page = await asPrincipal(reader(), (ctx) => listItems(ctx, { q: tag }));
    expect(page.items.map((i) => i.id)).toEqual([ids.pumpA, ids.pumpB, ids.cable]);
    const pumps = await asPrincipal(reader(), (ctx) =>
      listItems(ctx, { q: tag, category: 'pump', includeArchived: true }),
    );
    expect(pumps.items.map((i) => i.id)).toEqual([ids.pumpA, ids.pumpB, ids.archived]);
    const byCode = await asPrincipal(reader(), (ctx) => listItems(ctx, { q: `q-${tag}-c` }));
    expect(byCode.items.map((i) => i.id)).toEqual([ids.cable]);
  });

  it('sorts on the server by any column, a page at a time without loss', async () => {
    const bySku = await asPrincipal(reader(), (ctx) =>
      listItems(ctx, { q: tag, sort: { column: 'sku', direction: 'desc' }, limit: 2 }),
    );
    expect(bySku.items.map((i) => i.sku)).toEqual([`Q-${tag}-C`, `Q-${tag}-B`]);
    const rest = await asPrincipal(reader(), (ctx) =>
      listItems(ctx, {
        q: tag,
        sort: { column: 'sku', direction: 'desc' },
        cursor: bySku.nextCursor ?? undefined,
      }),
    );
    expect(rest.items.map((i) => i.sku)).toEqual([`Q-${tag}-A`]);
    expect(rest.nextCursor).toBeNull();
    await expect(
      asPrincipal(reader(), (ctx) =>
        listItems(ctx, {
          q: tag,
          sort: { column: 'hsn', direction: 'asc' },
          cursor: bySku.nextCursor ?? undefined,
        }),
      ),
    ).rejects.toMatchObject({ code: 'validation_failed' });
  });
});

describe('item and kit sheets', () => {
  it('reads an item with its specifications and its curve by rising flow', async () => {
    const item = await asPrincipal(reader(), (ctx) => getItem(ctx, { itemId: ids.pumpA }));
    expect(item).toMatchObject({
      specs: { hp: 5, maxHeadM: 90 },
      curve: [
        { flowLph: '0', headM: '90' },
        { flowLph: '6000', headM: '45.5' },
      ],
    });
    await expect(
      asPrincipal(reader(), (ctx) => getItem(ctx, { itemId: newId() })),
    ).rejects.toMatchObject({ code: 'not_found', details: { reason: 'catalogue_item_missing' } });
  });

  it('lists kits with their component count and reads a kit with its components', async () => {
    const kits = await asPrincipal(reader(), (ctx) => listKits(ctx, { q: tag }));
    expect(kits.items).toEqual([
      expect.objectContaining({ id: ids.kit, componentCount: 2, isActive: true }),
    ]);
    const all = await asPrincipal(reader(), (ctx) =>
      listKits(ctx, { q: tag, includeArchived: true, sort: { column: 'sku', direction: 'desc' } }),
    );
    expect(all.items.map((k) => k.id)).toEqual([ids.kitArchived, ids.kit]);
    const kit = await asPrincipal(reader(), (ctx) => getKit(ctx, { kitId: ids.kit }));
    expect(kit.components.map((c) => [c.itemId, c.qty])).toEqual([
      [ids.pumpA, '1'],
      [ids.cable, '30.5'],
    ]);
  });
});

describe('listKitPrices and listPriceChanges (Price Master)', () => {
  it('lists the kits still sold with their price on one list, a kit not priced with none', async () => {
    // Every page: the database is never cleaned, so the run's kit can sort past the first page.
    const rows = [];
    let cursor: string | undefined;
    do {
      const page = await asPrincipal(reader(), (ctx) =>
        listKitPrices(ctx, { priceListId: ids.sharedList, limit: 200, cursor }),
      );
      rows.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    const mine = rows.filter((k) => k.name.startsWith(tag));
    expect(mine).toEqual([expect.objectContaining({ kitId: ids.kit, price: '9000.00' })]);
    await expect(
      asPrincipal(principalFor('field_engineer', [1]), (ctx) =>
        listKitPrices(ctx, { priceListId: ids.sharedList }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('shows an item’s changes newest first, only on the lists the reader can see', async () => {
    const all = await asPrincipal(await createTestPrincipal('tele_caller_cc', [1, 2]), (ctx) =>
      listPriceChanges(ctx, { itemId: ids.pumpA }),
    );
    expect(all.items.map((c) => [c.oldPrice, c.newPrice])).toEqual([
      [null, '900.00'],
      ['1000.00', '1200.00'],
      [null, '1000.00'],
    ]);
    expect(all.items[0]).toMatchObject({
      entityId: 2,
      reason: `${tag} change`,
      changedByName: 'test executive',
    });
    const one = await asPrincipal(reader(), (ctx) =>
      listPriceChanges(ctx, { itemId: ids.pumpA, limit: 1 }),
    );
    expect(one.items.map((c) => c.newPrice)).toEqual(['1200.00']);
    const next = await asPrincipal(reader(), (ctx) =>
      listPriceChanges(ctx, { itemId: ids.pumpA, cursor: one.nextCursor ?? undefined }),
    );
    expect(next.items.map((c) => c.newPrice)).toEqual(['1000.00']);
    const kit = await asPrincipal(reader(), (ctx) => listPriceChanges(ctx, { kitId: ids.kit }));
    expect(kit.items.map((c) => c.newPrice)).toEqual(['9000.00']);
    await expect(
      asPrincipal(principalFor('field_engineer', [1]), (ctx) =>
        listPriceChanges(ctx, { itemId: ids.pumpA }),
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('names the version of the list and the day a change counts from, and no price that never counted', async () => {
    const set = (priceListId: string, itemId: string, price: string) =>
      asPrincipal(exec, async (context) =>
        runCommand(
          setPrice,
          { context, audit, outbox },
          await asShown(exec, setPrice, { priceListId, itemId, price }),
        ),
      );
    // On the list in use, one that starts later, one withdrawn before it started, and a draft.
    await set(ids.sharedList, ids.pumpB, '10.00');
    await set(ids.nextList, ids.pumpB, '20.00');
    await set(ids.withdrawnList, ids.pumpB, '30.00');
    await set(ids.draftList, ids.pumpB, '40.00');
    await asMigrator(
      (m) => m`update price_lists set archived_at = now() where id = ${ids.withdrawnList}`,
    );
    const today = istCalendarDate(new Date());
    const { items } = await asPrincipal(reader(), (ctx) =>
      listPriceChanges(ctx, { itemId: ids.pumpB }),
    );
    expect(items.map((c) => [c.version, c.newPrice, c.countsFrom])).toEqual([
      [2, '20.00', '2099-01-01'],
      [1, '10.00', today],
    ]);
  });
});

describe('listPriceChanges of what was tried on a draft', () => {
  const later = (days: number) => istCalendarDate(new Date(Date.now() + days * 86_400_000));
  const create = (effectiveFrom: string) =>
    asPrincipal(exec, (context) =>
      runCommand(
        createPriceList,
        { context, audit, outbox },
        { tierCode: draftTier.code, effectiveFrom },
      ),
    );
  const approve = (priceListId: string) =>
    asPrincipal(exec, async (context) =>
      runCommand(
        approvePriceList,
        { context, audit, outbox },
        await asShown(exec, approvePriceList, { priceListId }),
      ),
    );
  const type = (priceListId: string, itemId: string, price: string) =>
    asPrincipal(exec, async (context) =>
      runCommand(
        setPrice,
        { context, audit, outbox },
        await asShown(exec, setPrice, { priceListId, itemId, price }),
      ),
    );
  const changesOf = async (itemId: string) =>
    (await asPrincipal(reader(), (ctx) => listPriceChanges(ctx, { itemId }))).items.map((c) => [
      c.version,
      c.oldPrice,
      c.newPrice,
      c.countsFrom,
    ]);

  it('says the price a list started with once, never the slips before it', async () => {
    const today = istCalendarDate(new Date());
    // In use, and changed while it counts: both changes stand.
    const first = await create(today);
    await type(first.id, slips.typed, '100.00');
    await type(first.id, slips.undone, '50.00');
    await type(first.id, slips.left, '70.00');
    await approve(first.id);
    // The next one: a slip and its mend, one typed and typed back, one only copied, one new.
    const next = await create(later(30));
    await type(next.id, slips.typed, '100200300.00');
    await type(next.id, slips.typed, '120.00');
    await type(next.id, slips.undone, '5000.00');
    await type(next.id, slips.undone, '50.00');
    await type(next.id, slips.added, '9.00');
    await type(next.id, slips.added, '90.00');
    await approve(next.id);
    const [a, b] = [first.version, next.version];
    expect(await changesOf(slips.typed)).toEqual([
      [b, '100.00', '120.00', later(30)],
      [a, null, '100.00', today],
    ]);
    expect(await changesOf(slips.undone)).toEqual([[a, null, '50.00', today]]);
    expect(await changesOf(slips.left)).toEqual([[a, null, '70.00', today]]);
    expect(await changesOf(slips.added)).toEqual([[b, null, '90.00', later(30)]]);

    // Approved and waiting for its day: a change of it is still the one price it starts with.
    await type(next.id, slips.typed, '125.00');
    // On the list in use each change counted from its own day.
    await type(first.id, slips.typed, '101.00');
    await type(first.id, slips.typed, '102.00');
    expect(await changesOf(slips.typed)).toEqual([
      [a, '101.00', '102.00', today],
      [a, '100.00', '101.00', today],
      [b, '100.00', '125.00', later(30)],
      [a, null, '100.00', today],
    ]);
    // A page at a time, the same rows.
    const one = await asPrincipal(reader(), (ctx) =>
      listPriceChanges(ctx, { itemId: slips.typed, limit: 2 }),
    );
    const rest = await asPrincipal(reader(), (ctx) =>
      listPriceChanges(ctx, { itemId: slips.typed, cursor: one.nextCursor ?? undefined }),
    );
    expect([...one.items, ...rest.items].map((c) => c.newPrice)).toEqual([
      '102.00',
      '101.00',
      '125.00',
      '100.00',
    ]);
  });
});

describe('readTaxSettings (Settings › Tax)', () => {
  it('reads rates with their item and composite rules, for any reader with a context', async () => {
    const settings = await asPrincipal(principalFor('accounts', [1]), (ctx) =>
      readTaxSettings(ctx),
    );
    expect(Array.isArray(settings.rates)).toBe(true);
    expect(Array.isArray(settings.compositeRules)).toBe(true);
    expect(settings.coversAllCompanies).toBe(false);
    const all = await asPrincipal(principalFor('accounts'), (ctx) => readTaxSettings(ctx));
    expect(all.coversAllCompanies).toBe(true);
    for (const rate of settings.rates) {
      expect(rate.hsn === null).toBe(rate.itemId !== null);
    }
  });
});
