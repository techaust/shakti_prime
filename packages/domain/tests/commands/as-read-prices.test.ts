// What a person read of the prices, a dealer's terms and the catalogue is what happens
// (`assertAsRead()` in the seven commands of those screens), on real Postgres: the page read as one
// person, another's change committed by the real command, then the press. Values are test data.
import {
  AsReadChange,
  DomainError,
  newId,
  PRICES_BY_OTHERS_SHOWN,
  type ItemAsRead,
  type ItemDetailDto,
  type KitDetailDto,
  type PriceListDto,
  type Principal,
} from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, testTag } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { archiveItem, createItem, updateItem } from '../../src/commands/catalogue/items';
import { createKit, updateKit } from '../../src/commands/catalogue/kits';
import { setPumpCurve } from '../../src/commands/catalogue/pump-curve';
import {
  approvePriceList,
  archivePriceList,
  createPriceList,
} from '../../src/commands/pricing/price-lists';
import { setPrice } from '../../src/commands/pricing/set-price';
import { setDealerTerms } from '../../src/commands/sales/dealer-credit';
import { istCalendarDate } from '../../src/numbering/financial-year';
import { getItem, getKit } from '../../src/queries/catalogue/catalogue-queries';
import { readPriceSheet } from '../../src/queries/pricing/price-sheet';
import { asShown } from '../as-shown';
import { expectHeldToPage } from '../held-to-page';
import { heldCommand, meets } from '../held-command';

