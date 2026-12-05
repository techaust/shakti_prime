// Test and print-budget data for the DISCOM pack template (J10): a 10 kWp PM Surya Ghar rooftop
// system of 25 panels, delivered with their 25 serials, with five documents listed. The net
// meter's pack by default, the one that prints all four parts. Used by the print tests and the print budget's measurement; never on a document.
// The customer, site and numbers are made up.
import type { DiscomPackForPrint, DiscomPackReason, SubsidyGateKey } from '@shakti/contracts';
import type { DiscomPackPrint } from '../discom-pack-template';
import { spikeCompany } from './spike-documents';

const PANEL = '01990000-0000-7000-8000-00000000c001';
const INVERTER = '01990000-0000-7000-8000-00000000c002';
const STRUCTURE = '01990000-0000-7000-8000-00000000c003';
const CABLE = '01990000-0000-7000-8000-00000000c004';
/** The pack was asked for when the gate was sent (a pack's reason, not an error's). */
const SENT: DiscomPackReason = 'submitted';

/** The pack's records as `app.discom_pack_for_print()` reads them. */
export function fixtureDiscomPack(
  panels = 25,
  gate: SubsidyGateKey = 'net_metering',
): DiscomPackForPrint {
  return {
    id: '01990000-0000-7000-8000-00000000c000',
    entityId: 3,
    projectId: '01990000-0000-7000-8000-00000000c010',
    projectNo: 'ASH/PRJ/2026-27/0042',
    gate,
    reason: SENT,
    requestedAt: '2026-11-30T05:30:00.000+00:00',
    customerName: 'Ramesh Kumar Sharma',
    site: {
      address: 'House 12, Temple Road',
      village: 'Muhana',
      tehsil: 'Sanganer',
      district: 'Jaipur',
      pin: '302029',
      stateCode: '08',
      lat: '26.789012',
      lng: '75.812345',
    },
    connection: {
      discom: 'Jaipur Vidyut Vitran Nigam',
      consumerNo: '210987654321',
      portalApplicationNo: 'NP-RJ-2026-118204',
      sanctionedLoadKw: '10.00',
      sanctionedLoadLocked: true,
    },
    lines: [
      {
        itemId: PANEL,
        name: 'Mono PERC panel 400 Wp',
        sku: 'SP-400-DCR',
        category: 'solar_module',
        qty: `${panels.toString()}.000`,
        isDcr: true,
        almmRef: 'ALMM-II-2024-0187',
        specs: { wp: 400 },
      },
      {
        itemId: INVERTER,
        name: 'Grid-tied inverter 10 kW',
        sku: 'INV-10K-3P',
        category: 'inverter',
        qty: '1.000',
        isDcr: false,
        almmRef: null,
        specs: { kw: 10, phase: 'three' },
      },
      {
        itemId: STRUCTURE,
        name: 'Rooftop mounting structure',
        sku: 'STR-HDG-10',
        category: 'structure',
        qty: '1.000',
        isDcr: false,
        almmRef: null,
        specs: { material: 'Hot-dip galvanised steel', capacityKwp: 10 },
      },
      {
        itemId: CABLE,
        name: 'Solar DC cable 4 sq mm',
        sku: 'CAB-DC-4',
        category: 'cable',
        qty: '60.000',
        isDcr: false,
        almmRef: null,
        specs: { cores: 1, sizeMm2: 4, conductor: 'copper' },
      },
    ],
    sizing: { recommendedKwp: 10, moduleCount: 25 },
    delivered: true,
    serials: Array.from({ length: panels }, (_, i) => ({
      itemId: PANEL,
      itemName: 'Mono PERC panel 400 Wp',
      serialNo: `SP400-26-${(1001 + i).toString()}`,
    })),
    documents: [
      {
        requirementKey: 'sanctioned_load_letter',
        mandatory: true,
        filedAt: '2026-11-28T06:00:00.000+00:00',
      },
      {
        requirementKey: 'electricity_bill',
        mandatory: true,
        filedAt: '2026-11-20T06:00:00.000+00:00',
      },
      {
        requirementKey: 'identity_proof',
        mandatory: true,
        filedAt: '2026-11-20T06:10:00.000+00:00',
      },
      { requirementKey: 'property_papers', mandatory: false, filedAt: null },
      { requirementKey: 'site_photos', mandatory: true, filedAt: '2026-11-21T09:00:00.000+00:00' },
    ],
  };
}

/** The pack as its template prints it, on the spike company's letterhead. */
export function fixtureDiscomPackPrint(
  panels = 25,
  gate: SubsidyGateKey = 'net_metering',
): DiscomPackPrint {
  return {
    pack: fixtureDiscomPack(panels, gate),
    company: spikeCompany(),
    printedOn: '2026-11-30',
  };
}
