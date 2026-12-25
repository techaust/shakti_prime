import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AttendanceJourneySeed } from './attendance';

/**
 * The people the journeys act as. The seed (`e2e/setup/seed.ts`, on the host) creates them and
 * writes what the specs need to `e2e/.auth/users.json`; this module only names them, so it runs
 * inside the Linux snapshot container as well.
 */

/** Long enough for the password rules, low-entropy so the secret scan never mistakes it for a key. */
export const E2E_PASSWORD = 'e2e-only-password-e2e-only-password';

/** The projects in `playwright.config.ts`; a single-use link or a fresh person is made per project. */
export const PROJECTS = ['desktop-light', 'desktop-dark', 'phone'] as const;
export type ProjectName = (typeof PROJECTS)[number];

/** A person who signs in once in `auth.setup.ts` and whose session every spec reuses. */
export const SIGNED_IN_ROLES = [
  {
    key: 'executive',
    name: 'Arvind Mehta',
    roleKey: 'executive',
    entityIds: [1, 2, 3, 4],
    twoFactor: true,
  },
  { key: 'gm', name: 'Sanjay Rathi', roleKey: 'general_manager', entityIds: [1], twoFactor: true },
  { key: 'accounts', name: 'Pooja Agarwal', roleKey: 'accounts', entityIds: [1], twoFactor: true },
  {
    key: 'teleCaller',
    name: 'Neha Saini',
    roleKey: 'tele_caller_cc',
    entityIds: [1],
    twoFactor: false,
  },
  {
    key: 'teamLead',
    name: 'Rakesh Choudhary',
    roleKey: 'sales_team_lead',
    entityIds: [1, 2],
    twoFactor: false,
  },
  {
    key: 'storeManager',
    name: 'Mahesh Kumawat',
    roleKey: 'store_manager',
    entityIds: [1],
    twoFactor: false,
  },
  // A Lead Converter in company 1, present and taking every language and business line: the
  // handover journeys give qualified leads to her (handover.spec.ts).
  {
    key: 'converter',
    name: 'Kishan Verma',
    roleKey: 'tele_caller_lc',
    entityIds: [1],
    twoFactor: false,
  },
  // The one person in the snapshot company besides the Executive (below).
  {
    key: 'snapshotCaller',
    name: 'Geeta Kumari',
    roleKey: 'tele_caller_cc',
    entityIds: [3],
    twoFactor: false,
  },
  // The tele-caller whose leads fill the first page of the list, which is weighed (FULL_LEADS).
  {
    key: 'fullListCaller',
    name: 'Sunita Kanwar',
    roleKey: 'tele_caller_cc',
    entityIds: [4],
    twoFactor: false,
  },
  // The snapshot company's own team, for the screenshots of the home pages, Targets and the
  // notification centre (SNAPSHOT_TEAM): synthetic people in a company only the seed writes to, so
  // the figures they show are the seed's alone.
  {
    key: 'snapshotLead',
    name: 'Snapshot Team Lead',
    roleKey: 'sales_team_lead',
    entityIds: [3],
    twoFactor: false,
  },
  {
    key: 'snapshotTracker',
    name: 'Snapshot Tracked Caller',
    roleKey: 'tele_caller_cc',
    entityIds: [3],
    twoFactor: false,
  },
  {
    key: 'snapshotManager',
    name: 'Snapshot General Manager',
    roleKey: 'general_manager',
    entityIds: [3],
    twoFactor: true,
  },
  {
    key: 'snapshotExecutive',
    name: 'Snapshot Executive',
    roleKey: 'executive',
    entityIds: [3],
    twoFactor: true,
  },
  // Accounts of the journeys' company (QUOTE_JOURNEY_COMPANY), where the dealers are priced: the
  // dealer credit journey of the UAT packs crosses from her to the Executive (uat.spec.ts).
  {
    key: 'journeyAccounts',
    name: 'Lalit Sharma',
    roleKey: 'accounts',
    entityIds: [2],
    twoFactor: true,
  },
  // J2: the General Manager of the journeys' company, who records a customer's loan on an order
  // through its sanction and payout (loans.spec.ts).
  {
    key: 'journeyManager',
    name: 'Dinesh Gurjar',
    roleKey: 'general_manager',
    entityIds: [2],
    twoFactor: true,
  },
  // The Inventory Manager of company 1, who adjusts and moves stock (H1, inventory.spec.ts) and adds
  // vendors and records their quotes (U1, procurement.spec.ts).
  {
    key: 'inventoryManager',
    name: 'Harish Saini',
    roleKey: 'inventory_manager',
    entityIds: [1],
    twoFactor: false,
  },
  // HR1 people and leave: HR of every company, who sets holidays (hr.spec.ts).
  {
    key: 'hrAdmin',
    name: 'Kavita Rawat',
    roleKey: 'hr_admin',
    entityIds: [1, 2, 3, 4],
    twoFactor: false,
  },
  // The Project Manager of company 1 and a Field Engineer there. J1 (projects.spec.ts): the Project
  // Manager runs the journeys' projects, and the Field Engineer is on one project per journey
  // project and on no other. J3 (documents.spec.ts): the Project Manager files a customer's bill
  // and identity paper, and the Field Engineer looks after the customer and sees no identity paper.
  {
    key: 'projectManager',
    name: 'Deepak Bhardwaj',
    roleKey: 'project_manager',
    entityIds: [1],
    twoFactor: false,
  },
  {
    key: 'fieldEngineer',
    name: 'Ravi Meena',
    roleKey: 'field_engineer',
    entityIds: [1],
    twoFactor: false,
  },
  // Home (home.spec.ts, HOME_JOURNEY): a person of each role whose Home opens on the day, one for
  // whom little waits, and one a part of whose Home cannot be read.
  {
    key: 'homeCaller',
    name: 'Meera Sharma',
    roleKey: 'tele_caller_cc',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeConverter',
    name: 'Kiran Joshi',
    roleKey: 'tele_caller_lc',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeLead',
    name: 'Vijay Tanwar',
    roleKey: 'sales_team_lead',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeManager',
    name: 'Nirmala Joshi',
    roleKey: 'general_manager',
    entityIds: [4],
    twoFactor: true,
  },
  {
    key: 'homeExecutive',
    name: 'Mohan Lal Gupta',
    roleKey: 'executive',
    entityIds: [4],
    twoFactor: true,
  },
  // The homes of the work (home-work.spec.ts, HOME_WORK_JOURNEY), on the same day.
  {
    key: 'homeStore',
    name: 'Dinesh Prajapat',
    roleKey: 'store_manager',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeStores',
    name: 'Savita Choudhary',
    roleKey: 'inventory_manager',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeProjects',
    name: 'Harsh Vardhan',
    roleKey: 'project_manager',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeEngineer',
    name: 'Suresh Gurjar',
    roleKey: 'field_engineer',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeAccounts',
    name: 'Anil Bansal',
    roleKey: 'accounts',
    entityIds: [4],
    twoFactor: true,
  },
  {
    key: 'homeHr',
    name: 'Ritu Khandelwal',
    roleKey: 'hr_admin',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeQuiet',
    name: 'Suman Kanwar',
    roleKey: 'tele_caller_lc',
    entityIds: [4],
    twoFactor: false,
  },
  {
    key: 'homeFailing',
    name: 'Dilip Verma',
    roleKey: 'tele_caller_cc',
    entityIds: [4],
    twoFactor: false,
  },
  // A General Manager who looks after a few leads as a Lead Converter of the journeys' company
  // (OTHER_ROLES): with both companies in view, much of the first opens nothing (home.spec.ts).
  {
    key: 'homeTwoRoles',
    name: 'Rekha Solanki',
    roleKey: 'general_manager',
    entityIds: [4],
    twoFactor: true,
  },
  // The team lead of the journeys' company whose team people joined and left this month
  // (TEAM_DAY_JOURNEY, targets.spec.ts).
  {
    key: 'teamDayLead',
    name: 'Sunita Rathore',
    roleKey: 'sales_team_lead',
    entityIds: [2],
    twoFactor: false,
  },
] as const;
export type SignedInRole = (typeof SIGNED_IN_ROLES)[number]['key'];

/** The role somebody of `SIGNED_IN_ROLES` has in a further company, beside their own. */
export const OTHER_ROLES = {
  homeTwoRoles: { 2: 'tele_caller_lc' },
} as const satisfies Partial<Record<SignedInRole, Record<number, string>>>;

/**
 * H1's stock journeys (inventory.spec.ts), written by the seed (`e2e/setup/stock.ts`): a hub with
 * two storage bins and, per project, an item of company 1 with stock in the first bin to adjust
 * and move; and in the snapshot company a hub of its own with two items' stock at fixed costs,
 * which only the seed writes, for the screenshots of the stock list and the valuation. Every
 * quantity and cost is a test value for these journeys alone.
 */
export const STOCK_JOURNEY = {
  entityId: 1,
  hub: { code: 'JRN-HUB', name: 'Journey godown' },
  bins: ['JA-01', 'JA-02'],
  startingQty: 50,
  items: {
    'desktop-light': { sku: 'JRN-STK-DL', name: 'Journey cable, light' },
    'desktop-dark': { sku: 'JRN-STK-DD', name: 'Journey cable, dark' },
    phone: { sku: 'JRN-STK-PH', name: 'Journey cable, phone' },
  },
  snapshot: {
    /**
     * The day the seed dates the snapshot company's movements to (10:00 in India), so the
     * valuation opened at it shows the same figures and the same date every run.
     */
    date: '2026-11-02',
    hub: { code: 'SNP-HUB', name: 'Snapshot godown' },
    bin: 'SA-01',
    items: [
      {
        sku: 'SNP-STK-1',
        name: 'Snapshot pipe 63 mm',
        category: 'pipe',
        qty: 120,
        cost: '85.5000',
      },
      {
        sku: 'SNP-STK-2',
        name: 'Snapshot cable 4 sq mm',
        category: 'cable',
        qty: 300,
        cost: '42.0000',
      },
    ],
  },
} as const;

// Q1 labels
/**
 * The labels journey (`e2e/labels.spec.ts`): per project, a serial-tracked item of company 1 with
 * one serial in the stock journey's first bin, whose label the Inventory Manager prints again
 * (`e2e/setup/labels.ts`). Test values for these journeys alone.
 */
export const LABEL_JOURNEY = {
  items: {
    'desktop-light': { sku: 'JRN-LBL-DL', name: 'Journey pump, light', serialNo: 'JRNLBLDL0001' },
    'desktop-dark': { sku: 'JRN-LBL-DD', name: 'Journey pump, dark', serialNo: 'JRNLBLDD0001' },
    phone: { sku: 'JRN-LBL-PH', name: 'Journey pump, phone', serialNo: 'JRNLBLPH0001' },
  },
} as const;

/**
 * R3's warranty journeys (warranty.spec.ts), written by the seed (`e2e/setup/warranty.ts`): per
 * project, in company 1, a customer with a site and two delivered serials of a pump, one in
 * warranty (made again once a run has used it) and one whose warranty ended, on which the
 * Inventory Manager takes a claim from Account 360 through the replacement, the supplier return
 * and the credit; and a closed claim with its costs, made once, which the General Manager opens
 * without its costs and Accounts with them. Every date, amount and number is a test value.
 */
export const WARRANTY_JOURNEY = {
  entityId: 1,
  /** The day the expired serial's warranty ended. */
  expiredOn: '2025-01-31',
  /** The in-warranty serial's end, far ahead so a run never reaches it. */
  validUntil: '2099-12-31',
  /** The quarantine bin the seed adds to the stock journeys' godown. */
  quarantineBin: 'JQ-01',
  /** The pump's cost in stock, so a replacement leaves at it. */
  replacementCost: '15000.0000',
  /** The closed claim's costs, which only a holder of finance.cost.read sees. */
  closedCosts: { replacement: '18500.00', credit: '16250.50' },
  projects: {
    'desktop-light': { tag: 'DL', village: 'Chomu', farm: 'Journey warranty farm, light' },
    'desktop-dark': { tag: 'DD', village: 'Bassi', farm: 'Journey warranty farm, dark' },
    phone: { tag: 'PH', village: 'Sanganer', farm: 'Journey warranty farm, phone' },
  },
} as const;

