// J8's journey fixtures (`e2e/dispatch-gates.spec.ts`), written by the seed on the host as the
// table owner after the stock, purchase order and dispatch journeys, once per database: per
// journey project, in company 1 and the stock journey's godown,
// - a confirmed order of a pump whose customer's loan is sanctioned and waits for its payout (the
//   dispatch's gate is the payout), its stock held for it;
// - a confirmed order of one made-in-India (DCR) panel, its serial in stock with no certificate
//   number and held for it, and its PM Surya Ghar project at the Material stage;
// - a purchase order of one DCR panel, approved and sent, for the Inventory Manager to receive.
// Its payments are planned and the one due on confirmation paid, so FN1's gate is clear. Every
// name, number and amount here is a test value for these journeys alone, never client data.
import { newId } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { PROJECTS, STOCK_JOURNEY, type ProjectName } from '../support/users';
import { PROCUREMENT_IDS } from './procurement';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const P = '01990000-0000-7000-8000-0000e2e8';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;
const per = (base: number, project: ProjectName): string => id(base + PROJECTS.indexOf(project));
const byProject = <T>(make: (project: ProjectName) => T): Record<ProjectName, T> =>
  Object.fromEntries(PROJECTS.map((p) => [p, make(p)])) as Record<ProjectName, T>;
const suffix = (project: ProjectName): string => String(PROJECTS.indexOf(project) + 1);

/** The names, numbers and fixed ids the journeys look for. */
export const GATES_JOURNEY = {
  entityId: STOCK_JOURNEY.entityId,
  loanCustomer: 'Journey loan farm',
  panelCustomer: 'Journey panel rooftop',
  village: 'Journey gate village',
  lender: 'Journey gramin bank',
  pump: { id: id(0x0001), rate: id(0x0002), sku: 'JRN-GATE-PMP', name: 'Journey gated pump' },
  panel: {
    id: id(0x0003),
    rate: id(0x0004),
    sku: 'JRN-GATE-PNL',
    name: 'Journey DCR panel',
    almmRef: 'ALMM-JRN-0001',
  },
  loanOrders: byProject((p) => per(0x0010, p)),
  loanOrderNo: byProject((p) => `JRN/SO/2098-99/G00${suffix(p)}`),
  panelOrders: byProject((p) => per(0x0020, p)),
  panelOrderNo: byProject((p) => `JRN/SO/2098-99/G01${suffix(p)}`),
  projects: byProject((p) => per(0x0030, p)),
  projectNo: byProject((p) => `JRN/PRJ/2098-99/018${suffix(p)}`),
  /** The panel serial each project sends, and the certificate number recorded on it. */
  serial: byProject((p) => `JDG-S-010${suffix(p)}`),
  certificate: byProject((p) => `DCR/JRN/2026/00${suffix(p)}`),
  purchaseOrders: byProject((p) => per(0x0040, p)),
  purchaseOrderNo: byProject((p) => `JRN/PO/2026-27/018${suffix(p)}`),
  /** The panel serial each project receives, and its certificate number. */
  receivedSerial: byProject((p) => `JDG-R-010${suffix(p)}`),
  receivedCertificate: byProject((p) => `DCR/JRN/2026/01${suffix(p)}`),
} as const;

const SEEDED_AT = '2026-04-01T10:00:00+05:30';

/** Stock gained into a bin through the ledger, as the Executive would adjust it. */
async function gain(m: Sql, by: string, line: Record<string, unknown>): Promise<void> {
  const e = GATES_JOURNEY.entityId;
  await m.begin(async (tx) => {
    await tx`select set_config('app.user_id', ${by}, true),
                    set_config('app.entity_ids', ${`{${String(e)}}`}, true),
                    set_config('app.permissions', 'inventory.stock.adjust:entity', true)`;
    await tx`select app.stock_move(${tx.json([
      { reason: 'adjust_gain', entity_id: e, unit_cost: '100.0000', ...line },
    ])})`;
  });
}

