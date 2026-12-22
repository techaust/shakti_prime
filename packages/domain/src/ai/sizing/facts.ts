import type {
  AvailabilityStatus,
  ItemCategory,
  ItemUnit,
  PumpDrive,
  PumpType,
  RooftopBound,
  Segment,
  SizingDto,
} from '@shakti/contracts';

// What the Sizing & Quote agent knows of one sized lead (AG1, docs/03-roadmap-appendix/phase6.md
// §5, BLUEPRINT §9.3 agent 4). Read as the agent itself, under its own policies: the lead's segment
// and owner, the newest sizing a person recorded on it (ADR 0021), and the items and kits priced on
// the live list of the customer's tier, as the quote builder lists them. It carries no price, cost,
// rate or stock count, and no customer name, phone number, address or note: the prompt is built
// from these facts alone, and every item and kit reaches the model only as a label (C1, C2, …),
// which the filter maps back to its id.

/** A pump sizing in figures, as the calculators recorded it. */
export interface PumpSizingFacts {
  kind: 'pump';
  drive: PumpDrive;
  pumpType: PumpType;
  /** Total dynamic head, in metres. */
  headM: number;
  /** The flow the site needs, in litres per hour. */
  flowLph: number;
  /** The power the rating must cover, and the standard rating that covers it, in HP. */
  requiredHp: number;
  standardHp: number | null;
  /** The pipe the sizing was worked out over, in metres: the most pipe a quote carries. */
  pipeLengthM: number;
  /** The chosen catalogue pump, whose duty point is in bounds. */
  pumpItemId: string;
  /** A solar drive's array: the module count and size the sizing worked out, and the module's Wp. */
  solar: { moduleCount: number; arrayKwp: number; moduleWp: number } | null;
}

/** A rooftop sizing in figures. */
export interface RooftopSizingFacts {
  kind: 'rooftop';
  recommendedKwp: number;
  moduleCount: number;
  moduleWp: number;
  /** The limit that set the size: the need, the roof or the sanctioned load. */
  boundBy: RooftopBound;
}

export type SizedFacts = PumpSizingFacts | RooftopSizingFacts;

/**
 * The part of the sizing a candidate fills, whose count is the code's: the pump (the sizing's pump,
 * or a kit that holds exactly it once) or the modules (a module of the sizing's Wp, or a kit of
 * exactly the sized modules). A kit that holds the pump and the sized modules fills both.
 */
export type SizedPart = 'pump' | 'modules';

/** One item or kit of a catalogue kit, as the sizing's checks read it. */
export interface CandidateComponent {
  itemId: string;
  category: ItemCategory;
  isDcr: boolean;
  /** The item's specifications, numbers and words only. */
  specs: Readonly<Record<string, number | string>>;
  unit: ItemUnit;
  /** How many one kit holds. */
  qty: number;
}

/** One item or kit priced on the tier's live list, as the model is offered it. */
export interface SizingCandidate {
  /** `C1`, `C2`, … in the order shown. */
  label: string;
  kind: 'item' | 'kit';
  id: string;
  /** The catalogue name: written by people, so it goes in the untrusted part of the prompt. */
  name: string;
  /** The item's category; a kit's is `kit`. */
  category: ItemCategory | 'kit';
  unit: ItemUnit;
  isDcr: boolean;
  specs: Readonly<Record<string, number | string>>;
  /** A kit's items; an item's is itself alone. */
  components: readonly CandidateComponent[];
  /** The sized parts it fills; empty for a line the model chooses freely. */
  fills: readonly SizedPart[];
  /** The quantity a sized candidate's line must carry: the code's count; null for the others. */
  sizedQty: number | null;
  /** Its availability at the quantity it would be quoted (H2): status and date, never a count. */
  availability: { status: AvailabilityStatus; expectedOn: string | null } | null;
}

export interface SizingFacts {
  entityId: number;
  opportunityId: string;
  segment: Segment;
  /** The lead's owner, whose inbox the suggestion goes to; null for the company's inbox. */
  ownerId: string | null;
  /** The newest sizing a person recorded, as `latestSizing` answers it, for the quote's checks. */
  sizing: SizingDto;
  sized: SizedFacts;
  /** The chosen pump's name and specifications (a pump sizing); its name is untrusted. */
  pump: { name: string; specs: Readonly<Record<string, number | string>> } | null;
  candidates: readonly SizingCandidate[];
}