/** The pump, the serials and the seeded claims' numbers of one project's warranty journey. */
export function warrantyJourneyOf(project: ProjectName) {
  const { tag, village, farm } = WARRANTY_JOURNEY.projects[project];
  return {
    farm,
    village,
    sku: `JRN-WTY-${tag}`,
    pump: `Journey pump ${tag}`,
    /** The seeded closed claim's serials, in warranty: `-C1` failed, `-C2` replaced it. */
    validSerial: `JWS-${tag}-V`,
    /**
     * The serial in warranty no claim has named starts with this, then the seed's suffix. It shares
     * no prefix with the closed claim's, whose replacement the walk must never pick.
     */
    freeSerial: `JWS-${tag}-F-`,
    expiredSerial: `JWS-${tag}-OLD`,
    closedClaimNo: `JRN/WC/${tag}/CLOSED`,
    /**
     * The claim that waits for its vendor since long ago: its number starts with this, then the
     * seed's suffix, which the serial of the one the vendor sent (`cameSerial`) and that of one
     * written off since (`goneSerial`) end with too.
     */
    lateClaimNo: `JRN/WC/${tag}/LATE-`,
    cameSerial: `JWS-${tag}-NEW-`,
    goneSerial: `JWS-${tag}-GONE-`,
  };
}

/**
 * H2's reservation journeys (reservations.spec.ts), written by the seed (`e2e/setup/reservations.ts`):
 * per project, an item of company 1 kept at least `freeQty` free in the stock journeys' first bin,
 * and three orders of `orderQty` of it for a farm customer of the Lead Converter's: one left a
 * draft for the General Manager to confirm, one confirmed by the seed so the Inventory Manager
 * finds its hold, and one left a draft for the Lead Converter to read. Every quantity is a test
 * value for these journeys alone.
 */
export const RESERVATION_JOURNEY = {
  entityId: 1,
  customer: 'Journey farm for held stock',
  sitePin: '302022',
  freeQty: 10,
  orderQty: 2,
  items: {
    'desktop-light': { sku: 'JRN-RSV-DL', name: 'Journey pump set, light' },
    'desktop-dark': { sku: 'JRN-RSV-DD', name: 'Journey pump set, dark' },
    phone: { sku: 'JRN-RSV-PH', name: 'Journey pump set, phone' },
  },
} as const;

/** What the reservation journeys need of the seed, per project. */
export interface ReservationJourneySeed {
  items: Record<ProjectName, string>;
  /** A draft for the General Manager to confirm. */
  confirmOrders: Record<ProjectName, string>;
  /** Confirmed by the seed: its hold is on the item's stock card. */
  heldOrders: Record<ProjectName, { orderId: string; soNo: string }>;
  /** A draft the Lead Converter reads. */
  viewOrders: Record<ProjectName, string>;
}

/**
 * H3's stock count journeys (stock-counts.spec.ts), written by the seed
 * (`e2e/setup/stock-counts.ts`): per project a godown of company 1 with two storage bins, a cable
 * with 40 metres in the first bin and 10 in the second, and a pump with three serials in the first,
 * put back to that stock every run. Every quantity is a test value for these journeys alone.
 */
export const STOCK_COUNT_JOURNEY = {
  entityId: 1,
  bins: ['CA-01', 'CA-02'],
  cableQty: [40, 10],
  projects: {
    'desktop-light': {
      hub: { code: 'JCT-DL', name: 'Back store, light' },
      cable: { sku: 'JCT-CBL-DL', name: 'Count cable, light' },
      pump: { sku: 'JCT-PMP-DL', name: 'Count pump, light' },
      serials: ['JCTDL-S1', 'JCTDL-S2', 'JCTDL-S3'],
    },
    'desktop-dark': {
      hub: { code: 'JCT-DD', name: 'Back store, dark' },
      cable: { sku: 'JCT-CBL-DD', name: 'Count cable, dark' },
      pump: { sku: 'JCT-PMP-DD', name: 'Count pump, dark' },
      serials: ['JCTDD-S1', 'JCTDD-S2', 'JCTDD-S3'],
    },
    phone: {
      hub: { code: 'JCT-PH', name: 'Back store, phone' },
      cable: { sku: 'JCT-CBL-PH', name: 'Count cable, phone' },
      pump: { sku: 'JCT-PMP-PH', name: 'Count pump, phone' },
      serials: ['JCTPH-S1', 'JCTPH-S2', 'JCTPH-S3'],
    },
  },
} as const;

/**
 * The company kept for screenshots of lists: only the seed writes there, never a journey, so the
 * leads list and board, the team, the Activity log and the imports show the same rows every run
 * and only times are masked. A security suite run on the same database may add rows there; CI
 * gives the journeys a fresh one.
 */
export const SNAPSHOT_COMPANY = { entityId: 3, name: 'Agro Solar Hub' } as const;

/**
 * Company 1's calling numbers the seed sets (seed.ts), synthetic DLT ones: the workspaces' call
 * plan names them (channels.spec.ts).
 */
export const CALLING_NUMBERS = { promo: '+911400000101', service: '+911600000101' } as const;

/**
 * The team of the snapshot company that the home pages' and Targets' screenshots show: the lead and
 * the tracked caller are its two people (users.ts, `snapshotLead` and `snapshotTracker`). The seed
 * sets the caller's daily call target and logs her calls on the quote lead below, relative to the
 * Indian day of each run. The target is a value for these journeys alone, never a client target.
 */
export const SNAPSHOT_TEAM = {
  name: 'Snapshot calling team',
  dailyCallTarget: 25,
  callsToday: 2,
} as const;

/**
 * The team of `teamDayLead` in the journeys' company, written by the seed (`e2e/setup/team-day.ts`):
 * one caller there all along, and one each who joined, left, came and went, and came back in the
 * first minutes of this month. Each made one call in every place they were, so all have one call in
 * the team but who came back, with two.
 */
export const TEAM_DAY_JOURNEY = {
  entityId: 2,
  team: 'Journey changing team',
  otherTeam: 'Journey other team',
  customer: { name: 'Journey changing team customer', phoneEnding: '40771' },
  people: {
    here: 'Anita Joshi',
    joined: 'Bharat Soni',
    left: 'Chetan Gurjar',
    passing: 'Divya Meena',
    back: 'Esha Vyas',
  },
} as const;

/** The leads the seed keeps in the snapshot company, all the snapshot caller's. */
export const SNAPSHOT_LEADS = [
  { name: 'Bhanwar Lal Jat', phone: '98765 40011' },
  { name: 'Kamla Devi', phone: '98765 40012' },
  { name: 'Rajendra Singh Rathore', phone: '98765 40013' },
] as const;

/**
 * The leads of the tele-caller whose list fills its first page (`e2e/setup/full-leads.ts`), so the
 * weight of `/leads` is checked with as many leads as a page ever holds, and one more, so the page
 * offers the rest. In RCREF, where no journey reads a list of leads.
 */
export const FULL_LEADS = { entityId: 4, perPage: 25, count: 51 } as const;

/** A lead nobody has for each project, which its journey of the leads list gives out. */
export const UNOWNED_LEADS = {
  entityId: 1,
  leads: {
    'desktop-light': { customer: 'Ratan Lal Dhaka', phoneEnding: '4421' },
    'desktop-dark': { customer: 'Sharda Devi Dhaka', phoneEnding: '4422' },
    phone: { customer: 'Chhotu Ram Dhaka', phoneEnding: '4423' },
  } satisfies Record<ProjectName, { customer: string; phoneEnding: string }>,
} as const;

/**
 * The update held back in the snapshot company (Integration health), made once with a fixed id
 * and never sent again by a journey, so the page's screenshot shows the same row every run.
 */
export const SNAPSHOT_HELD_BACK_ID = '0199e2e0-0000-7000-8000-00000000d001';

/**
 * Where the Send again journey works: each seed run holds back one update per project there, and
 * each project sends one of them again, so the company always has one to send.
 */
export const SEND_AGAIN_COMPANY = { entityId: 4, name: 'RCREF' } as const;

/** The spreadsheet the seed imports once into the snapshot company. */
export const SNAPSHOT_IMPORT_FILE = 'agro-solar-hub-leads.csv';

/**
 * The Knowledge Vault file the seed adds once to the snapshot company and indexes through the fake
 * transport, as a Word document of staff knowledge (knowledge.spec.ts).
 */
export const SNAPSHOT_VAULT = {
  title: 'Solar pump care',
  paragraphs: [
    'Solar pump care',
    'Clean the solar panels every two weeks with plain water and a soft cloth.',
    'Before the monsoon, check that the cable joints at the borewell are dry and tight.',
  ],
  question: 'how often to clean the panels',
} as const;

/**
 * Two vault recordings (K3), made once by the seed with a transcript already read (no speech
 * service runs in the journeys): one of management knowledge in the snapshot company, whose page an
 * Executive corrects and the screenshots show, and one of staff knowledge in company 1, which a
 * tele-caller reads and may not change (knowledge-audio.spec.ts). Synthetic speech.
 */
export const SNAPSHOT_RECORDING = {
  title: 'Borewell site visit',
  transcript:
    'Borewell ki gehrai 180 feet hai. Pump 5 HP ka lagega, aur panel 12 lagenge. Customer ne kaha ki bijli din mein 6 ghante aati hai.',
} as const;

export const READER_RECORDING = {
  title: 'Drip line morning check',
  transcript:
    'Subah drip line ke filter saaf karo. Pressure 1.5 bar se kam ho to valve check karo.',
} as const;

/**
 * The Playbook of the snapshot company, made once by the seed (playbook.spec.ts): an approved rule,
 * and a draft close to it that the conflict check compared with it, the stand-in model labelling
 * the pair with `reason`.
 */
export const SNAPSHOT_PLAYBOOK = {
  approved: {
    title: 'Panel cleaning visits',
    text: 'Offer a free panel cleaning visit in the first month after every solar pump installation.',
  },
  draft: {
    title: 'Cleaning visit offer',
    text: 'Offer a free panel cleaning visit in the first three months after every solar pump installation.',
  },
  reason: 'Both rules set the free cleaning visit, for a different number of months.',
} as const;

/**
 * The stand-in agent's suggestions (setup/stand-in-agent.ts). Per project, three for the
 * tele-caller on her lead in company 1: one needing approval that she approves as it is, one she
 * edits first, and one under Suggest that she dismisses; the seed files them afresh on every run.
 */
export const INBOX_SUGGESTIONS: Record<
  ProjectName,
  { approve: string; edit: string; dismiss: string; leave: string }
> = {
  'desktop-light': {
    approve: 'Call back about the borewell depth',
    edit: 'Ask for the latest electricity bill',
    dismiss: 'Check the pump warranty card',
    leave: 'Ask which bank the loan is from',
  },
  'desktop-dark': {
    approve: 'Call back about the pump size',
    edit: 'Ask for a photo of the borewell',
    dismiss: 'Check the panel mounting plan',
    leave: 'Ask who opens the gate',
  },
  phone: {
    approve: 'Call back about the solar panel count',
    edit: 'Ask about the field size',
    dismiss: 'Check the meter reading',
    leave: 'Ask when the well was cleaned',
  },
};

/** The note the edit journey gives a suggestion before approving it. */
export const EDITED_NOTE = 'Ask again before noon';

/**
 * The snapshot caller's two suggestions in the snapshot company, filed afresh each run with fixed
 * due times and never decided by a journey, so the inbox's screenshot shows the same cards.
 */
