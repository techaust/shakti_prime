// Settings › Lead sources and the qualification card (docs/03-roadmap-appendix/phase2.md §6.2):
// pure functions, so the screens and their tests share them. Browser code: types only from the
// contracts, values from `contract-values`.

import type {
  ConsentChannel,
  ConsentPurpose,
  IngestFieldTarget,
  IngestKeyDto,
  IngestSourceDto,
  IngestSourceProvider,
  LeadQualificationDto,
  LeadQualificationFact,
} from '@shakti/contracts';
import { INGEST_FIELD_TARGETS, LEAD_QUALIFICATION_FACTS } from './contract-values';
import { measurement } from './sizing';

/** The facts that are numbers, and of those the ones kept whole. */
export const NUMBER_FACTS = LEAD_QUALIFICATION_FACTS.filter((fact) => fact !== 'discomConsumerNo');
export const WHOLE_FACTS: ReadonlySet<LeadQualificationFact> = new Set([
  'pumpDepthFt',
  'monthlyBillRupees',
  'roofAreaSqFt',
]);

/** A fact typed as a number, a bill with the rupee's sign or without; else undefined. */
export function factNumber(fact: LeadQualificationFact, typed: string): number | undefined {
  const plain = typed.trim();
  const n = measurement(fact === 'monthlyBillRupees' ? plain.replace(/^₹/, '') : plain);
  return n !== undefined && WHOLE_FACTS.has(fact) && !Number.isInteger(n) ? undefined : n;
}

/**
 * The card's save: only the facts the form changed, a cleared box as `null`, a number as a number.
 * A box that does not read as a number is sent as typed, so the command's check names it.
 */
export function qualificationInput(
  current: LeadQualificationDto,
  read: (name: string) => string,
): {
  entityId: number;
  opportunityId: string;
  facts: Partial<Record<LeadQualificationFact, number | string | null>>;
} {
  const facts: Partial<Record<LeadQualificationFact, number | string | null>> = {};
  for (const fact of LEAD_QUALIFICATION_FACTS) {
    const typed = read(fact).trim();
    const before = current[fact];
    if (typed === '') {
      if (before !== null) facts[fact] = null;
      continue;
    }
    if (fact === 'discomConsumerNo') {
      if (typed !== before) facts[fact] = typed;
      continue;
    }
    const value = factNumber(fact, typed) ?? typed;
    if (value !== before) facts[fact] = value;
  }
  return { entityId: current.entityId, opportunityId: current.opportunityId, facts };
}

/** One row of the field map editor: a question of the form and what it fills, if anything. */
export interface MapRow {
  key: string;
  label: string | null;
  target: IngestFieldTarget | '';
}

/**
 * The editor's rows: every question the form asked in its newest lead (the preview), then any
 * question the map names that the newest lead did not carry, in the map's order, and the one that
 * asks for consent, which fills nothing in and so stands on no map.
 */
export function mapRows(source: IngestSourceDto | undefined): MapRow[] {
  if (source === undefined) return [];
  const rows: MapRow[] = source.lastQuestions.map((q) => ({
    key: q.key,
    label: q.label,
    target: source.fieldMap[q.key] ?? '',
  }));
  const seen = new Set(rows.map((r) => r.key));
  for (const [key, target] of Object.entries(source.fieldMap)) {
    if (!seen.has(key)) rows.push({ key, label: null, target });
  }
  const asks = source.consent?.questionKey;
  if (asks !== undefined && !rows.some((r) => r.key === asks)) {
    rows.push({ key: asks, label: null, target: '' });
  }
  return rows;
}

/** The map the editor's rows make: only the rows that fill something, each question once. */
export function fieldMapOf(rows: readonly MapRow[]): Record<string, IngestFieldTarget> {
  const map: Record<string, IngestFieldTarget> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key === '' || row.target === '' || key in map) continue;
    if ((INGEST_FIELD_TARGETS as readonly string[]).includes(row.target)) map[key] = row.target;
  }
  return map;
}

/** Whether the map names the person: a phone, and a full name or a first name. */
export function mapIsComplete(map: Readonly<Record<string, IngestFieldTarget>>): boolean {
  const targets = new Set(Object.values(map));
  return targets.has('phone') && (targets.has('fullName') || targets.has('firstName'));
}

