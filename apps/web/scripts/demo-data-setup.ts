// What the demo data's first quote, first purchase and first day at work need beside its items and
// people (docs/runs/phase7/fu-first-morning.md point 5): a GST rate for each demo item, the curves
// of its pumps, a hub with its bins, two vendors with what they supply, a shift and a kind of leave
// with the demo people on the staff list, and some stock with and without serial numbers. Every
// number is invented and none is close to a real one: a rate of 10 % is no rate of GST. They stand
// on the demo records alone, so nothing here ever prices, taxes or stocks a real item; and like the
// rest of the set they go only where `demo-data-target.ts` lets them.
import { DomainError, type StaffRoleKey } from '@shakti/contracts';
import {
  adjustLeave,
  adjustStock,
  archiveHub,
  archiveVendor,
  createBin,
  createEmployee,
  createHub,
  createVendor,
  deactivateEmployee,
  getItem,
  getVendor,
  listEmployees,
  listHubs,
  listLeaveTypes,
  listShifts,
  listStockBalances,
  listVendors,
  readTaxSettings,
  setItemVendor,
  setLeaveType,
  setPumpCurve,
  setShift,
  setTaxRate,
} from '@shakti/domain';
import type { Runner } from './demo-data-loader';

/** What the set-up holds, by the keys of the set's items. */
export interface DemoSetup {
  /** The company whose stock and staff the set keeps. */
  entityId: number;
  /** One made-up GST rate for every demo item, on the item itself and never on an HSN code. */
  taxRatePct: string;
  taxSource: string;
  /** Head and flow of each demo pump, by rising flow. */
  curves: Record<string, { flowLph: string; headM: string }[]>;
  hub: { code: string; name: string; address: string; stateCode: string; pinCode: string };
  bin: string;
  vendors: { name: string; items: string[] }[];
  stock: ({ item: string } & ({ qty: string } | { serials: string[] }))[];
  shift: string;
  leave: { name: string; days: number };
}

const NOTE = 'Demo stock';

/** Every bin of the demo hub that holds something, with what it holds. */
async function heldThere(r: Runner, setup: DemoSetup, hubId: string) {
  const page = await r.read(
    'demoData.stock',
    (ctx) => listStockBalances(ctx, { entityId: setup.entityId, hubId, limit: 100 }),
    [setup.entityId],
  );
  return page.items;
}

async function demoHub(r: Runner, setup: DemoSetup) {
  const { hubs } = await r.read('demoData.hubs', (ctx) => listHubs(ctx, { includeArchived: true }));
  return hubs.find((h) => h.code.toLowerCase() === setup.hub.code.toLowerCase());
}

async function demoVendor(r: Runner, name: string) {
  const page = await r.read('demoData.vendors', (ctx) =>
    listVendors(ctx, { q: name, includeArchived: true, limit: 200 }),
  );
  return page.items.find((v) => v.name === name);
}