export const SNAPSHOT_SUGGESTIONS = [
  { title: 'Call back about the pump quote', dueAt: '2031-01-15T05:00:00.000Z' },
  { title: 'Confirm the site visit date', dueAt: '2031-01-16T06:30:00.000Z' },
] as const;

/**
 * Where the kill switch journey works, in one project only, since the switch reaches every
 * project's run: a suggestion for the company's inbox, which the Executive cannot approve while
 * the Caller Co-pilot is stopped there.
 */
export const KILL_SWITCH = {
  company: { entityId: 2, name: 'Shakti Motor Pumps' },
  title: 'Send the borewell survey checklist',
  project: 'desktop-light',
} as const;

/**
 * AU1: where the sign-off journey works, in one project only, since a setting reaches every
 * project's run. The seed gives the Caller Co-pilot's facts of a lead (`crm.lead.qualification.set`)
 * in the company a record that meets the promotion rule, under Needs approval, and its follow-ups
 * (`crm.task.create`) a demotion two days old; the journey signs the facts off and then takes them
 * back by hand, so a later run finds them as the seed left them.
 */
export const AUTONOMY = {
  company: { entityId: 4, name: 'RCREF' },
  agent: 'Call notes',
  action: 'Record details the customer gave',
  demoted: 'Add a follow-up task',
  project: 'desktop-light',
  unedited: 200,
  rejected: 5,
  /**
   * The General Manager's company, where the same record is seeded with no setting changed, so a
   * GM there sees the figures and no Sign off, and an Executive there sees one.
   */
  gmCompany: { entityId: 1, name: 'Shakti Supreme' },
} as const;

/**
 * AG3: the Chief of Staff's morning briefing of the journeys' first company, recorded by the seed
 * for today in India through `agents.briefing.record` as the Chief, with no model call
 * (setup/chief-briefing.ts). Its words are the narrative the card shows; the notice goes to the
 * company's Executives and General Managers.
 */
export const CHIEF_BRIEFING = {
  company: { entityId: 1, name: 'Shakti Supreme' },
  narrative:
    'The leads with no owner and the orders held for credit come first this morning. The figures below show what else is waiting.',
  /** An open lead of the company with no owner, so the card's leads check always links. */
  unownedLead: { customer: 'Mohan Lal Kumawat', phoneEnding: '4410' },
} as const;

/**
 * The referral partner the seed makes once in company 1 and gives a code: the walk-in journey
 * credits a customer to it, and Settings › Pipelines lists it. No journey changes its code.
 */
export const REFERRAL_PARTNER = {
  name: 'Kisan Seva Kendra Chomu',
  phone: '98765 40031',
  code: 'KSK2026',
} as const;

/**
 * Per project: the referral partner the pipelines journey adds with the Add partner form; the seed
 * archives every one of them, so each run adds its own again (`e2e/setup/pipelines.ts`).
 */
export const ADDED_PARTNERS: Record<ProjectName, string> = {
  'desktop-light': 'Gram Mitra Dudu',
  'desktop-dark': 'Gram Mitra Phagi',
  phone: 'Gram Mitra Sambhar',
};

/**
 * The post office the seed puts in the PIN code list for the walk-in form's PIN lookup, under a
 * PIN no post office uses (9 starts the Army Postal Service's PINs), with made-up names.
 */
export const WALK_IN_PIN = {
  pin: '999002',
  officeName: 'Dhaneri B.O',
  locality: 'Dhaneri',
  tehsil: 'Sotikul',
  district: 'Balvanti',
} as const;

/** Where the quote journeys price, make and send their quotes (`e2e/quotes.spec.ts`). */
export const QUOTE_JOURNEY_COMPANY = { entityId: 2, name: 'Shakti Motor Pumps' } as const;

/** The price tier the seed makes for the quote journeys, with its own price lists. */
export const QUOTE_TIER = 'Journey prices';

/** The sized lead the seed quotes once in the snapshot company, for the quote screenshots. */
export const SNAPSHOT_QUOTE_LEAD = { name: 'Mohan Lal Saini', phone: '98765 40051' } as const;

/** Per project: a sized lead in the journeys' company whose customer has no tier yet. */
export const QUOTE_JOURNEY_LEADS: Record<ProjectName, { name: string; phone: string }> = {
  'desktop-light': { name: 'Hemraj Kumawat', phone: '98765 40052' },
  'desktop-dark': { name: 'Sushila Bairwa', phone: '98765 40053' },
  phone: { name: 'Mangilal Jat', phone: '98765 40054' },
};

/**
 * Per project, in the journeys' company and in a village of their own, so a search for it lists them
 * alone: a sized lead on the journeys' tier, whose quote is made by keyboard; a pump lead on the tier
 * with no size yet; and one whose quote has run out. A second sized lead, whose quote is made while
 * the answer is lost, lives elsewhere. New ones each seed.
 */
export const QUOTE_START_LEADS: Record<
  ProjectName,
  { village: string; ready: string; unsized: string; ranOut: string; answerLost: string }
> = {
  'desktop-light': {
    village: 'Bandikui',
    ready: 'Prabhu Dayal Sharma',
    unsized: 'Gopal Lal Mali',
    ranOut: 'Hanuman Sahay Raigar',
    answerLost: 'Kajod Mal Meena',
  },
  'desktop-dark': {
    village: 'Kotputli',
    ready: 'Ramkaran Swami',
    unsized: 'Suresh Chand Koli',
    ranOut: 'Nathu Lal Dhobi',
    answerLost: 'Badri Prasad Bunkar',
  },
  phone: {
    village: 'Nadbai',
    ready: 'Bhanwar Lal Regar',
    unsized: 'Chhotu Ram Balai',
    ranOut: 'Moti Lal Khatik',
    answerLost: 'Shyopat Ram Dhanka',
  },
};

/**
 * AG1: the Sizing & Quote agent's journeys (`e2e/sizing-agent.spec.ts`). In company 1 the Lead
 * Converter owns, per project, four sized rooftop leads whose customers are on the seed's own tier;
 * the seed files the agent's suggested quote for each (`e2e/setup/sizing-agent.ts`), one under
 * Suggest and three under Needs approval, which the journey opens in the builder, approves, changes
 * and rejects. Each seed withdraws the quotes a run made and files the suggestions again.
 */
export const SIZING_AGENT = {
  company: { entityId: 1, name: 'Shakti Supreme' },
  tier: 'Sizing journey prices',
  leads: {
    'desktop-light': {
      suggest: { name: 'Bhanwar Lal Gurjar', phone: '98765 46001' },
      approve: { name: 'Kamla Devi Yadav', phone: '98765 46002' },
      change: { name: 'Ramdev Choudhary', phone: '98765 46003' },
      reject: { name: 'Santosh Kanwar', phone: '98765 46004' },
      lost: { name: 'Gopal Lal Prajapat', phone: '98765 46013' },
    },
    'desktop-dark': {
      suggest: { name: 'Hanuman Sahai Meena', phone: '98765 46005' },
      approve: { name: 'Lalita Sharma', phone: '98765 46006' },
      change: { name: 'Prakash Saini', phone: '98765 46007' },
      reject: { name: 'Manju Rathore', phone: '98765 46008' },
      lost: { name: 'Sunita Khandelwal', phone: '98765 46014' },
    },
    phone: {
      suggest: { name: 'Jagdish Prasad Bairwa', phone: '98765 46009' },
      approve: { name: 'Sarita Kumawat', phone: '98765 46010' },
      change: { name: 'Madan Lal Jangid', phone: '98765 46011' },
      reject: { name: 'Pushpa Meghwal', phone: '98765 46012' },
      lost: { name: 'Banwari Lal Swami', phone: '98765 46015' },
    },
  } satisfies Record<
    ProjectName,
    Record<'suggest' | 'approve' | 'change' | 'reject' | 'lost', { name: string; phone: string }>
  >,
} as const;

/** What the quote journeys need of the seed's quote fixtures. */
export interface QuoteJourneySeed {
  snapshotLeadId: string;
  snapshotQuoteId: string;
  snapshotQuoteNo: string;
  journeyLeads: Record<ProjectName, { accountId: string; name: string }>;
  /** Per project: the pump lead with no size, and the quote that has run out. */
  start: Record<
    ProjectName,
    { unsizedLeadId: string; ranOutQuoteId: string; answerLostLeadId: string }
  >;
}

/**
 * WhatsApp quotes (whatsapp-quotes.spec.ts, docs/03-roadmap-appendix/phase2.md §7.1), in the
 * snapshot company, which has a WhatsApp number: its quote and order templates, mapped to the two
 * customer updates; per project a sized lead whose customer writes on WhatsApp and agreed to it;
 * and one quote the seed sends on WhatsApp and the platform accepts with a one-time code.
 */
export const WHATSAPP_QUOTES = {
  templates: {
    quote: { name: 'quote_ready', label: 'Quote ready' },
    order: { name: 'order_confirmed_note', label: 'Order confirmed' },
  },
  leads: {
    'desktop-light': { name: 'Ramkishan Bunkar', phone: '98765 40061' },
    'desktop-dark': { name: 'Kamla Devi Sharma', phone: '98765 40062' },
    phone: { name: 'Bhanwar Lal Kumawat', phone: '98765 40063' },
  } satisfies Record<ProjectName, { name: string; phone: string }>,
  accepted: { name: 'Gopal Lal Meena', phone: '98765 40064' },
} as const;

/** What the WhatsApp quote journeys need of the seed. */
export interface WhatsAppQuoteSeed {
  leads: Record<ProjectName, { accountId: string; name: string }>;
  acceptedQuoteId: string;
  acceptedQuoteNo: string;
}

/** Per project: the fresh lead of the journeys' company whose quote is accepted and confirmed. */
export const ORDER_JOURNEY_LEADS: Record<ProjectName, string> = {
  'desktop-light': 'Bhagwan Sahay Meena',
  'desktop-dark': 'Kailash Chand Yadav',
  phone: 'Rameshwar Prasad Gurjar',
};

/** Per project: a dealer of the journeys' company with a small limit, so its orders are held. */
export const HELD_DEALERS: Record<ProjectName, string> = {
  'desktop-light': 'Jaipur Solar Traders',
  'desktop-dark': 'Dausa Pump House',
  phone: 'Tonk Krishi Sewa',
};

/** Per project: a dealer of company 1 whose terms and outstanding Accounts enter. */
export const CREDIT_DEALERS: Record<ProjectName, string> = {
  'desktop-light': 'Chomu Agro Agencies',
  'desktop-dark': 'Sikar Solar Point',
  phone: 'Ajmer Pump Centre',
};

/**
 * Per project: the dealer of the journeys' company whose credit limit Accounts sets and whose
 * order the Executive then releases (uat.spec.ts); a new one each seed, so every run starts with
 * no terms and no orders.
 */
export const UAT_DEALERS: Record<ProjectName, string> = {
  'desktop-light': 'Bassi Solar Mart',
  'desktop-dark': 'Chaksu Pump Store',
  phone: 'Phagi Krishi Kendra',
};

/** What the UAT journeys need of the seed. */
export interface UatJourneySeed {
  dealers: Record<ProjectName, { accountId: string; name: string }>;
}

// J2 customer loans
/**
 * Per project: a dealer of the journeys' company whose fresh draft order its General Manager
 * records a loan on, through sanction and payout (loans.spec.ts).
 */
export const LOAN_DEALERS: Record<ProjectName, string> = {
  'desktop-light': 'Nawalgarh Solar Agencies',
  'desktop-dark': 'Fatehpur Pump Traders',
  phone: 'Lachhmangarh Krishi Store',
};

/** What the loan journeys need of the seed: per project, the dealer and its fresh order. */
export interface LoanJourneySeed {
  orders: Record<ProjectName, { accountId: string; orderId: string; dealer: string }>;
}

/** The dealer the seed keeps in the snapshot company, with one draft order, for the screenshots. */
export const SNAPSHOT_DEALER = 'Shekhawati Solar Distributors';