/** How a source stands, in the order a person mends it. */
export type SourceState = 'unmatched' | 'pageMissing' | 'keyOff' | 'connected';

/**
 * Whether a source's leads really arrive: a form's questions name the person, and a Facebook form's
 * Page is connected. A website sends fixed details, so it has nothing to match; it needs a key of
 * its own that is on. An enquiry with a key for no website names its business line itself and
 * follows nothing that is set for the website.
 */
export function sourceState(
  source: Pick<IngestSourceDto, 'id' | 'provider' | 'fieldMap' | 'pageTokenSet'>,
  keys: readonly Pick<IngestKeyDto, 'sourceId' | 'revokedAt'>[],
): SourceState {
  if (source.provider === 'website') {
    const on = keys.some((k) => k.revokedAt === null && k.sourceId === source.id);
    return on ? 'connected' : 'keyOff';
  }
  if (!mapIsComplete(source.fieldMap)) return 'unmatched';
  if (source.provider === 'meta_leadgen' && !source.pageTokenSet) return 'pageMissing';
  return 'connected';
}

/** A source as its form holds it, saved whole (`crm.source.set`). */
export interface SourceDraft {
  provider: IngestSourceProvider;
  externalId: string;
  name: string;
  pipelineId: string;
  rows: MapRow[];
  /** The question that asks for consent; empty when the form asks for none. */
  consentKey: string;
  textVersion: string;
  channels: ConsentChannel[];
  purpose: ConsentPurpose;
  /** A new Page access key, never one that is saved. */
  pageToken: string;
}

/** The form of a source as it was read, or of a new one. */
export function sourceDraft(source: IngestSourceDto | undefined, firstLine: string): SourceDraft {
  return {
    provider: source?.provider ?? 'meta_leadgen',
    externalId: source?.externalId ?? '',
    name: source?.name ?? '',
    pipelineId: source?.pipelineId ?? firstLine,
    rows: mapRows(source),
    consentKey: source?.consent?.questionKey ?? '',
    textVersion: source?.consent?.textVersion ?? '',
    channels: source?.consent?.channels ?? ['call'],
    purpose: source?.consent?.purpose ?? 'service',
    pageToken: '',
  };
}

/** How many things of a source differ: each box, and each question that is new or matched anew. */
export function sourceChanges(saved: SourceDraft, now: SourceDraft): number {
  const boxes = [
    'provider',
    'externalId',
    'name',
    'pipelineId',
    'consentKey',
    'textVersion',
    'purpose',
    'pageToken',
  ] as const;
  const targets = new Map(saved.rows.map((r) => [r.key, r.target]));
  return (
    boxes.filter((box) => saved[box] !== now[box]).length +
    now.rows.filter((r) => targets.get(r.key) !== r.target).length +
    ([...saved.channels].sort().join() === [...now.channels].sort().join() ? 0 : 1)
  );
}

/** What a source's form was opened on, or last saved as. */
export const openedSource = ({
  name,
  pipelineId,
  fieldMap,
  consent,
  pageTokenSet,
}: IngestSourceDto) => ({ name, pipelineId, fieldMap, consent, pageTokenSet });

/** The `crm.source.set` input a form makes: a new source, or a change of the one it was read as. */
export function sourceInput(entityId: number, source: IngestSourceDto | undefined, d: SourceDraft) {
  return {
    entityId,
    ...(source === undefined ? {} : { sourceId: source.id, opened: openedSource(source) }),
    provider: d.provider,
    externalId: d.externalId,
    name: d.name,
    pipelineId: d.pipelineId,
    fieldMap: fieldMapOf(d.rows),
    consent:
      d.consentKey === ''
        ? null
        : {
            questionKey: d.consentKey,
            textVersion: d.textVersion,
            channels: d.channels,
            purpose: d.purpose,
          },
    ...(d.provider === 'meta_leadgen' && d.pageToken !== '' ? { pageToken: d.pageToken } : {}),
  };
}

/** What a form's external id is called on screen, by its kind of source. */
export function externalIdLabel(provider: IngestSourceProvider): 'formId' | 'siteHost' {
  return provider === 'website' ? 'siteHost' : 'formId';
}