/** The items' tax, the pumps' curves, the hub, the vendors and the stock. */
export async function loadDemoGoods(
  r: Runner,
  setup: DemoSetup,
  itemIds: ReadonlyMap<string, string>,
  today: string,
  log: (line: string) => void,
): Promise<void> {
  const idOf = (key: string) => {
    const id = itemIds.get(key);
    if (id === undefined) throw new Error(`the set has no item ${key}`);
    return id;
  };

  const { rates } = await r.read('demoData.tax', (ctx) => readTaxSettings(ctx));
  const taxed = new Set(rates.map((rate) => rate.itemId));
  for (const [key, itemId] of itemIds) {
    if (taxed.has(itemId)) continue;
    await r.run(setTaxRate, {
      itemId,
      ratePct: setup.taxRatePct,
      effectiveFrom: today,
      sourceRef: setup.taxSource,
    });
    log(`a made-up GST rate for ${key}`);
  }

  for (const [key, points] of Object.entries(setup.curves)) {
    const itemId = idOf(key);
    const { curve } = await r.read('demoData.item', (ctx) => getItem(ctx, { itemId }));
    if (curve.length > 0) continue;
    await r.run(setPumpCurve, { itemId, points });
    log(`the curve of ${key}`);
  }

  for (const vendor of setup.vendors) {
    const found = await demoVendor(r, vendor.name);
    const vendorId =
      found?.id ??
      ((await r.run(createVendor, { name: vendor.name, stateCode: setup.hub.stateCode })) as {
        id: string;
      }).id;
    const sheet = await r.read('demoData.vendor', (ctx) => getVendor(ctx, { vendorId }));
    const supplied = new Set(sheet.items.map((i) => i.itemId));
    for (const key of vendor.items) {
      const itemId = idOf(key);
      if (supplied.has(itemId)) continue;
      await r.run(setItemVendor, { vendorId, itemId });
    }
    if (found === undefined) log(`the vendor ${vendor.name}`);
  }

  if ((await demoHub(r, setup)) !== undefined) return;
  // The stock comes with its hub, once: what a reviewer sells from it is not filled up again.
  const hub = (await r.run(createHub, { ...setup.hub, kind: 'godown' })) as { id: string };
  const { bins } = (await r.run(createBin, {
    hubId: hub.id,
    code: setup.bin,
    kind: 'storage',
  })) as { bins?: { id: string; code: string }[] };
  const binId =
    bins?.find((b) => b.code === setup.bin)?.id ??
    (await demoHub(r, setup))?.bins.find((b) => b.code === setup.bin)?.id;
  log(`the hub ${setup.hub.code} with its bins`);
  for (const { item, ...what } of setup.stock) {
    await r.run(
      adjustStock,
      {
        entityId: setup.entityId,
        itemId: idOf(item),
        binId,
        adjustment: 'gain',
        note: NOTE,
        ...('serials' in what ? { serialNos: what.serials } : { qty: what.qty }),
      },
      [setup.entityId],
    );
  }
  log(`stock of ${String(setup.stock.length)} items in ${setup.bin}`);
}

/** A person of the set who can sign in, for the staff list. */
export interface DemoStaff {
  userId: string;
  name: string;
  roleKey: StaffRoleKey;
}

/** The shift, the kind of leave, and each person on the staff list with their days. */
export async function loadDemoStaff(
  r: Runner,
  setup: DemoSetup,
  people: readonly DemoStaff[],
  today: string,
  log: (line: string) => void,
): Promise<void> {
  const { entityId } = setup;
  const { shifts } = await r.read('demoData.shifts', (ctx) =>
    listShifts(ctx, { includeArchived: true }),
  );
  const shiftId =
    shifts.find((s) => s.name === setup.shift && s.entityId === entityId)?.id ??
    ((await r.run(setShift, {
      entityId,
      name: setup.shift,
      startTime: '10:00',
      endTime: '18:00',
      lunchMinutes: 30,
      graceMinutes: 15,
      weeklyOffDays: [7],
    })) as { id: string }).id;
  const { leaveTypes } = await r.read('demoData.leave', (ctx) =>
    listLeaveTypes(ctx, { includeArchived: true }),
  );
  const leaveTypeId =
    leaveTypes.find((l) => l.name === setup.leave.name && l.entityId === entityId)?.id ??
    ((await r.run(setLeaveType, {
      entityId,
      name: setup.leave.name,
      daysPerYear: setup.leave.days,
      carriesForward: false,
      paid: true,
    })) as { id: string }).id;

  let added = 0;
  for (const person of people) {
    // The Executive reviewer keeps no hours.
    if (person.roleKey === 'executive') continue;
    const listed = await staffNamed(r, setup, person.name);
    if (listed.length > 0) continue;
    const employee = (await r.run(
      createEmployee,
      { entityId, userId: person.userId, name: person.name, shiftId, joinedOn: today },
      [entityId],
    )) as { id: string };
    await r.run(
      adjustLeave,
      {
        employeeId: employee.id,
        leaveTypeId,
        kind: 'grant',
        days: setup.leave.days,
        reason: 'Demo days',
      },
      [entityId],
    );
    added += 1;
  }
  if (added > 0) log(`${String(added)} people on the staff list, with ${setup.shift}`);
}