/**
 * Per project: a dealer of company 1 the Store Manager looks after, with one confirmed order, which
 * they open with its total and no payment figure.
 */
export const STORE_DEALERS: Record<ProjectName, { name: string; orderNo: string }> = {
  'desktop-light': { name: 'Bagru Solar Bhandar', orderNo: 'SS/SO/2026-27/9141' },
  'desktop-dark': { name: 'Lalsot Pump House', orderNo: 'SS/SO/2026-27/9142' },
  phone: { name: 'Malpura Krishi Bhandar', orderNo: 'SS/SO/2026-27/9143' },
};

/** What the order journeys need of the seed's order fixtures. */
export interface OrderJourneySeed {
  storeOrders: Record<ProjectName, string>;
  acceptLeads: Record<ProjectName, { leadId: string; accountId: string; name: string }>;
  heldDealers: Record<ProjectName, { accountId: string; name: string }>;
  creditDealers: Record<ProjectName, { accountId: string; name: string }>;
  snapshotDealerId: string;
  snapshotOrderId: string;
  snapshotOrderNo: string;
}

/**
 * FN1: per project, the dealers of company 1 whose confirmed orders the finance journeys open
 * (`e2e/setup/finance.ts`): one for Accounts' proforma, one for the Lead Converter's view.
 */
export const FINANCE_DEALERS: Record<ProjectName, { accounts: string; converter: string }> = {
  'desktop-light': { accounts: 'Marwar Solar Traders', converter: 'Aravali Pump House' },
  'desktop-dark': { accounts: 'Thar Energy Mart', converter: 'Hadoti Solar Point' },
  phone: { accounts: 'Mewar Agro Solar', converter: 'Dhundhar Pump Centre' },
};

export interface FinanceJourneySeed {
  entityId: number;
  orders: Record<
    ProjectName,
    { accounts: { orderId: string; soNo: string }; converter: { orderId: string; soNo: string } }
  >;
}

/**
 * TC3: per project, a dealer's Tally receipt of company 1 waiting in the review queue for its
 * order's advance (`e2e/setup/reconciliation.ts`).
 */
export interface ReconciliationJourneySeed {
  entityId: number;
  receipts: Record<
    ProjectName,
    {
      voucherId: string;
      voucherNo: string;
      /** A second receipt of the dealer, a part of the advance, which a colleague matches meanwhile. */
      partNo: string;
      orderId: string;
      soNo: string;
      dealer: string;
    }
  >;
}
/**
 * HR3: per project, a closed month of company 1 with two orders the Lead Converter confirmed: one
 * waiting for its payment, one paid in full and its part released (`e2e/setup/incentives.ts`).
 */
export interface IncentiveJourneySeed {
  entityId: number;
  converterId: string;
  months: Record<ProjectName, { month: string; waitingSoNo: string; paidSoNo: string }>;
}
// FN3 collections
/**
 * FN3: per project, a customer of company 1 with a WhatsApp chat on the company's number and a
 * consent, held by the journeys' Lead Converter, and the number of the confirmed order whose
 * advance the reminder job reminds (`e2e/setup/collections.ts`). The phones are the journeys' own.
 */
export const COLLECTIONS_CUSTOMERS: Record<
  ProjectName,
  { name: string; phone: string; soNo: string }
> = {
  'desktop-light': { name: 'Bhim Singh Rathore', phone: '9900001131', soNo: 'SS/SO/2026-27/9111' },
  'desktop-dark': { name: 'Kesar Devi Choudhary', phone: '9900001132', soNo: 'SS/SO/2026-27/9112' },
  phone: { name: 'Govind Ram Jat', phone: '9900001133', soNo: 'SS/SO/2026-27/9113' },
};

export interface CollectionsJourneySeed {
  entityId: number;
  /**
   * Per project: the order, and how many reminders of its advance each of the two runs of the
   * reminder job queued, on the seed's clock (one, then none).
   */
  orders: Record<
    ProjectName,
    { orderId: string; soNo: string; firstRun: number; secondRun: number }
  >;
}

export function emailFor(key: string): string {
  return `e2e-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}@shakti.test`;
}

/** What the seed hands the specs. */
// HR1 people and leave
/**
 * Whose sign-in the night closed, per project (person-leaves.spec.ts), written by the seed
 * (`e2e/setup/person-leaves.ts`): RCREF has each back on its staff list since, and each has a role in
 * the other company too, which RCREF's screens never name. Names for the journeys alone.
 */
export const PERSON_LEAVES_JOURNEY = {
  company: { entityId: 4, name: 'RCREF' },
  other: { entityId: 2, name: 'Shakti Motor Pumps' },
  closed: {
    'desktop-light': 'Hukum Chand Sharma',
    'desktop-dark': 'Omprakash Sain',
    phone: 'Rameshwar Dayal',
  },
} as const satisfies { closed: Record<ProjectName, string> } & Record<string, unknown>;

/**
 * HR1's journeys (hr.spec.ts), written by the seed (`e2e/setup/hr.ts`): the tele-caller on company
 * 1's staff, reporting to the team lead, who asks for leave that the team lead approves; per
 * project a leave type of company 1 with the tele-caller's balance topped up to `startingDays`, so
 * each project's balance is its own; HR's holiday for RCREF, a company no leave journey asks in,
 * on a day of each project's own; and the snapshot company's staff, which only the seed writes,
 * for the directory's picture. Every name, day and figure is a test value for these journeys
 * alone, never a leave rule.
 */
export const HR_JOURNEY = {
  entityId: 1,
  asker: { name: 'Neha Saini', office: 'Journey office', joinedOn: '2025-04-01' },
  lead: { name: 'Rakesh Choudhary', office: 'Journey office', joinedOn: '2024-04-01' },
  /** On the staff under the team lead with no sign-in, so HR asks for their leave. */
  noSignIn: { name: 'Mohan Lal Meena', office: 'Journey office', joinedOn: '2025-04-01' },
  /** What only some may read of that person: the phone, and the words of leave that was refused. */
  noSignInOwn: {
    phone: '+919829000417',
    leaveDay: '2025-05-05',
    note: 'A treatment at the hospital in Jaipur',
    refusal: 'Asked for after the day itself',
  },
  leaveTypes: {
    'desktop-light': 'Journey leave, light',
    'desktop-dark': 'Journey leave, dark',
    phone: 'Journey leave, phone',
  },
  startingDays: 30,
  grantReason: 'Days for the journeys',
  /** Each project asks for leave in a decade of its own, from these days on. */
  firstLeaveDays: {
    'desktop-light': '2040-01-02',
    'desktop-dark': '2050-01-03',
    phone: '2060-01-05',
  },
  holiday: {
    company: 'RCREF',
    /** Month and day of next year, per project, so two projects never name the same day. */
    days: { 'desktop-light': '03-02', 'desktop-dark': '03-03', phone: '03-04' },
  },
  snapshot: {
    lead: { name: 'Snapshot Team Lead', office: 'Snapshot office', joinedOn: '2024-04-01' },
    caller: { name: 'Snapshot Tracked Caller', office: 'Snapshot office', joinedOn: '2025-04-01' },
    helper: { name: 'Snapshot Field Helper', office: 'Snapshot godown', joinedOn: '2025-06-02' },
  },
} as const;

export interface SeededUsers {
  /** The moment Home's journeys move their clocks to: 11:00 of the day the seed made. */
  homeAt: string;
  /** Authenticator secrets (base32) of the enrolled roles, keyed by role key. */
  totpSecrets: Record<string, string>;
  /** Per project: a set-password link for an invited person. */
  setPasswordLinks: Record<ProjectName, string>;
  /** Per project: a person whose role needs an authenticator app that is not set up yet. */
  enrolEmails: Record<ProjectName, string>;
  /** Per project: a person with an authenticator app, for the sign-in code screen. */
  verifyUsers: Record<ProjectName, { email: string; secret: string }>;
  /**
   * Per project: another such person for the profile journey, so two journeys never type the
   * same code for the same person at once and the theme they switch is theirs alone.
   */
  profileUsers: Record<ProjectName, { email: string; secret: string }>;
  /**
   * SR1 hardening: per project, a field engineer for the "Where you are signed in" journey, with
   * one phone signed in to the field app (a Galaxy M14) on every seed run.
   */
  signInsUsers: Record<ProjectName, string>;
  /** A lead only company 2 holds, for the company switcher journey. */
  secondCompanyLead: string;
  /** The quote journeys' fixtures. */
  quotes: QuoteJourneySeed;
  /** The WhatsApp quote journeys' fixtures. */
  whatsappQuotes: WhatsAppQuoteSeed;
  /** The order journeys' fixtures. */
  orders: OrderJourneySeed;
  /** FN1: the finance journeys' confirmed orders. */
  finance: FinanceJourneySeed;
  /** TC3: the reconciliation journeys' receipts and orders. */
  reconciliation: ReconciliationJourneySeed;
  /** HR3: the incentive journeys' closed months. */
  incentives: IncentiveJourneySeed;
  /** FN3: the collections journeys' orders and reminder runs. */
  collections: CollectionsJourneySeed;
  /** The UAT journeys' fixtures. */
  uat: UatJourneySeed;
  /** H2: the reservation journeys' fixtures. */
  reservations: ReservationJourneySeed;
  /** J2: the loan journeys' orders. */
  loans: LoanJourneySeed;
  /** J9: the visit journeys' chats. */
  visits: VisitJourneySeed;
  /** VC1: the Command journeys' filed requests. */
  voiceCommands: VoiceCommandJourneySeed;
  /**
   * The vault recordings' ids, so their pages open by address however far down the vault list
   * later files push them.
   */
  recordings: { snapshot: string; reader: string };
  /** HR1: per project, the first day its leave journey may ask for (`e2e/setup/hr.ts`). */
  hr: {
    leaveDays: Record<ProjectName, string>;
    /** The same for the person with no sign-in, for whom HR asks. */
    noSignInLeaveDays: Record<ProjectName, string>;
    /** The staff record of the person with no sign-in. */
    noSignInId: string;
  };
  /** HR2: per project, the asker's late, absent and waiting days (`e2e/setup/attendance.ts`). */
  attendance: AttendanceJourneySeed;
}

export const AUTH_DIR = join(import.meta.dirname, '..', '.auth');

export function storageStatePath(role: SignedInRole): string {
  return join(AUTH_DIR, `${role}.json`);
}

export function seededUsers(): SeededUsers {
  return JSON.parse(readFileSync(join(AUTH_DIR, 'users.json'), 'utf8')) as SeededUsers;
}

/**
 * WhatsApp (messages.spec.ts): each company's number as Meta names it, a customer per project for
 * the tele-caller in company 1 whose message waits for a reply (written again by every seed run,
 * so its reply window is open), and the snapshot company's chat with one customer.
 */
export const WHATSAPP = {
  numbers: {
    1: { e164: '+919900000101', phoneNumberId: 'e2e-whatsapp-1' },
    // The quote journeys' company: the WhatsApp quote journeys send from it (setup/whatsapp-quotes.ts).
    2: { e164: '+919900000102', phoneNumberId: 'e2e-whatsapp-2' },
    3: { e164: '+919900000103', phoneNumberId: 'e2e-whatsapp-3' },
  },
  customers: {
    'desktop-light': { name: 'Sunita Meena', phone: '98765 40051' },
    'desktop-dark': { name: 'Mohan Lal Saini', phone: '98765 40052' },
    phone: { name: 'Hemraj Yadav', phone: '98765 40053' },
  },
  customerMessage: 'Is the 3 HP solar pump available this week?',
  template: { name: 'visit_update', meaning: 'Visit date' },
  snapshot: {
    customer: SNAPSHOT_LEADS[1],
    message: 'When will the engineer come for the site visit?',
    // W2: a photo the customer sent more than three years ago, whose file the media retention job
    // removed; its caption stays (setup/whatsapp.ts).
    removedPhotoCaption: 'Photo of the old pump nameplate',
  },
} as const;