export async function ensureDispatchGateJourneys(people: {
  executive: string;
  projectManager: string;
  gm: string;
}): Promise<void> {
  const g = GATES_JOURNEY;
  const e = g.entityId;
  await asMigrator(async (m) => {
    const [hub] = await m<{ id: string }[]>`
      select id from warehouses where code = ${STOCK_JOURNEY.hub.code}`;
    const [bin] = await m<{ id: string }[]>`
      select b.id from bins b join warehouses w on w.id = b.warehouse_id
       where w.code = ${STOCK_JOURNEY.hub.code} and b.code = ${STOCK_JOURNEY.bins[0]}`;
    if (hub === undefined || bin === undefined) {
      throw new Error('the stock journeys make the godown first');
    }
    await m.begin(async (tx) => {
      await tx`insert into items (id, sku, name, category, hsn, unit, is_serial_tracked, is_dcr, almm_ref) values
        (${g.pump.id}, ${g.pump.sku}, ${g.pump.name}, 'pump', '8413', 'nos', false, false, null),
        (${g.panel.id}, ${g.panel.sku}, ${g.panel.name}, 'solar_module', '8541', 'nos', true, true,
         ${g.panel.almmRef})
        on conflict (id) do nothing`;
      await tx`insert into tax_rates (id, item_id, rate_pct, effective_from, source_ref) values
        (${g.pump.rate}, ${g.pump.id}, 12.00, '2026-04-01', 'journeys'),
        (${g.panel.rate}, ${g.panel.id}, 12.00, '2026-04-01', 'journeys')
        on conflict (id) do nothing`;
    });

    for (const project of PROJECTS) {
      const loanOrder = g.loanOrders[project];
      const [made] = await m<{ n: number }[]>`
        select count(*)::int as n from sales_orders where id = ${loanOrder}`;
      if ((made?.n ?? 0) === 1) continue;
      const i = PROJECTS.indexOf(project);
      await gain(m, people.executive, { item_id: g.pump.id, to_bin_id: bin.id, qty: '1' });
      await gain(m, people.executive, {
        item_id: g.panel.id,
        to_bin_id: bin.id,
        qty: '1',
        serial_no: g.serial[project],
      });

      await m.begin(async (tx) => {
        const customer = async (n: number, name: string, type: string, siteType: string) => {
          const account = id(n + i);
          const site = id(n + 0x10 + i);
          await tx`insert into accounts (id, type, name, created_by)
            values (${account}, ${type}, ${name}, ${people.executive})`;
          await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
            values (${id(n + 0x20 + i)}, ${account}, ${e}, ${people.executive}, ${people.executive})`;
          await tx`insert into customer_sites (id, account_id, type, village, district, pin, created_by)
            values (${site}, ${account}, ${siteType}, ${g.village}, 'Jaipur', '303702', ${people.executive})`;
          return { account, site, type };
        };
        const order = async (
          orderId: string,
          soNo: string,
          who: { account: string; site: string; type: string },
          itemId: string,
          sku: string,
          name: string,
          total: string,
        ) => {
          await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
                     tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
                     tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
            values (${orderId}, ${e}, ${soNo}, '2098-99', ${who.account}, ${who.type}, ${who.site},
                    ${tierId('retail')}, '08', 'intra', 'confirmed', ${total}, 0, 0, 0, 0, 0, ${total},
                    now(), ${people.executive}, ${people.executive})`;
          await tx`insert into payment_milestones (id, entity_id, sales_order_id, seq, key, label, amount,
                     paid_amount, due_rule, state, created_by)
            values (${newId()}, ${e}, ${orderId}, 1, 'advance', 'Advance', ${total}, ${total},
                    'on_confirmation', 'paid', ${people.executive})`;
          const lineId = newId();
          await tx`insert into sales_order_lines (id, entity_id, sales_order_id, position, item_id, sku,
                     description, unit, qty, unit_price, hsn, tax_rate_pct, tax_rate_id, taxable_value,
                     cgst, sgst, igst, line_total)
            select ${lineId}, ${e}, ${orderId}, 1, ${itemId}, ${sku}, ${name}, 'nos', 1, 0, i.hsn,
                   12.00, r.id, ${total}, 0, 0, 0, ${total}
              from items i join tax_rates r on r.item_id = i.id
             where i.id = ${itemId}`;
          await tx`insert into reservation_needs (id, entity_id, sales_order_id, sales_order_line_id,
                     item_id, qty_needed, qty_backordered, queued_at)
            values (${newId()}, ${e}, ${orderId}, ${lineId}, ${itemId}, 1, 0, now())`;
          await tx`insert into reservations (id, entity_id, sales_order_id, sales_order_line_id, item_id,
                     warehouse_id, bin_id, qty, state, expires_at, created_by)
            values (${newId()}, ${e}, ${orderId}, ${lineId}, ${itemId}, ${hub.id}, ${bin.id}, 1,
                    'active', now() + interval '15 days', ${people.executive})`;
          await tx`update stock_balances set qty_reserved = qty_reserved + 1
                    where entity_id = ${e} and bin_id = ${bin.id} and item_id = ${itemId}`;
        };

        // The loan: sanctioned, its dispatch waiting for the payout.
        const farm = await customer(0x0100, g.loanCustomer, 'farm', 'borewell');
        await order(
          loanOrder,
          g.loanOrderNo[project],
          farm,
          g.pump.id,
          g.pump.sku,
          g.pump.name,
          '5000.00',
        );
        await tx`insert into customer_loans (id, entity_id, account_id, sales_order_id, lender_name, amount,
                   state, sanctioned_amount, sanctioned_at, created_by)
          values (${id(0x0180 + i)}, ${e}, ${farm.account}, ${loanOrder}, ${g.lender}, 150000.00,
                  'sanctioned', 140000.00, ${SEEDED_AT}, ${people.gm})`;

        // The panels: a PM Surya Ghar project at Material, its order's panel DCR.
        const roof = await customer(0x0200, g.panelCustomer, 'household', 'rooftop');
        const panelOrder = g.panelOrders[project];
        await order(
          panelOrder,
          g.panelOrderNo[project],
          roof,
          g.panel.id,
          g.panel.sku,
          g.panel.name,
          '20000.00',
        );
        const projectId = g.projects[project];
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
                   segment, scheme, flow, owner_id, created_by)
          values (${projectId}, ${e}, ${g.projectNo[project]}, '2098-99', ${panelOrder}, ${roof.account},
                  ${roof.site}, 'residential_rooftop', 'pm_surya_ghar', 'surya_ghar',
                  ${people.projectManager}, ${people.projectManager})`;
        // The subsidy flow at Material: set in one go, with the guards set aside for these rows.
        await tx`set local session_replication_role = replica`;
        const application = id(0x0300 + i);
        await tx`insert into subsidy_applications (id, entity_id, project_id, state, portal_application_no,
                   consumer_no, discom, sanctioned_load_kw, sanctioned_load_locked_at, registered_on,
                   feasibility_approved_on, created_by)
          values (${application}, ${e}, ${projectId}, 'material', ${`JRN-RJ-8${String(i)}`},
                  ${`JRN${String(8100 + i)}`}, 'Journey electricity company', 3.00, ${SEEDED_AT},
                  '2026-04-02', '2026-04-10', ${people.projectManager})`;
        await tx`insert into subsidy_gates (id, entity_id, application_id, project_id, gate, position, state,
                   submitted_at, submitted_by, decided_at, decided_by)
          values (${id(0x0310 + i)}, ${e}, ${application}, ${projectId}, 'portal_registration', 1,
                  'approved', '2026-04-02T05:00:00Z', ${people.projectManager}, '2026-04-05T05:00:00Z',
                  ${people.gm}),
                 (${id(0x0320 + i)}, ${e}, ${application}, ${projectId}, 'feasibility', 2, 'approved',
                  '2026-04-06T05:00:00Z', ${people.projectManager}, '2026-04-10T05:00:00Z', ${people.gm}),
                 (${id(0x0330 + i)}, ${e}, ${application}, ${projectId}, 'net_metering', 3, 'pending',
                  null, null, null, null)`;
        await tx`set local session_replication_role = origin`;

        // The receipt: one DCR panel, approved and sent.
        const po = g.purchaseOrders[project];
        const poLine = id(0x0400 + i);
        await tx`insert into purchase_orders (id, entity_id, po_no, vendor_id, deliver_to_warehouse_id,
                   state, source, drafted_by, approved_by, approved_at, sent_at, sent_via,
                   vendor_state_code, place_of_supply_state_code, created_by, created_at, updated_at)
          values (${po}, ${e}, ${g.purchaseOrderNo[project]}, ${PROCUREMENT_IDS.cables}, ${hub.id}, 'sent',
                  'manual', ${people.executive}, ${people.executive}, ${SEEDED_AT}, ${SEEDED_AT}, 'by_hand',
                  '08', '08', ${people.executive}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into po_lines (id, po_id, entity_id, line_no, item_id, qty, purchase_unit,
                   unit_factor, hsn, tax_rate_id, tax_rate_pct, created_by, created_at, updated_at)
          values (${poLine}, ${po}, ${e}, 1, ${g.panel.id}, 1, 'nos', 1, '8541', ${g.panel.rate}, 12.00,
                  ${people.executive}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into po_line_rates (po_line_id, entity_id, unit_rate, amount, created_by)
          values (${poLine}, ${e}, 15000, 15000.00, ${people.executive})`;
      });
    }
  });
}