async function staffNamed(r: Runner, { entityId }: DemoSetup, name: string) {
  const page = await r.read(
    'demoData.staff',
    (ctx) => listEmployees(ctx, { q: name, includeLeft: true, limit: 200 }),
    [entityId],
  );
  return page.items.filter((e) => e.name === name && e.entityId === entityId);
}

/**
 * Takes the set-up off, before the items and the accounts go: the stock is written off, the hub and
 * the vendors archived, the people's staff records ended, the shift and the kind of leave taken out
 * of use. Stock that is held for an order or on the road stays, and its hub with it; the log says
 * so. A rate and a curve stay on their archived item, which nobody can sell.
 */
export async function removeDemoSetup(
  r: Runner,
  setup: DemoSetup,
  people: readonly string[],
  today: string,
  log: (line: string) => void,
): Promise<void> {
  const { entityId } = setup;
  const hub = await demoHub(r, setup);
  if (hub?.archivedAt === null) {
    const serials = new Map(
      setup.stock.flatMap((s) => ('serials' in s ? [[s.item, s.serials] as const] : [])),
    );
    for (const held of await heldThere(r, setup, hub.id)) {
      const out = { entityId, itemId: held.itemId, binId: held.binId, adjustment: 'loss', note: NOTE };
      const what = held.isSerialTracked
        ? [...serials.values()].flat().map((serialNo) => ({ serialNos: [serialNo] }))
        : [{ qty: held.onHand }];
      for (const gone of what) {
        await unlessRefused(() => r.run(adjustStock, { ...out, ...gone }, [entityId]));
      }
    }
    const left = await heldThere(r, setup, hub.id);
    if (left.length > 0) log(`the hub ${hub.code} stays: it still holds stock in use`);
    else if (await unlessRefused(() => r.run(archiveHub, { hubId: hub.id }))) {
      log(`archived the hub ${hub.code}`);
    }
  }
  for (const { name } of setup.vendors) {
    const vendor = await demoVendor(r, name);
    if (vendor?.isActive !== true) continue;
    await r.run(archiveVendor, { vendorId: vendor.id });
    log(`archived the vendor ${name}`);
  }
  for (const name of people) {
    for (const employee of await staffNamed(r, setup, name)) {
      if (!employee.active || employee.leftOn !== null) continue;
      await r.run(deactivateEmployee, { id: employee.id, leftOn: today }, [entityId]);
    }
  }
  const { shifts } = await r.read('demoData.shifts', (ctx) => listShifts(ctx, {}));
  for (const { archivedAt, updatedAt, ...shift } of shifts) {
    if (shift.name !== setup.shift || shift.entityId !== entityId || archivedAt !== null) continue;
    await r.run(setShift, { ...shift, archived: true, expectedUpdatedAt: updatedAt });
  }
  const { leaveTypes } = await r.read('demoData.leave', (ctx) => listLeaveTypes(ctx, {}));
  for (const { archivedAt, updatedAt, ...kind } of leaveTypes) {
    if (kind.name !== setup.leave.name || kind.entityId !== entityId || archivedAt !== null) continue;
    await r.run(setLeaveType, { ...kind, archived: true, expectedUpdatedAt: updatedAt });
  }
}

/** Whether a change went through; one the domain refuses leaves the record as it is. */
async function unlessRefused(change: () => Promise<unknown>): Promise<boolean> {
  try {
    await change();
    return true;
  } catch (e) {
    if (e instanceof DomainError) return false;
    throw e;
  }
}