/**
 * U1: the vendors the seed keeps for the procurement screenshots (setup/procurement.ts), each
 * name starting with the word the journeys search for, so the pictured list holds these alone
 * whatever vendors the journeys add. Their quotes are the snapshot company's.
 */
export const SNAPSHOT_VENDORS = {
  search: 'Marudhar',
  cables: 'Marudhar Cables and Wires',
  solar: 'Marudhar Solar Traders',
} as const;

/**
 * J3's document journeys (documents.spec.ts), written by the seed (`e2e/setup/documents.ts`): in
 * company 1, customers the Field Engineer looks after. The first has a bill and an identity paper
 * already filed, masked copies of test pictures, for the screenshots; each project has a customer
 * of its own the Project Manager uploads to. The last four digits are a test value.
 */
export const DOCUMENTS_JOURNEY = {
  entityId: 1,
  filed: {
    accountId: '0199e2e0-0000-7000-8000-0000000d0001',
    name: 'Journey documents customer',
    lastFour: '4821',
  },
  /**
   * The made-up Aadhaar number on the identity paper the Project Manager uploads, with a valid
   * check digit (`pdf.test.ts`), so the masking step finds and hides it; only its last four digits
   * may show afterwards.
   */
  uploadedAadhaar: '2345 6789 0124',
  uploads: {
    'desktop-light': {
      accountId: '0199e2e0-0000-7000-8000-0000000d0011',
      name: 'Journey uploads, light',
    },
    'desktop-dark': {
      accountId: '0199e2e0-0000-7000-8000-0000000d0012',
      name: 'Journey uploads, dark',
    },
    phone: { accountId: '0199e2e0-0000-7000-8000-0000000d0013', name: 'Journey uploads, phone' },
  },
} as const;

/**
 * U2's purchase order journeys (`e2e/purchase-orders.spec.ts`): the serial-tracked pump the
 * cables vendor supplies, each project's sent order of two pumps in company 1 to receive, and the
 * snapshot company's approved order the sheets' screenshots show.
 */
export const PURCHASE_ORDER_JOURNEY = {
  pump: { sku: 'JRN-PMP-5', name: 'Journey pump 5 HP', pattern: 'JP-[0-9]{4}' },
  receiveNo: {
    'desktop-light': 'JRN/PO/2026-27/0101',
    'desktop-dark': 'JRN/PO/2026-27/0102',
    phone: 'JRN/PO/2026-27/0103',
  },
  snapshotNo: 'SNP/PO/2026-27/0001',
  /** Per project, an approved order the Inventory Manager sends by email (review R7). */
  emailNo: {
    'desktop-light': 'JRN/PO/2026-27/0111',
    'desktop-dark': 'JRN/PO/2026-27/0112',
    phone: 'JRN/PO/2026-27/0113',
  },
  /** The supplier those orders go to, and its person with an email address. */
  emailVendor: 'Journey pump supplier',
  emailContact: { name: 'Orders desk', email: 'orders@pump-supplier.example.in' },
} as const;

const poId = (n: number) => `0199e2e0-0000-7000-8000-00000000f${n.toString(16).padStart(3, '0')}`;

/** The fixed ids of U2's journey fixtures (`e2e/setup/purchase-orders.ts`). */
export const PURCHASE_ORDER_IDS = {
  pump: poId(0x001),
  pumpRate: poId(0x002),
  pumpVendor: poId(0x003),
  snapshotOrder: poId(0x010),
  snapshotLine: poId(0x011),
  orders: { 'desktop-light': poId(0x020), 'desktop-dark': poId(0x021), phone: poId(0x022) },
  lines: { 'desktop-light': poId(0x030), 'desktop-dark': poId(0x031), phone: poId(0x032) },
  emailVendor: poId(0x004),
  emailContact: poId(0x005),
  emailOrders: { 'desktop-light': poId(0x040), 'desktop-dark': poId(0x041), phone: poId(0x042) },
  emailLines: { 'desktop-light': poId(0x050), 'desktop-dark': poId(0x051), phone: poId(0x052) },
} as const;

/**
 * J1's project journeys (projects.spec.ts), written by the seed (`e2e/setup/projects.ts`) afresh
 * each run: per journey project, in company 1, two confirmed orders of the journeys' customer with
 * its site, each with its project of the five standard steps, all open, run by the Project
 * Manager. The first the Project Manager moves; on the second the Field Engineer is named, and
 * nobody moves it. A third order, of a customer of its own, has no project until the Project
 * Manager starts one. Every name here is a test value for these journeys alone.
 */
export const PROJECT_JOURNEY = {
  entityId: 1,
  /** The Project Manager's project of each journey project, which the journey moves. */
  managed: {
    'desktop-light': 'JRN/PRJ/2098-99/0001',
    'desktop-dark': 'JRN/PRJ/2098-99/0002',
    phone: 'JRN/PRJ/2098-99/0003',
  },
  /** The Field Engineer's project of each journey project, which nobody moves. */
  engineered: {
    'desktop-light': 'JRN/PRJ/2098-99/0011',
    'desktop-dark': 'JRN/PRJ/2098-99/0012',
    phone: 'JRN/PRJ/2098-99/0013',
  },
  /** The projects' ids, as the seed writes them. */
  ids: {
    managed: {
      'desktop-light': '01990000-0000-7000-8000-0000e2e00110',
      'desktop-dark': '01990000-0000-7000-8000-0000e2e00111',
      phone: '01990000-0000-7000-8000-0000e2e00112',
    },
    engineered: {
      'desktop-light': '01990000-0000-7000-8000-0000e2e00210',
      'desktop-dark': '01990000-0000-7000-8000-0000e2e00211',
      phone: '01990000-0000-7000-8000-0000e2e00212',
    },
  },
  /**
   * Per journey project, a confirmed order with no project, of a customer of its own, which the
   * Project Manager starts a project for from the order page and then finds on Account 360.
   */
  start: {
    soNo: {
      'desktop-light': 'JRN/SO/2098-99/0021',
      'desktop-dark': 'JRN/SO/2098-99/0022',
      phone: 'JRN/SO/2098-99/0023',
    },
    orderIds: {
      'desktop-light': '01990000-0000-7000-8000-0000e2e00300',
      'desktop-dark': '01990000-0000-7000-8000-0000e2e00301',
      phone: '01990000-0000-7000-8000-0000e2e00302',
    },
    accountIds: {
      'desktop-light': '01990000-0000-7000-8000-0000e2e00030',
      'desktop-dark': '01990000-0000-7000-8000-0000e2e00031',
      phone: '01990000-0000-7000-8000-0000e2e00032',
    },
    customer: 'Journey new project customer',
  },
  customer: 'Journey project customer',
  village: 'Journey village',
} as const;

/**
 * J6's QC and cost journeys (qc-costs.spec.ts), written by the seed (`e2e/setup/qc-costs.ts`)
 * afresh each run: in company 1, a quality checklist for the commercial solar step "Installation
 * check" (a step no other journey's project has), and per journey project a project of a customer
 * of its own with that step open, run by the Project Manager. The Project Manager fills and submits
 * its check, the Executive signs it off and adds and reverses a labour charge. Every name and
 * figure here is a test value for these journeys alone.
 */
export const QC_JOURNEY = {
  entityId: 1,
  projects: {
    'desktop-light': 'JRN/PRJ/2098-99/0031',
    'desktop-dark': 'JRN/PRJ/2098-99/0032',
    phone: 'JRN/PRJ/2098-99/0033',
  },
  ids: {
    'desktop-light': '01990000-0000-7000-8000-0000e2e60200',
    'desktop-dark': '01990000-0000-7000-8000-0000e2e60201',
    phone: '01990000-0000-7000-8000-0000e2e60202',
  },
  stepKey: 'jrn_qc_check',
  stepTitle: 'Installation check',
  items: {
    earthing: 'Earthing done',
    voltage: 'Output voltage',
    panels: 'Panels from the front',
  },
  customer: 'Journey quality check customer',
} as const;

/**
 * F3: per journey project, a farmer-pumps job of company 1 run by the Project Manager, whose survey
 * the Field Engineer filled and submitted on the field app with a site photo, and whose customer
 * signed at handover (`e2e/setup/field-jobs.ts`, field-jobs.spec.ts).
 */
export const FIELD_JOBS_JOURNEY = {
  entityId: 1,
  projects: {
    'desktop-light': 'JRN/PRJ/2098-99/0161',
    'desktop-dark': 'JRN/PRJ/2098-99/0162',
    phone: 'JRN/PRJ/2098-99/0163',
  },
  ids: {
    'desktop-light': '01990000-0000-7000-8000-0000e2f30200',
    'desktop-dark': '01990000-0000-7000-8000-0000e2f30201',
    phone: '01990000-0000-7000-8000-0000e2f30202',
  },
  customer: 'Journey field survey customer',
  signer: 'Journey signer',
  /** The delivery of each project's order, its arrival recorded in the field app. */
  dispatchIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2f30d00',
    'desktop-dark': '01990000-0000-7000-8000-0000e2f30d01',
    phone: '01990000-0000-7000-8000-0000e2f30d02',
  },
} as const;

/**
 * F1: the phones of Admin › People › Phones (field-phones.spec.ts), written by the seed
 * (`e2e/setup/field.ts`) as the auth module would: for the screenshot, a phone of the snapshot
 * company's tele-caller at fixed times, only ever shown; and per project, a field engineer of
 * company 1 whose phone the Executive signs out, signed in again by every seed run.
 */
export const FIELD_PHONES = {
  snapshot: {
    deviceId: '0199e2e0-0000-4000-8000-00000000f001',
    model: 'Galaxy M14',
    appVersion: '1.0.0',
    signedInAt: '2026-11-20T04:30:00Z',
    lastSeenAt: '2026-11-26T06:45:00Z',
    // G4: its sync lines on Phones, as the mobile routes keep them (docs/runs/phase4/g4-phase4-exit.md).
    sync: {
      lastSyncedAt: '2026-11-26T06:45:00Z',
      photosWaiting: 2,
      oldestPhotoAt: '2026-11-25T11:10:00Z',
      commandsWaiting: 3,
    },
  },
  // fu-phone-empty: the snapshot caller's lost phone, emptied, at fixed times.
  snapshotEmptied: {
    deviceId: '0199e2e0-0000-4000-8000-00000000f002',
    model: 'Vivo Y28',
    appVersion: '1.0.0',
    signedInAt: '2026-11-02T05:00:00Z',
    lastSeenAt: '2026-11-18T12:10:00Z',
    askedAt: '2026-11-19T04:20:00Z',
    toldAt: '2026-11-19T09:45:00Z',
    emptiedAt: '2026-11-19T09:46:00Z',
    changes: 4,
    photos: 1,
  },
  owners: {
    'desktop-light': {
      name: 'E2E phone owner desktop-light',
      deviceId: '0199e2e0-0000-4000-8000-00000000f011',
    },
    'desktop-dark': {
      name: 'E2E phone owner desktop-dark',
      deviceId: '0199e2e0-0000-4000-8000-00000000f012',
    },
    phone: { name: 'E2E phone owner phone', deviceId: '0199e2e0-0000-4000-8000-00000000f013' },
  },
  ownerModel: 'Redmi Note 13',
  // fu-phone-empty: each owner's lost phones, made again by every seed run: one the Project Manager
  // orders emptied, one an Executive does, one a colleague used after them (the next project's
  // owner), one two people order at once, and one whose order is taken back. The last digits of a
  // project's phones follow its owner's own.
  lost: {
    byManager: { model: 'Poco M6', digit: '2' },
    byExecutive: { model: 'Moto G34', digit: '3' },
    shared: { model: 'Realme C53', digit: '4' },
    raced: { model: 'Nokia G42', digit: '5' },
    takenBack: { model: 'Itel P55', digit: '6' },
  },
} as const satisfies {
  owners: Record<ProjectName, { name: string; deviceId: string }>;
  [key: string]: unknown;
};

