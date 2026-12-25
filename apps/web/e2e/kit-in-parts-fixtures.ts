import type { PROJECTS } from './support/users';

type JourneyProject = (typeof PROJECTS)[number];

// A rooftop kit that goes out in three parts (`kit-in-parts.spec.ts`), written by the seed
// (`setup/kit-in-parts.ts`): per journey project two confirmed orders of one kit, so that the three
// projects between them send the parts in all six orders. The figures are those of the plan's table
// (docs/runs/phase7/fu-goods-and-money.md, 5): a kit at ₹1,51,200.00 with GST whose parts stand at
// ₹1,41,000.00 on the list it was sold from. Every value is a test value for these journeys alone.

const id = (n: number) => `0199e2e0-0000-7000-8000-00000000e${n.toString(16).padStart(3, '0')}`;

export type KitPart = 'frame' | 'panels' | 'inverter';

export const KIT_JOURNEY = {
  entityId: 1,
  customer: 'Journey rooftop farm',
  account: id(0x701),
  link: id(0x702),
  site: id(0x703),
  priceList: id(0x704),
  kit: { id: id(0x705), sku: 'JRN-KIP-KIT', name: 'Journey rooftop kit 3 kW' },
  total: '151200.00',
  parts: {
    frame: {
      id: id(0x711),
      sku: 'JRN-KIP-FRM',
      name: 'Journey rooftop frame',
      qty: 1,
      price: '18000.00',
      worth: '₹19,302.13',
      words: '1 piece',
      needsBill: false,
    },
    panels: {
      id: id(0x712),
      sku: 'JRN-KIP-PNL',
      name: 'Journey rooftop panel',
      qty: 6,
      price: '13500.00',
      worth: '₹86,859.57',
      words: '6 pieces',
      needsBill: true,
    },
    inverter: {
      id: id(0x713),
      sku: 'JRN-KIP-INV',
      name: 'Journey rooftop inverter',
      qty: 1,
      price: '42000.00',
      worth: '₹45,038.30',
      words: '1 piece',
      needsBill: false,
    },
  },
} as const;

/** One order of a project: its parts in the order they leave, its inverter's number and its bill's. */
export interface KitSending {
  orderId: string;
  soNo: string;
  parts: readonly [KitPart, KitPart, KitPart];
  serial: string;
  ewayBillNo: string;
}

const sending = (n: number, parts: KitSending['parts']): KitSending => ({
  orderId: id(0x720 + n),
  soNo: `JRN/SO/2098-99/K00${String(n)}`,
  parts,
  serial: `JRI-040${String(n)}`,
  ewayBillNo: `28123456790${String(n)}`,
});

export const KIT_SENDINGS: Record<JourneyProject, readonly [KitSending, KitSending]> = {
  'desktop-light': [
    sending(1, ['frame', 'panels', 'inverter']),
    sending(2, ['frame', 'inverter', 'panels']),
  ],
  'desktop-dark': [
    sending(3, ['panels', 'frame', 'inverter']),
    sending(4, ['panels', 'inverter', 'frame']),
  ],
  phone: [
    sending(5, ['inverter', 'frame', 'panels']),
    sending(6, ['inverter', 'panels', 'frame']),
  ],
};