const tag = testTag(8);
const tier = { id: newId(), code: `ar_${tag}` };
const dealer = newId();
const today = istCalendarDate(new Date());
const day = (n: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

let reader: Principal;
let other: Principal;
let pump: ItemDetailDto;
let cable: ItemDetailDto;

beforeAll(async () => {
  reader = await createTestPrincipal('executive');
  other = await createTestPrincipal('executive');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into price_tiers (id, code, name)
               values (${tier.id}, ${tier.code}, ${`As read ${tag}`})`;
      await tx`insert into accounts (id, type, name, created_by)
               values (${dealer}, 'dealer', ${`As read dealer ${tag}`}, ${reader.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
               values (${newId()}, ${dealer}, 1, ${reader.id}, ${reader.id})`;
    }),
  );
  pump = await newItem('pump');
  cable = await newItem('cable');
});

afterAll(async () => {
  await asMigrator(async (m) => {
    await m`update price_lists set archived_at = now()
             where tier_id = ${tier.id} and archived_at is null`;
    await m`update price_tiers set is_active = false, archived_at = now() where id = ${tier.id}`;
    await m`update kits set is_active = false, archived_at = coalesce(archived_at, now())
             where sku like ${`AR-${tag.toUpperCase()}-%`}`;
    await m`update items set is_active = false, archived_at = coalesce(archived_at, now())
             where sku like ${`AR-${tag.toUpperCase()}-%`}`;
  });
  await closeDb();
});

/** A press; one that gives no `seen` is made on a page opened just now. */
const act = async <T>(person: Principal, command: AnyCommand, input: unknown): Promise<T> =>
  (await executeCommand(person, {}, command, await asShown(person, command, input))) as T;

/** Such a press, with its transaction kept open. */
const held = async (person: Principal, command: AnyCommand, input: unknown) =>
  heldCommand(person, command, await asShown(person, command, input));

let made = 0;
const sku = () => `AR-${tag.toUpperCase()}-${String((made += 1))}`;
const newItem = (category: 'pump' | 'cable') => {
  const code = sku();
  return act<ItemDetailDto>(reader, createItem, {
    sku: code,
    name: `As read ${code}`,
    category,
    hsn: '8413',
    unit: 'nos',
    specs:
      category === 'cable'
        ? {}
        : { hp: 5, kw: 3.7, phase: 'three', pumpType: 'submersible', outletMm: 65, maxHeadM: 90 },
  });
};

/** The refusal of a press on a page that is no longer true. */
async function refused(pressed: Promise<unknown>) {
  const error: unknown = await pressed.then(
    () => undefined,
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) throw new Error('the press was not refused');
  expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
  return AsReadChange.parse(error.details?.asRead);
}

const byOther = { kind: 'person', name: 'test executive' };

/** Refused for want of a right, and told nothing of the record. */
async function toldNothing(pressed: Promise<unknown>) {
  const error: unknown = await pressed.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toMatch(/^(forbidden|not_found)$/);
  expect((error as DomainError).details ?? {}).not.toHaveProperty('asRead');
}

describe('pricing.list.approve', () => {
  const draft = (days: number) =>
    act<PriceListDto>(reader, createPriceList, { tierCode: tier.code, effectiveFrom: day(days) });
  const price = (by: Principal, list: string, value: string, item = pump) =>
    act(by, setPrice, { priceListId: list, itemId: item.id, price: value });
  /** What the page of the draft holds for its approver, with its question's count. */
  const pageOf = async (person: Principal, priceListId: string) => {
    const page = await executeQuery(person, {}, (ctx) =>
      readPriceSheet(ctx, { priceListId, view: 'not_priced', limit: 1 }),
    );
    return { notPriced: page.counts?.not_priced ?? -1, setByOthers: page.setByOthers ?? [] };
  };
  const stateOf = async (id: string) =>
    (
      await asMigrator(
        (m) => m<{ approved_at: Date | null }[]>`
          select approved_at from price_lists where id = ${id}`,
      )
    )[0]?.approved_at;

  it('tells of a price another person set since, and passes with what it told', async () => {
    const list = await draft(10);
    await price(other, list.id, '1000.00');
    const seen = await pageOf(reader, list.id);
    expect(seen.setByOthers).toMatchObject([{ name: pump.name, price: '1000.00' }]);
    await price(other, list.id, '900.00');

    const told = await refused(act(reader, approvePriceList, { priceListId: list.id, seen }));
    expect(told).toMatchObject({
      changed: ['setByOthers'],
      by: byOther,
      // The price it replaced is left out: a slip and its mend are one price.
      now: { setByOthers: [{ name: pump.name, price: '900.00' }] },
    });
    expect(told.now).toEqual(await pageOf(reader, list.id));
    expect(await stateOf(list.id)).toBeNull();
    await act(reader, approvePriceList, { priceListId: list.id, seen: told.now });
    expect(await stateOf(list.id)).not.toBeNull();
  });

  it('tells of an item that came to be sold since, without a price and with no name beside it', async () => {
    const list = await draft(20);
    await price(other, list.id, '1000.00');
    const seen = await pageOf(reader, list.id);
    await newItem('cable');
    const told = await refused(act(reader, approvePriceList, { priceListId: list.id, seen }));
    expect(told).toMatchObject({
      changed: ['notPriced'],
      by: null,
      at: null,
      now: { notPriced: seen.notPriced + 1 },
    });
  });

  it('is not held up by the prices the approver typed, nor by those the list was made with', async () => {
    const list = await draft(30);
    const seen = await pageOf(reader, list.id);
    expect(seen.setByOthers).toEqual([]);
    await price(reader, list.id, '1100.00');
    await act(reader, approvePriceList, { priceListId: list.id, seen });
    expect(await stateOf(list.id)).not.toBeNull();
  });

  it('shows no more than the last few, the newest first', async () => {
    const list = await draft(40);
    for (let n = 1; n <= PRICES_BY_OTHERS_SHOWN + 2; n += 1) {
      await price(other, list.id, `${String(1000 + n)}.00`, await newItem('cable'));
    }
    const { setByOthers } = await pageOf(reader, list.id);
    expect(setByOthers.map((p) => p.price)).toEqual([
      '1007.00',
      '1006.00',
      '1005.00',
      '1004.00',
      '1003.00',
    ]);
  });

  it('waits for a price that is being saved, wherever it is set, and is held to it', async () => {
    const list = await draft(50);
    const seen = await pageOf(reader, list.id);
    const saving = await held(other, setPrice, {
      priceListId: list.id,
      itemId: pump.id,
      price: '870.00',
    });
    const met = await meets(saving, () =>
      act(reader, approvePriceList, { priceListId: list.id, seen }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await stateOf(list.id)).toBeNull();
  });

  it('tells who may not approve, and who may not read prices, nothing of the draft', async () => {
    const list = await draft(60);
    const stale = await pageOf(reader, list.id);
    await price(other, list.id, '900.00');
    const press = (person: Principal) =>
      act(person, approvePriceList, { priceListId: list.id, seen: stale });
    await toldNothing(press(await createTestPrincipal('general_manager')));
    await toldNothing(press(await createTestPrincipal('inventory_manager')));
    const without = await createTestPrincipal('executive', undefined, {
      permissions: reader.permissions.filter((g) => g.key !== 'pricing.read'),
    });
    await toldNothing(press(without));
    // Whoever reads no order's amounts reads no price sheet either, also with both price rights.
    const store = await createTestPrincipal('inventory_manager');
    const given = await createTestPrincipal('inventory_manager', undefined, {
      permissions: [
        ...store.permissions,
        ...reader.permissions.filter((g) => /^pricing\.(read|write)$/.test(g.key)),
      ],
    });
    await toldNothing(press(given));
    expect(await stateOf(list.id)).toBeNull();
  });
});

describe('pricing.list.archive', () => {
  const draft = (days: number) =>
    act<PriceListDto>(reader, createPriceList, { tierCode: tier.code, effectiveFrom: day(days) });

  it('does not withdraw as a draft a list a colleague approved, until that is read', async () => {
    const list = await draft(110);
    const seen = { state: list.state };
    await act(other, approvePriceList, { priceListId: list.id });
    const told = await refused(act(reader, archivePriceList, { priceListId: list.id, seen }));
    expect(told).toMatchObject({ changed: ['state'], by: byOther, now: { state: 'scheduled' } });
    // Another list of the tier moves this one's last day: that is not who changed its state.
    await asMigrator(
      (m) => m`update price_lists set updated_by = ${reader.id} where id = ${list.id}`,
    );
    expect(
      await refused(act(reader, archivePriceList, { priceListId: list.id, seen })),
    ).toMatchObject({ by: byOther });
    await toldNothing(
      act(await createTestPrincipal('accounts'), archivePriceList, { priceListId: list.id, seen }),
    );
    await act(reader, archivePriceList, { priceListId: list.id, seen: told.now });
  });

  it('waits for an approval that is being saved, and is held to it', async () => {
    const list = await draft(120);
    const approving = await held(other, approvePriceList, { priceListId: list.id });
    const met = await meets(approving, () =>
      act(reader, archivePriceList, { priceListId: list.id, seen: { state: 'draft' } }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });
});

describe('pricing.price.set', () => {
  const draft = (days: number) =>
    act<PriceListDto>(reader, createPriceList, { tierCode: tier.code, effectiveFrom: day(days) });
  /** What the page shows beside the box of one price. */
  const beside =
    (priceListId: string, rowId: string) => (ctx: Parameters<typeof readPriceSheet>[0]) =>
      readPriceSheet(ctx, { priceListId, view: 'all', rowId, limit: 1 }).then((sheet) => ({
        state: sheet.list.state,
        price: sheet.items[0]?.price ?? null,
      }));
  /** The price, its history and what was sent of it, which a refused press leaves alone. */
  const recordOf = (priceListId: string) => () =>
    asMigrator(async (m) => ({
      prices:
        await m`select * from price_list_items where price_list_id = ${priceListId} order by id`,
      history: await m`
        select l.* from price_change_log l join price_list_items i on i.id = l.price_list_item_id
         where i.price_list_id = ${priceListId} order by l.id`,
      events: await m`
        select id from outbox_events
         where payload_json ->> 'priceListId' = ${priceListId} order by id`,
    }));
  const setting = (priceListId: string, value: string, itemId: string) => ({
    priceListId,
    itemId,
    price: value,
  });

  it('does not write over a price another person set since, the first one too', async () => {
    const list = await draft(210);
    const item = await newItem('cable');
    const { seen, told, answer } = await expectHeldToPage({
      reader,
      page: beside(list.id, item.id),
      first: {
        by: other,
        command: setPrice,
        input: { ...setting(list.id, '950.00', item.id), seen: { state: 'draft', price: null } },
      },
      second: {
        by: other,
        command: setPrice,
        input: {
          ...setting(list.id, '960.00', item.id),
          seen: { state: 'draft', price: '950.00' },
        },
      },
      press: (shown) =>
        act<{ price: string }>(reader, setPrice, {
          ...setting(list.id, '900.00', item.id),
          seen: shown,
        }),
      record: recordOf(list.id),
    });
    expect(seen).toEqual({ state: 'draft', price: null });
    expect(told).toMatchObject({ changed: ['price'], by: byOther, now: { price: '950.00' } });
    expect(answer.price).toBe('900.00');
  });

  it('of two first prices at once the second is told of the first', async () => {
    const list = await draft(220);
    const { id: kitId } = await act<KitDetailDto>(reader, createKit, {
      sku: sku(),
      name: `As read priced ${tag}`,
      components: [{ itemId: pump.id, qty: '1' }],
    });
    const seen = { state: 'draft', price: null };
    const first = { priceListId: list.id, kitId, price: '100.00', seen };
    const saving = await heldCommand(other, setPrice, first);
    const met = await meets(saving, () => act(reader, setPrice, { ...first, price: '200.00' }));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });

  it('puts no price meant for a draft on a list approved since, and names who approved it', async () => {
    const list = await draft(230);
    const item = await newItem('cable');
    await act(reader, setPrice, setting(list.id, '100.00', item.id));
    const seen = { state: 'draft', price: '100.00' };
    await act(other, approvePriceList, { priceListId: list.id });
    const stood = await recordOf(list.id)();
    const error: unknown = await act(reader, setPrice, {
      ...setting(list.id, '5.00', item.id),
      seen,
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: 'conflict',
      details: {
        reason: 'price_list_not_draft',
        asRead: { changed: ['state'], by: byOther, now: { state: 'scheduled' } },
      },
    });
    expect(await recordOf(list.id)()).toEqual(stood);
    const now = { state: 'scheduled', price: '100.00' };
    await act(reader, setPrice, { ...setting(list.id, '110.00', item.id), seen: now });
  });

  it('is not held up by a price of another item of the list', async () => {
    const list = await draft(240);
    const [mine, theirs] = [await newItem('cable'), await newItem('cable')];
    const saving = await held(other, setPrice, setting(list.id, '7.00', theirs.id));
    const met = await meets(saving, () => act(reader, setPrice, setting(list.id, '8.00', mine.id)));
    expect(met).toMatchObject({ waited: false, refused: undefined });
  });

  it('tells who may not set or read prices, or not of this list, nothing of the price', async () => {
    const list = await draft(250);
    const stale = { ...setting(list.id, '1.00', pump.id), seen: { state: 'draft', price: '2.00' } };
    const press = (person: Principal) => act(person, setPrice, stale);
    await toldNothing(press(await createTestPrincipal('general_manager')));
    await toldNothing(press(await createTestPrincipal('executive', [1])));
    const without = await createTestPrincipal('executive', undefined, {
      permissions: reader.permissions.filter((g) => g.key !== 'pricing.read'),
    });
    await toldNothing(press(without));
    const store = await createTestPrincipal('inventory_manager');
    const given = await createTestPrincipal('inventory_manager', undefined, {
      permissions: [
        ...store.permissions,
        ...reader.permissions.filter((g) => /^pricing\.(read|write)$/.test(g.key)),
      ],
    });
    await toldNothing(press(given));
  });
});

describe('sales.dealer_terms.set', () => {
  const none = { creditLimit: null, creditDays: null };
  const terms = (creditLimit: string | null, creditDays: number | null) => ({
    entityId: 1,
    accountId: dealer,
    creditLimit,
    creditDays,
  });
  const latest = async () =>
    (
      await asMigrator(
        (m) => m`select credit_limit::text, credit_days from dealer_terms
                  where account_id = ${dealer} order by created_at desc, id desc limit 1`,
      )
    )[0];

  it('tells of terms another person set since, also of the first ones', async () => {
    await act(other, setDealerTerms, { ...terms('500000.00', 30), seen: none });
    const told = await refused(
      act(reader, setDealerTerms, { ...terms('200000.00', null), seen: none }),
    );
    expect(told).toMatchObject({
      changed: ['creditLimit', 'creditDays'],
      by: byOther,
      now: { creditLimit: '500000.00', creditDays: 30 },
    });
    expect(await latest()).toEqual({ credit_limit: '500000.00', credit_days: 30 });
    await act(reader, setDealerTerms, { ...terms('200000.00', 30), seen: told.now });
    expect(await latest()).toEqual({ credit_limit: '200000.00', credit_days: 30 });
  });

  it('waits for terms that are being saved, though no row stands to lock', async () => {
    const now = { creditLimit: '200000.00', creditDays: 30 };
    const saving = await held(other, setDealerTerms, terms('300000.00', 45));
    const met = await meets(saving, () =>
      act(reader, setDealerTerms, { ...terms('250000.00', 30), seen: now }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await latest()).toEqual({ credit_limit: '300000.00', credit_days: 45 });
  });

  it('tells a person without the permission, or of another company, nothing of them', async () => {
    const press = (person: Principal) =>
      act(person, setDealerTerms, { ...terms('1.00', 1), seen: none });
    await toldNothing(press(await createTestPrincipal('tele_caller_lc', [1])));
    await toldNothing(press(await createTestPrincipal('accounts', [2])));
  });
});

describe('catalogue.item.update', () => {
  const read = (id: string) => executeQuery(reader, {}, (ctx) => getItem(ctx, { itemId: id }));
  /** The form's own input: a listing left empty is not sent. */
  const typed = ({ almmRef, ...rest }: ItemAsRead) =>
    almmRef === null ? rest : { ...rest, almmRef };
  const asForm = (item: ItemDetailDto): ItemAsRead => {
    const {
      sku: code,
      name,
      category,
      hsn,
      unit,
      isSerialTracked,
      isDcr,
      almmRef,
      specs,
      warrantyMonths,
      supplierWarrantyMonths,
      barcode,
      purchaseUnit,
      purchaseUnitFactor,
      serialPattern,
      isStocked,
    } = item;
    return {
      sku: code,
      name,
      category,
      hsn,
      unit,
      isSerialTracked,
      isDcr,
      almmRef,
      specs,
      warrantyMonths,
      supplierWarrantyMonths,
      barcode,
      purchaseUnit,
      purchaseUnitFactor,
      serialPattern,
      isStocked,
    };
  };

  it('does not put back what a colleague changed while the form was open', async () => {
    const seen = asForm(await read(cable.id));
    // Twelve digits, as a barcode has them, are compared and told as they are.
    const bought = {
      barcode: '234567890124',
      purchaseUnit: 'metre',
      purchaseUnitFactor: '12.5',
    } as const;
    const mended = { ...seen, hsn: '8544', ...bought };
    await act(other, updateItem, { itemId: cable.id, ...typed(mended) });
    const press = { itemId: cable.id, ...typed(seen), name: `${cable.name} long` };
    const told = await refused(act(reader, updateItem, { ...press, seen }));
    expect(told).toMatchObject({
      changed: ['hsn', 'barcode', 'purchaseUnit', 'purchaseUnitFactor'],
      by: byOther,
      // The figure as the page writes it, not as it is stored (12.500).
      now: { hsn: '8544', ...bought },
    });
    expect(asForm(await read(cable.id))).toEqual(mended);

    await act(reader, updateItem, {
      ...press,
      hsn: '8544',
      ...bought,
      seen: told.now,
    });
    expect(asForm(await read(cable.id))).toEqual({ ...mended, name: press.name });
  });

  it('waits for a change that is being saved, and is held to it', async () => {
    const seen = asForm(await read(cable.id));
    const saving = await held(other, updateItem, {
      itemId: cable.id,
      ...typed(seen),
      hsn: '7413',
    });
    const met = await meets(saving, () =>
      act(reader, updateItem, { itemId: cable.id, ...typed(seen), seen }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
  });

  it('takes a change that names no page, as an import sends it, and tells others nothing', async () => {
    const stale = asForm(cable);
    await toldNothing(
      act(await createTestPrincipal('tele_caller_lc'), updateItem, {
        itemId: cable.id,
        ...typed(stale),
        seen: stale,
      }),
    );
    await act(reader, updateItem, { itemId: cable.id, ...typed(stale) });
    expect((await read(cable.id)).hsn).toBe(stale.hsn);
  });
});

describe('catalogue.kit.update', () => {
  const read = (id: string) => executeQuery(reader, {}, (ctx) => getKit(ctx, { kitId: id }));
  const asForm = (kit: KitDetailDto) => ({
    sku: kit.sku,
    name: kit.name,
    components: kit.components.map(({ itemId, sku: code, name, unit, qty }) => ({
      itemId,
      sku: code,
      name,
      unit,
      qty,
    })),
  });
  const holds = (kit: { components: { itemId: string; qty: string }[] }) =>
    kit.components.map(({ itemId, qty }) => ({ itemId, qty }));
  const kitOf = async () => {
    const code = sku();
    const { id } = await act<KitDetailDto>(reader, createKit, {
      sku: code,
      name: `As read ${code}`,
      components: [
        { itemId: pump.id, qty: '1' },
        { itemId: cable.id, qty: '30' },
      ],
    });
    return read(id);
  };

  it('does not put back the lines a colleague changed when only its name was typed', async () => {
    const kit = await kitOf();
    const seen = asForm(kit);
    await act(other, updateKit, {
      kitId: kit.id,
      sku: kit.sku,
      name: kit.name,
      components: [
        { itemId: cable.id, qty: '45' },
        { itemId: pump.id, qty: '1' },
      ],
    });
    const press = { kitId: kit.id, sku: kit.sku, name: `${kit.name} new` };
    const told = await refused(act(reader, updateKit, { ...press, components: holds(seen), seen }));
    expect(told).toMatchObject({ changed: ['components'], by: byOther });
    const now = told.now as ReturnType<typeof asForm>;
    expect(holds(now)).toContainEqual({ itemId: cable.id, qty: '45.000' });

    // The order of its lines is no fact of it, on either side.
    const turned = { ...now, components: now.components.toReversed() };
    await act(reader, updateKit, { ...press, components: holds(now), seen: turned });
    expect((await read(kit.id)).name).toBe(press.name);
  });

  it('names nobody for an item that only bears another name, and the kit’s editor for its lines', async () => {
    const part = await newItem('cable');
    const kit = await kitOf();
    const base = { kitId: kit.id, sku: kit.sku, name: kit.name };
    await act(reader, updateKit, { ...base, components: [{ itemId: part.id, qty: '1' }] });
    const seen = asForm(await read(kit.id));
    await asMigrator((m) => m`update items set name = 'Named anew' where id = ${part.id}`);
    const press = { ...base, components: holds(seen), seen };
    expect(await refused(act(reader, updateKit, press))).toMatchObject({
      changed: ['components'],
      by: null,
      at: null,
      now: { components: [{ name: 'Named anew' }] },
    });
    await act(other, updateKit, { ...base, components: [{ itemId: part.id, qty: '2' }] });
    expect(await refused(act(reader, updateKit, press))).toMatchObject({ by: byOther });
  });

  it('tells of the change before an item that left the catalogue with it', async () => {
    const gone = await newItem('cable');
    const kit = await kitOf();
    const withGone = [...holds(kit), { itemId: gone.id, qty: '1' }];
    const base = { kitId: kit.id, sku: kit.sku, name: kit.name };
    await act(reader, updateKit, { ...base, components: withGone });
    const seen = asForm(await read(kit.id));
    await act(other, updateKit, { ...base, components: holds(kit) });
    await act(other, archiveItem, { itemId: gone.id });
    const told = await refused(act(reader, updateKit, { ...base, components: withGone, seen }));
    expect(told.changed).toEqual(['components']);
  });

  it('waits for a change that is being saved, and tells others nothing', async () => {
    const kit = await kitOf();
    const seen = asForm(kit);
    const base = { kitId: kit.id, sku: kit.sku };
    const saving = await held(other, updateKit, {
      ...base,
      name: 'As read other name',
      components: holds(kit),
    });
    const press = { ...base, name: kit.name, components: holds(kit), seen };
    const met = await meets(saving, () => act(reader, updateKit, press));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    await toldNothing(act(await createTestPrincipal('tele_caller_lc'), updateKit, press));
  });
});

describe('catalogue.pump_curve.set', () => {
  const points = (head: string) => [
    { flowLph: '1000.00', headM: head },
    { flowLph: '5000.00', headM: '20.00' },
  ];

  it('tells of a curve another person set since, also of the first one', async () => {
    await act(other, setPumpCurve, { itemId: pump.id, points: points('60.00') });
    const press = { itemId: pump.id, points: points('58.00') };
    const told = await refused(act(reader, setPumpCurve, { ...press, seen: { curve: [] } }));
    expect(told).toMatchObject({
      changed: ['curve'],
      by: byOther,
      now: {
        curve: [
          { flowLph: '1000', headM: '60' },
          { flowLph: '5000', headM: '20' },
        ],
      },
    });
    await act(reader, setPumpCurve, { ...press, seen: told.now });
  });

  it('waits for a curve that is being saved, and tells others nothing', async () => {
    const seen = { curve: points('58.00') };
    const saving = await held(other, setPumpCurve, {
      itemId: pump.id,
      points: points('70.00'),
    });
    const press = { itemId: pump.id, points: points('50.00'), seen };
    const met = await meets(saving, () => act(reader, setPumpCurve, press));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    await toldNothing(act(await createTestPrincipal('tele_caller_lc'), setPumpCurve, press));
  });
});