/**
 * A lost phone of a project's owner as the app itself would send it: its installation, and the
 * token it signed in with, made of words so that it is no secret.
 */
export function lostPhoneOf(project: ProjectName, by: keyof typeof FIELD_PHONES.lost) {
  const { model, digit } = FIELD_PHONES.lost[by];
  const deviceId = FIELD_PHONES.owners[project].deviceId.replace(/f01/, `f0${digit}`);
  return {
    // A colleague's `shared` phone stands on the same page as one's own: each has its own model.
    model: by === 'shared' ? `${model} ${String(PROJECTS.indexOf(project) + 1)}G` : model,
    deviceId,
    refreshToken: `made-up-${by}-${project}-`.padEnd(43, 'x').slice(0, 43),
    waiting: { changes: 5, photos: 2 },
  };
}

/** The colleague who used a project's `shared` phone after its owner: the next project's owner. */
export const phoneColleagueOf = (project: ProjectName): ProjectName =>
  PROJECTS[(PROJECTS.indexOf(project) + 1) % PROJECTS.length] ?? project;

/** The sign-in email of a project's phone owner. */
export const fieldPhoneOwnerKey = (project: ProjectName) => `fieldPhoneOwner-${project}`;

/**
 * D2's dispatch journeys (`e2e/dispatch.spec.ts`), written by the seed (`e2e/setup/dispatch.ts`):
 * per journey project, in company 1, a confirmed order of a pump tracked by serial and two panels
 * held in the stock journey's godown, worth more than the e-way bill threshold, and a confirmed
 * order of two panels held one in each of two godowns (the split). Every name and amount here is
 * a test value for these journeys alone, never a client figure.
 */
export const DISPATCH_JOURNEY = {
  entityId: 1,
  customer: 'Journey dispatch farm',
  village: 'Chomu',
  secondHub: { code: 'JRN-HUB2', name: 'Journey second godown', bin: 'JB-01' },
  pump: { sku: 'JRN-DSP-PMP', name: 'Journey dispatch pump' },
  panel: { sku: 'JRN-DSP-PNL', name: 'Journey dispatch panel' },
  /** The pump's serial each project picks. */
  serial: { 'desktop-light': 'JDP-0101', 'desktop-dark': 'JDP-0102', phone: 'JDP-0103' },
  /** One e-way bill per consignment: a number is refused on a second dispatch of the company. */
  ewayBillNo: {
    'desktop-light': '281234567801',
    'desktop-dark': '281234567802',
    phone: '281234567803',
  },
  orderNo: {
    'desktop-light': 'JRN/SO/2098-99/D001',
    'desktop-dark': 'JRN/SO/2098-99/D002',
    phone: 'JRN/SO/2098-99/D003',
  },
  splitNo: {
    'desktop-light': 'JRN/SO/2098-99/D011',
    'desktop-dark': 'JRN/SO/2098-99/D012',
    phone: 'JRN/SO/2098-99/D013',
  },
} as const;

const dispatchId = (n: number) =>
  `0199e2e0-0000-7000-8000-00000000d${n.toString(16).padStart(3, '0')}`;

/** The fixed ids of D2's journey fixtures. */
export const DISPATCH_IDS = {
  account: dispatchId(0x001),
  link: dispatchId(0x002),
  site: dispatchId(0x003),
  pump: dispatchId(0x004),
  panel: dispatchId(0x005),
  pumpRate: dispatchId(0x006),
  panelRate: dispatchId(0x007),
  orders: {
    'desktop-light': dispatchId(0x010),
    'desktop-dark': dispatchId(0x011),
    phone: dispatchId(0x012),
  },
  splits: {
    'desktop-light': dispatchId(0x020),
    'desktop-dark': dispatchId(0x021),
    phone: dispatchId(0x022),
  },
} as const;

/**
 * J5's scheduling journey (schedule.spec.ts), written by the seed (`e2e/setup/schedule.ts`) afresh
 * each run: per journey project, in company 1, a project whose five standard steps are all open
 * and none has a visit (so it waits for one, longer than any other journey's), and a second project
 * with a visit booked for the Field Engineer on the journey's own day from 10:00 to 11:00, which the journey's new visit
 * clashes with; the Field Engineer's time away is cleared. Each journey project has a day of its
 * own, far ahead. Every name here is a test value for these journeys alone.
 */
export const SCHEDULE_JOURNEY = {
  entityId: 1,
  waiting: {
    'desktop-light': 'JRN/PRJ/2098-99/0041',
    'desktop-dark': 'JRN/PRJ/2098-99/0042',
    phone: 'JRN/PRJ/2098-99/0043',
  },
  booked: {
    'desktop-light': 'JRN/PRJ/2098-99/0051',
    'desktop-dark': 'JRN/PRJ/2098-99/0052',
    phone: 'JRN/PRJ/2098-99/0053',
  },
  /** The booked visits' projects, as the seed writes their ids. */
  bookedIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2e50201',
    'desktop-dark': '01990000-0000-7000-8000-0000e2e50211',
    phone: '01990000-0000-7000-8000-0000e2e50221',
  },
  /** The waiting projects, by which their Book is found: all of them are the same customer's. */
  waitingIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2e50200',
    'desktop-dark': '01990000-0000-7000-8000-0000e2e50210',
    phone: '01990000-0000-7000-8000-0000e2e50220',
  },
  /** The journey's day in IST, `YYYY-MM-DD`, and as typed, DD-MM-YYYY. */
  day: {
    'desktop-light': '2098-06-02',
    'desktop-dark': '2098-06-03',
    phone: '2098-06-04',
  },
  typedDay: {
    'desktop-light': '02-06-2098',
    'desktop-dark': '03-06-2098',
    phone: '04-06-2098',
  },
  /** The journey's day as the schedule says it. */
  dayInWords: {
    'desktop-light': 'Monday 02-06-2098',
    'desktop-dark': 'Tuesday 03-06-2098',
    phone: 'Wednesday 04-06-2098',
  },
  /** The day the journey records the engineer away, the week after its own. */
  awayDay: {
    'desktop-light': '09-06-2098',
    'desktop-dark': '10-06-2098',
    phone: '11-06-2098',
  },
  customer: 'Journey schedule customer',
  village: 'Journey schedule village',
} as const satisfies {
  waiting: Record<ProjectName, string>;
  booked: Record<ProjectName, string>;
  bookedIds: Record<ProjectName, string>;
  waitingIds: Record<ProjectName, string>;
  day: Record<ProjectName, string>;
  typedDay: Record<ProjectName, string>;
  awayDay: Record<ProjectName, string>;
  [key: string]: unknown;
};

/**
 * DP1's privacy journeys (privacy.spec.ts), written by the seed (`e2e/setup/privacy.ts`): per
 * project, a customer of company 1 with one person and a phone, whose privacy cases the Executive
 * logs, a second whose records the Executive erases, and a third the Executive erases with the
 * customer merged into it, both made again once a run has erased them; so are one of two people of
 * a customer, with two notes nothing shows to be hers, and one with an order under way;
 * a case of company 1 the General Manager reads, and one of a person on a shared customer to erase. RCREF's grievance officer is the one below, set by
 * the seed before any journey and saved again unchanged by the journey, so the landing page's
 * picture, which lists every company's officer, holds the same line whichever journey runs first;
 * Shakti Motor Pumps has none, so its register shows the missing-officer notice. Every name and
 * number is a test value.
 */
export const PRIVACY_JOURNEY = {
  entityId: 1,
  contactCompany: { entityId: 4, name: 'RCREF' },
  officer: {
    name: 'Journey grievance officer',
    email: 'grievance@rcref.example',
    phone: '+919876543210',
  },
  /** On a customer with another person, with a case to erase in hand that no journey finishes. */
  readFarm: 'Journey read-only farm',
  readPerson: 'Journey read-only person',
  readNote: 'Journey note about the well behind the house',
  noOfficerCompany: { entityId: 2, name: 'Shakti Motor Pumps' },
  projects: {
    'desktop-light': { tag: 'DL' },
    'desktop-dark': { tag: 'DD' },
    phone: { tag: 'PH' },
  },
} as const;

/** The people of one project's privacy journey. */
export function privacyJourneyOf(project: ProjectName) {
  const { tag } = PRIVACY_JOURNEY.projects[project];
  return {
    farm: `Journey privacy farm ${tag}`,
    person: `Journey privacy person ${tag}`,
    eraseFarm: `Journey erase farm ${tag}`,
    erasePerson: `Journey erase person ${tag}`,
    joinedFarm: `Journey joined farm ${tag}`,
    joinedPerson: `Journey joined person ${tag}`,
    // fu-erase-own: one of two people of a customer, whose records nothing shows to be hers.
    sharedFarm: `Journey shared farm ${tag}`,
    sharedPerson: `Journey asking person ${tag}`,
    sharedOther: `Journey staying person ${tag}`,
    // One with an order under way, which her erasure waits for.
    orderFarm: `Journey order farm ${tag}`,
    orderPerson: `Journey order person ${tag}`,
    // One whose order was cancelled since, so that the case can be finished.
    readyFarm: `Journey ready farm ${tag}`,
    // fu-erase-assistants: one whose phone somebody on another customer has too, with a WhatsApp
    // chat on it that is on neither.
    numberFarm: `Journey number farm ${tag}`,
    numberPerson: `Journey number person ${tag}`,
    numberOther: `Journey same-phone person ${tag}`,
  };
}

/** What was written in the chat on the number two people have. */
export const PRIVACY_NUMBER_CHAT = 'When will the pump for the lower field come?';

/** The notes of the customer two people share; the second names the one who asks. */
export const privacySharedNotes = (person: string) =>
  ['Journey note about the gate on the left', `Journey note: ${person} will call back`] as const;

/**
 * J7's document journeys (`e2e/document-collection.spec.ts`), written by the seed (`e2e/setup/
 * document-collection.ts`): per journey project, in company 1, a customer with a WhatsApp chat and
 * a consent, and a project run by the Project Manager, asked for the survey's papers, with three
 * papers the customer sent back waiting for a person: two the journey files, one it rejects. The
 * company has an approved template for asking. Every name and number is a test value.
 */
export const DOCUMENT_COLLECTION_JOURNEY = {
  entityId: 1,
  projects: {
    'desktop-light': {
      projectId: '0199e2e0-0000-7000-8000-0000000e0104',
      projectNo: 'JWD/PRJ/2026-27/0001',
      customer: 'Journey WhatsApp papers, light',
      phone: '+919876540061',
    },
    'desktop-dark': {
      projectId: '0199e2e0-0000-7000-8000-0000000e0114',
      projectNo: 'JWD/PRJ/2026-27/0002',
      customer: 'Journey WhatsApp papers, dark',
      phone: '+919876540062',
    },
    phone: {
      projectId: '0199e2e0-0000-7000-8000-0000000e0124',
      projectNo: 'JWD/PRJ/2026-27/0003',
      customer: 'Journey WhatsApp papers, phone',
      phone: '+919876540063',
    },
  },
  template: { name: 'documents_requested_journey', label: 'Asking for documents' },
  /** The Field Engineer on each of the three projects, as `emailFor` names them. */
  engineer: { key: 'papersEngineer', name: 'Journey papers engineer' },
} as const;

/**
 * J4: per journey project, a PM Surya Ghar project of company 1 whose subsidy flow is at the
 * feasibility stage (`e2e/setup/subsidy.ts`): the portal registration approved, the sanctioned load
 * recorded and the load letter filed. The Project Manager sends the feasibility gate, the General
 * Manager returns it with a reason, the Project Manager sends it again and the General Manager
 * records the approval, which locks the load. Every name here is a test value for these journeys.
 */
export const SUBSIDY_JOURNEY = {
  entityId: 1,
  projectNo: {
    'desktop-light': 'JRN/PRJ/2098-99/0141',
    'desktop-dark': 'JRN/PRJ/2098-99/0142',
    phone: 'JRN/PRJ/2098-99/0143',
  },
  projectIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2e40100',
    'desktop-dark': '01990000-0000-7000-8000-0000e2e40101',
    phone: '01990000-0000-7000-8000-0000e2e40102',
  },
  customer: 'Journey rooftop customer',
  village: 'Journey village',
  load: '5.00',
  returnReason: 'The load letter is not signed by the electricity company',
} as const;

/**
 * J10 DISCOM packs (discom-packs.spec.ts, setup/discom-packs.ts): per project, in company 1, a PM
 * Surya Ghar project of its own at feasibility, the portal registration approved and the load
 * letter filed, as J4's journey starts; the Project Manager prepares and sends its packs.
 */
export const DISCOM_PACK_JOURNEY = {
  entityId: 1,
  projectNo: {
    'desktop-light': 'JRN/PRJ/2098-99/0151',
    'desktop-dark': 'JRN/PRJ/2098-99/0152',
    phone: 'JRN/PRJ/2098-99/0153',
  },
  projectIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2a10100',
    'desktop-dark': '01990000-0000-7000-8000-0000e2a10101',
    phone: '01990000-0000-7000-8000-0000e2a10102',
  },
  customer: 'Journey pack customer',
  village: 'Journey pack village',
  load: '5.00',
  returnReason: 'The single-line diagram needs the inverter on the order',
} as const;

/**
 * J9 visit booking (visits.spec.ts, setup/visits.ts): per project, in company 1, a customer who
 * writes on WhatsApp and agreed to messages there, with a project waiting for a visit, which the
 * Project Manager books from the slot finder's free times, and a second project with a visit the
 * WhatsApp assistant proposed from the time the customer picked, waiting on the board for a
 * person; and the company's `visit_booked` and `visit_cancelled` templates, approved and mapped.
 * Every name and number here is a test value for these journeys alone.
 */
export const VISIT_JOURNEY = {
  entityId: 1,
  waiting: {
    'desktop-light': 'JRN/PRJ/2098-99/0061',
    'desktop-dark': 'JRN/PRJ/2098-99/0062',
    phone: 'JRN/PRJ/2098-99/0063',
  },
  picked: {
    'desktop-light': 'JRN/PRJ/2098-99/0071',
    'desktop-dark': 'JRN/PRJ/2098-99/0072',
    phone: 'JRN/PRJ/2098-99/0073',
  },
  /** The journey's day in IST, `YYYY-MM-DD`: the picked visit's, and the first the finder offers. */
  day: {
    'desktop-light': '2098-07-07',
    'desktop-dark': '2098-07-08',
    phone: '2098-07-09',
  },
  customers: {
    'desktop-light': { name: 'Journey visit customer one', phone: '98765 41071' },
    'desktop-dark': { name: 'Journey visit customer two', phone: '98765 41072' },
    phone: { name: 'Journey visit customer three', phone: '98765 41073' },
  },
  village: 'Journey visit village',
  template: { name: 'e2e_visit_booked', label: 'Site visit booked (journeys)' },
  cancelTemplate: { name: 'e2e_visit_cancelled', label: 'Site visit cancelled (journeys)' },
} as const;

/** What the seed made for the visit journeys: each project's chat. */
export interface VisitJourneySeed {
  threads: Record<ProjectName, string>;
}

// --- AG2 the Project Orchestrator -------------------------------------------------------------

/**
 * AG2's journeys (orchestrator.spec.ts, setup/orchestrator.ts): per project, in company 1, one
 * project the Project Manager runs, its survey twenty days old with a visit already proposed for
 * it (so the project waits in no visit queue another journey reads), and three suggestions of the
 * Project Orchestrator about it waiting for a decision under Needs approval, recorded through
 * `agents.run.record` as the agent (no model): a visit to the installation by the Field Engineer on
 * the journey's day from 10:00 to 12:00 IST, a request for the survey's missing documents to a
 * customer who writes on WhatsApp and agreed to messages there, and the alert of the late survey.
 * No name or number is client data.
 */
export const ORCHESTRATOR_JOURNEY = {
  entityId: 1,
  project: {
    'desktop-light': 'JRN/PRJ/2098-99/0081',
    'desktop-dark': 'JRN/PRJ/2098-99/0082',
    phone: 'JRN/PRJ/2098-99/0083',
  },
  /** The visit's day in IST, `YYYY-MM-DD`. */
  day: {
    'desktop-light': '2098-08-11',
    'desktop-dark': '2098-08-12',
    phone: '2098-08-13',
  },
  customers: {
    'desktop-light': { name: 'Journey orchestrator customer one', phone: '+919876541081' },
    'desktop-dark': { name: 'Journey orchestrator customer two', phone: '+919876541082' },
    phone: { name: 'Journey orchestrator customer three', phone: '+919876541083' },
  },
} as const;

/**
 * FN6 job costing (job-costs.spec.ts, setup/job-costs.ts): in company 1, one job made through the
 * sources' own tables, so FN6's triggers write its costs: a confirmed order with its budget (one
 * pump at ₹30,000), a project, a delivered dispatch, a labour charge and its reversal, a crane
 * charge, an approved expense line, a warranty replacement with the supplier's credit, a linked
 * sales invoice with GST and a credit note, and a visit by the seeded field engineer. Every name
 * and figure here is a test value for these journeys alone.
 */
export const JOB_COST_JOURNEY = {
  entityId: 1,
  orderId: '01990000-0000-7000-8000-0000e2f60100',
  soNo: 'JRN/SO/2098-99/0901',
  projectId: '01990000-0000-7000-8000-0000e2f60200',
  projectNo: 'JRN/PRJ/2098-99/0901',
  customer: 'Journey job cost customer',
  dispatchNo: 9701,
  claimNo: 'JRN/WC/0901',
  invoiceNo: 'JRN/INV/0901',
  creditNoteNo: 'JRN/CN/0901',
  figures: {
    material: '₹30,000.00',
    labour: '₹0.00',
    expense: '₹850.00',
    warranty: '₹3,000.00',
    other: '₹1,200.00',
    cost: '₹35,050.00',
    budget: '₹30,000.00',
    revenue: '₹45,000.00',
    margin: '₹9,950.00',
    share: '22.11%',
  },
  /** A second job of the same day, whose pump cost more than its budget; it is not billed. */
  over: {
    orderId: '01990000-0000-7000-8000-0000e2f60110',
    soNo: 'JRN/SO/2098-99/0911',
    dispatchNo: 9711,
    material: '₹34,500.00',
    budget: '₹30,000.00',
    by: '₹4,500.00',
  },
} as const;

// --- VC1 Voice Command mode -----------------------------------------------------------------------

/**
 * VC1's journeys (voice-command.spec.ts, setup/voice-command.ts): per project, in company 1, the
 * leads the Executive's and the General Manager's spoken requests name, each name its project's
 * own and unlike any other journey's, and the person the work is for. The seed files each request
 * through `voice.command.propose` as the person's Command session, on a fixed day far ahead.
 */
export const VOICE_COMMAND_JOURNEY = {
  company: { entityId: 1, name: 'Shakti Supreme' },
  /** The person the callback and the assignment are for (the tele-caller of company 1). */
  person: 'Neha Saini',
  date: '2099-06-01',
  time: '10:00',
  /** How the card says the day and time: Monday 1 June 2099 at 10:00 in India. */
  when: 'Monday 1 June at 10:00',
  leads: {
    'desktop-light': {
      callback: { name: 'Lichhmanram Kalwania', village: 'Ringas' },
      twins: { name: 'Ummed Jhajharia', villages: ['Chomu', 'Kalwar'] },
      discard: { name: 'Tejpal Dotasra', village: 'Shrimadhopur' },
      expired: { name: 'Gopiram Bijarnia', village: 'Danta' },
      assignment: { name: 'Pemaram Burdak', village: 'Bagru' },
    },
    'desktop-dark': {
      callback: { name: 'Kishanaram Ranwa', village: 'Fatehpur' },
      twins: { name: 'Bhawani Mahala', villages: ['Phagi', 'Dudu'] },
      discard: { name: 'Ladhuram Bhaskar', village: 'Kotputli' },
      expired: { name: 'Sanwarmal Kulhari', village: 'Losal' },
      assignment: { name: 'Dulichand Saharan', village: 'Sambhar' },
    },
    phone: {
      callback: { name: 'Rewantram Sihag', village: 'Khandela' },
      twins: { name: 'Harphool Beniwal', villages: ['Renwal', 'Mundru'] },
      discard: { name: 'Jethmal Punia', village: 'Ajitgarh' },
      expired: { name: 'Chunnilal Thalod', village: 'Achrol' },
      assignment: { name: 'Tejaram Khichar', village: 'Govindgarh' },
    },
  },
} as const;

/** What the seed filed for the Command journeys: per project, each request's group. */
export interface VoiceCommandJourneySeed {
  groups: Record<
    ProjectName,
    { callback: string; twins: string; discard: string; expired: string; assignment: string }
  >;
  /** The customer of each project's callback lead, whose page lists the task once confirmed. */
  callbackAccounts: Record<ProjectName, string>;
}

/**
 * R2's returns and leftover stock journeys (returns.spec.ts), written by the seed
 * (`e2e/setup/returns.ts`) per journey project in company 1, in the stock journeys' godown: a
 * delivered dispatch of two pumps by serial and three panels (its order wholly dispatched), a
 * confirmed order of two panels held in the godown (its dispatch takes leftover stock), a delivered
 * dispatch of one panel whose order is wholly returned and cancelled, and a posted receipt of five
 * cables against a received purchase order. Every name and number is a test value for these
 * journeys alone.
 */
export const RETURNS_JOURNEY = {
  entityId: 1,
  customer: 'Journey returns farm',
  /** Cancelled returns long past, more than one page of the Returns list. */
  historyReturns: 51,
  quarantineBin: 'JQ-01',
  surplusBin: 'JS-01',
  pump: {
    'desktop-light': { sku: 'JRN-RTN-PMP-L', name: 'Journey return pump, light' },
    'desktop-dark': { sku: 'JRN-RTN-PMP-D', name: 'Journey return pump, dark' },
    phone: { sku: 'JRN-RTN-PMP-P', name: 'Journey return pump, phone' },
  },
  panel: {
    'desktop-light': { sku: 'JRN-RTN-PNL-L', name: 'Journey return panel, light' },
    'desktop-dark': { sku: 'JRN-RTN-PNL-D', name: 'Journey return panel, dark' },
    phone: { sku: 'JRN-RTN-PNL-P', name: 'Journey return panel, phone' },
  },
  cable: {
    'desktop-light': { sku: 'JRN-RTN-CBL-L', name: 'Journey return cable, light' },
    'desktop-dark': { sku: 'JRN-RTN-CBL-D', name: 'Journey return cable, dark' },
    phone: { sku: 'JRN-RTN-CBL-P', name: 'Journey return cable, phone' },
  },
  /** The second item with a serial number of the same delivery, for a return of two items. */
  starter: {
    'desktop-light': { sku: 'JRN-RTN-STR-L', name: 'Journey return starter, light' },
    'desktop-dark': { sku: 'JRN-RTN-STR-D', name: 'Journey return starter, dark' },
    phone: { sku: 'JRN-RTN-STR-P', name: 'Journey return starter, phone' },
  },
  starterSerial: {
    'desktop-light': 'JRT-0111',
    'desktop-dark': 'JRT-0211',
    phone: 'JRT-0311',
  },
  /** The two serials the customer sends back, by project. */
  serials: {
    'desktop-light': ['JRT-0101', 'JRT-0102'],
    'desktop-dark': ['JRT-0201', 'JRT-0202'],
    phone: ['JRT-0301', 'JRT-0302'],
  },
  /** The delivered dispatches' numbers: the first order's, and the wholly returned order's. */
  dispatchNo: { 'desktop-light': 98101, 'desktop-dark': 98201, phone: 98301 },
  returnedDispatchNo: { 'desktop-light': 98102, 'desktop-dark': 98202, phone: 98302 },
  orderNo: {
    'desktop-light': 'JRN/SO/2098-99/R001',
    'desktop-dark': 'JRN/SO/2098-99/R002',
    phone: 'JRN/SO/2098-99/R003',
  },
  reuseNo: {
    'desktop-light': 'JRN/SO/2098-99/R011',
    'desktop-dark': 'JRN/SO/2098-99/R012',
    phone: 'JRN/SO/2098-99/R013',
  },
  returnedNo: {
    'desktop-light': 'JRN/SO/2098-99/R021',
    'desktop-dark': 'JRN/SO/2098-99/R022',
    phone: 'JRN/SO/2098-99/R023',
  },
  poNo: {
    'desktop-light': 'JRN/PO/2098-99/R031',
    'desktop-dark': 'JRN/PO/2098-99/R032',
    phone: 'JRN/PO/2098-99/R033',
  },
  grnNo: {
    'desktop-light': 'JRN/GRN/2098-99/R041',
    'desktop-dark': 'JRN/GRN/2098-99/R042',
    phone: 'JRN/GRN/2098-99/R043',
  },
} as const;

const returnsId = (n: number) =>
  `0199e2e0-0000-7000-8000-0000000a2${n.toString(16).padStart(3, '0')}`;

/** The fixed ids of R2's journey fixtures; each project's from its own block of 0x40. */
export const RETURNS_IDS = {
  account: returnsId(0x001),
  link: returnsId(0x002),
  site: returnsId(0x003),
  project: (project: ProjectName, n: number): string =>
    returnsId(0x040 * (PROJECTS.indexOf(project) + 1) + n),
  /** A cancelled transfer and its cancelled returns, more than one page of the list. */
  history: returnsId(0x200),
  historyReturn: (n: number): string => returnsId(0x201 + n),
} as const;

/**
 * H4's Inventory home journeys (inventory-home.spec.ts), written by the seed
 * (`e2e/setup/inventory-home.ts`): per project a godown of company 1 with two storage bins and a
 * quarantine bin, a cable with 25 metres in the first bin, 5 in the second and 3 in quarantine,
 * below its reorder level of 100, a pump with one serial in the second bin, and a live count of the
 * first bin, put back to that state every run. Every quantity is a test value for these journeys
 * alone.
 */
export const INVENTORY_HOME_JOURNEY = {
  entityId: 1,
  bins: { counted: 'IH-01', open: 'IH-02', quarantine: 'IH-Q1' },
  cableQty: { counted: 25, open: 5, quarantine: 3 },
  reorderLevel: 100,
  projects: {
    'desktop-light': {
      hub: { code: 'JIH-DL', name: 'Home store, light' },
      cable: { sku: 'JIH-CBL-DL', name: 'Home cable, light' },
      pump: { sku: 'JIH-PMP-DL', name: 'Home pump, light' },
      serial: 'JIHDL-KSB-D7Q4',
    },
    'desktop-dark': {
      hub: { code: 'JIH-DD', name: 'Home store, dark' },
      cable: { sku: 'JIH-CBL-DD', name: 'Home cable, dark' },
      pump: { sku: 'JIH-PMP-DD', name: 'Home pump, dark' },
      serial: 'JIHDD-KSB-K7Q4',
    },
    phone: {
      hub: { code: 'JIH-PH', name: 'Home store, phone' },
      cable: { sku: 'JIH-CBL-PH', name: 'Home cable, phone' },
      pump: { sku: 'JIH-PMP-PH', name: 'Home pump, phone' },
      serial: 'JIHPH-KSB-P7Q4',
    },
  },
} as const;

/**
 * F5's journey (`e2e/field-notices.spec.ts`), seeded by `e2e/setup/field-notices.ts`: per journey
 * project, in company 1, a project the Field Engineer is on, with a visit proposed for them on the
 * journey's own day from 09:00 to 10:00 IST, which the Project Manager confirms.
 */
export const FIELD_NOTICES_JOURNEY = {
  entityId: 1,
  customer: 'Gopal Ram Saran',
  village: 'Chomu',
  // 0201 to 0203: J11's handover journeys hold 0171 to 0173.
  projectNo: {
    'desktop-light': 'JRN/PRJ/2098-99/0201',
    'desktop-dark': 'JRN/PRJ/2098-99/0202',
    phone: 'JRN/PRJ/2098-99/0203',
  },
  /** The project's id, for the notice's link. */
  projectId: {
    'desktop-light': '01990000-0000-7000-8000-0000e2f80201',
    'desktop-dark': '01990000-0000-7000-8000-0000e2f80211',
    phone: '01990000-0000-7000-8000-0000e2f80221',
  },
  /** The journey's day in IST, `YYYY-MM-DD`. */
  day: {
    'desktop-light': '2098-08-04',
    'desktop-dark': '2098-08-05',
    phone: '2098-08-06',
  },
} as const;

/**
 * J11's handover journeys (project-handover.spec.ts), written by the seed
 * (`e2e/setup/project-handover.ts`) afresh each run, in company 1: per journey project, a standard
 * project of a customer of its own with every step done, whose order delivered two of the dispatch
 * journeys' pumps, which the Project Manager completes; and a PM Surya Ghar project handed over
 * five years ago whose maintenance contract is due, which the General Manager renews. Three more
 * PM Surya Ghar projects are only ever shown: one whose contract has ended, one waiting for its net
 * meter's approval with a delivered panel whose item records no warranty months, and one waiting
 * for the subsidy. Every name and number here is a test value for these journeys alone.
 */
export const HANDOVER_JOURNEY = {
  entityId: 1,
  // 0191 to 0193: F3's field job journeys hold 0161 to 0163. 0221 and 0222: the dispatch gate
  // journeys hold 0181 to 0183.
  completed: {
    'desktop-light': 'JRN/PRJ/2098-99/0191',
    'desktop-dark': 'JRN/PRJ/2098-99/0192',
    phone: 'JRN/PRJ/2098-99/0193',
  },
  completedIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2eb0100',
    'desktop-dark': '01990000-0000-7000-8000-0000e2eb0101',
    phone: '01990000-0000-7000-8000-0000e2eb0102',
  },
  /** The two pumps' serials of each completed project: the tag, then 1 and 2. */
  serialPrefix: {
    'desktop-light': 'JHS-DL-',
    'desktop-dark': 'JHS-DD-',
    phone: 'JHS-PH-',
  },
  due: {
    'desktop-light': 'JRN/PRJ/2098-99/0171',
    'desktop-dark': 'JRN/PRJ/2098-99/0172',
    phone: 'JRN/PRJ/2098-99/0173',
  },
  ended: 'JRN/PRJ/2098-99/0180',
  customer: 'Journey handover customer',
  rooftop: {
    'desktop-light': 'Journey rooftop, light',
    'desktop-dark': 'Journey rooftop, dark',
    phone: 'Journey rooftop, phone',
  },
  endedCustomer: 'Journey rooftop, ended',
  /** At the net meter's approval, sent by the Project Manager: only ever shown. */
  netMeter: 'JRN/PRJ/2098-99/0221',
  netMeterId: '01990000-0000-7000-8000-0000e2eb0130',
  /** Past the net meter's approval, waiting for the subsidy: only ever shown. */
  creditWaits: 'JRN/PRJ/2098-99/0222',
  creditWaitsId: '01990000-0000-7000-8000-0000e2eb0131',
  village: 'Journey village',
} as const;

/**
 * Visits to a PM Surya Ghar project (project-visits.spec.ts, setup/project-visits.ts): per project,
 * in company 1, a PM Surya Ghar project at its survey with no visit (it waits in the queue), and a
 * crew of one person of its own, so a visit booked for this minute clashes with nobody else's; and
 * a standard project of the same customer, who has no WhatsApp chat, with the crew's visit to it
 * confirmed for 10:00 to 11:00 IST on a day of its own. Every name here is a test value for these
 * journeys alone.
 */
export const PROJECT_VISIT_JOURNEY = {
  entityId: 1,
  projectNo: {
    'desktop-light': 'JRN/PRJ/2098-99/0211',
    'desktop-dark': 'JRN/PRJ/2098-99/0212',
    phone: 'JRN/PRJ/2098-99/0213',
  },
  projectIds: {
    'desktop-light': '01990000-0000-7000-8000-0000e2a20100',
    'desktop-dark': '01990000-0000-7000-8000-0000e2a20101',
    phone: '01990000-0000-7000-8000-0000e2a20102',
  },
  crews: {
    'desktop-light': 'Journey rooftop crew one',
    'desktop-dark': 'Journey rooftop crew two',
    phone: 'Journey rooftop crew three',
  },
  /** Who each crew is made of, as `emailFor` names them. */
  crewLeads: {
    'desktop-light': 'rooftopCrewOne',
    'desktop-dark': 'rooftopCrewTwo',
    phone: 'rooftopCrewThree',
  },
  /** The day of the visit booked while the question to cancel is open. */
  againDay: { 'desktop-light': '11-08-2098', 'desktop-dark': '12-08-2098', phone: '13-08-2098' },
  /** The project whose confirmed visit is cancelled on the board, its customer not told. */
  noChat: {
    projectNo: {
      'desktop-light': 'JRN/PRJ/2098-99/0231',
      'desktop-dark': 'JRN/PRJ/2098-99/0232',
      phone: 'JRN/PRJ/2098-99/0233',
    },
    projectIds: {
      'desktop-light': '01990000-0000-7000-8000-0000e2a20110',
      'desktop-dark': '01990000-0000-7000-8000-0000e2a20111',
      phone: '01990000-0000-7000-8000-0000e2a20112',
    },
    day: { 'desktop-light': '2098-08-21', 'desktop-dark': '2098-08-22', phone: '2098-08-23' },
  },
  customer: 'Journey rooftop visit customer',
  village: 'Journey rooftop visit village',
} as const;

/**
 * Home (home.spec.ts): one working day of a company, written by the seed (`e2e/setup/home.ts`) for
 * the people of SIGNED_IN_ROLES whose keys begin with `home`, and two callers of their team who do
 * not sign in. The narrative stands for what the Chief of Staff wrote that morning.
 */
export const HOME_JOURNEY = {
  entityId: 4,
  company: 'RCREF',
  team: 'Home journey team',
  quietTeam: 'Home journey quiet team',
  people: {
    lead: 'Vijay Tanwar',
    caller: 'Meera Sharma',
    converter: 'Kiran Joshi',
    second: 'Rohit Yadav',
    third: 'Priya Nair',
  },
  briefing:
    'One dealer order is held for credit and two leads came in without an owner. The cable for two orders is late.',
} as const;

/**
 * The homes of the work (`e2e/home-work.spec.ts`), seeded by `e2e/setup/home-work.ts` into the day
 * and the company of `HOME_JOURNEY`: the records the specs look for by name.
 */
export const HOME_WORK_JOURNEY = {
  vendor: 'Rajdhani Fittings',
  store: {
    late: 'Vimla Kanwar',
    next: 'Gopal Lal Bairwa',
    quote: 'Rameshwar Saini',
    collects: 'Dinesh Pareek',
  },
  stores: { oldest: 'Balveer Traders' },
  projects: {
    engineers: { second: 'Mukesh Bairwa', third: 'Vikram Solanki' },
    clash: 'Bhagwan Das',
    tomorrow: 'Mangi Lal',
    noVisit: 'Sharda Kumari',
    subsidy: 'Om Prakash Verma',
  },
  engineer: { name: 'Suresh Gurjar', job: 'Hanuman Prasad' },
  /** The dealer over the limit, and of the day itself whoever has owed longest. */
  accounts: { dealer: 'Kothari Pumps', oldest: 'Jain Agencies' },
  hr: { asks: 'Aman Rathi', alsoAsks: 'Farzana Khan', notIn: 'Vikram Solanki' },
} as const;
