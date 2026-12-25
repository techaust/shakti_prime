import { SetIngestSourceInput, type IngestSourceDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  fieldMapOf,
  mapIsComplete,
  mapRows,
  sourceChanges,
  sourceDraft,
  sourceInput,
  sourceState,
} from './lead-sources';

const ID = '01990000-0000-7000-8000-00000000e301';
const LINE = '01990000-0000-7000-8000-00000000e302';
const source: IngestSourceDto = {
  id: ID,
  entityId: 4,
  provider: 'meta_leadgen',
  externalId: '1234567890',
  name: 'Pump form',
  pipelineId: LINE,
  fieldMap: { full_name: 'fullName', phone_number: 'phone', old_question: 'village' },
  consent: null,
  pageTokenSet: true,
  lastQuestions: [
    { key: 'full_name', label: 'Your name' },
    { key: 'phone_number', label: 'Your phone' },
    { key: 'depth', label: 'How deep?' },
  ],
  lastLeadAt: null,
  archivedAt: null,
};
const site = { ...source, provider: 'website' as const, pageTokenSet: false };
const key = (sourceId: string | null, revokedAt: string | null = null) => ({ sourceId, revokedAt });

describe('how a source stands', () => {
  it('is not finished until its questions name the person and its Page is connected', () => {
    expect(sourceState(source, [])).toBe('connected');
    expect(sourceState({ ...source, fieldMap: { phone_number: 'phone' } }, [])).toBe('unmatched');
    expect(sourceState({ ...source, pageTokenSet: false }, [])).toBe('pageMissing');
  });
  it('needs a key of its own that is on when it is a website', () => {
    expect(sourceState(site, [])).toBe('keyOff');
    expect(sourceState(site, [key(ID, '2026-12-01T00:00:00.000Z')])).toBe('keyOff');
    expect(sourceState(site, [key(LINE)])).toBe('keyOff');
    expect(sourceState(site, [key(ID)])).toBe('connected');
    expect(sourceState(site, [key(null)])).toBe('keyOff');
    // It sends fixed details, so nothing it has unmatched keeps an enquiry aside.
    expect(sourceState({ ...site, fieldMap: {} }, [key(ID)])).toBe('connected');
  });
});

describe('the questions of a form', () => {
  it('are those of its newest lead, then any the map names besides', () => {
    expect(mapRows(source).map((r) => [r.key, r.target])).toEqual([
      ['full_name', 'fullName'],
      ['phone_number', 'phone'],
      ['depth', ''],
      ['old_question', 'village'],
    ]);
    expect(fieldMapOf(mapRows(source))).toEqual(source.fieldMap);
    expect(mapIsComplete(source.fieldMap)).toBe(true);
  });
  it('hold the one that asks for consent, which no map names, so the form shows it as chosen', () => {
    const consent = {
      questionKey: 'agree',
      textVersion: '2026-12',
      channels: ['call' as const],
      purpose: 'service' as const,
    };
    const rows = mapRows({ ...source, consent });
    expect(rows.at(-1)).toEqual({ key: 'agree', label: null, target: '' });
    expect(fieldMapOf(rows)).toEqual(source.fieldMap);
    expect(mapRows({ ...source, consent: { ...consent, questionKey: 'depth' } })).toHaveLength(4);
  });
});

describe('a source changed as a whole', () => {
  const opened = sourceDraft(source, LINE);
  it('counts each box, each question matched anew and the ways consent covers', () => {
    expect(sourceChanges(opened, opened)).toBe(0);
    expect(sourceChanges(opened, { ...opened, name: 'Pumps', pageToken: 'x' })).toBe(2);
    const rows = [...opened.rows, { key: 'agree', label: null, target: '' as const }];
    expect(sourceChanges(opened, { ...opened, rows })).toBe(1);
    expect(sourceChanges(opened, { ...opened, channels: ['sms', 'call'] })).toBe(1);
  });
  it('is sent as the contract takes it, a Page key only when one was typed', () => {
    const input = sourceInput(4, source, opened);
    expect(input).not.toHaveProperty('pageToken');
    expect(SetIngestSourceInput.safeParse(input).success).toBe(true);
    const withConsent = sourceInput(4, undefined, {
      ...sourceDraft(undefined, LINE),
      externalId: '42',
      name: 'New form',
      consentKey: 'agree',
      textVersion: '2026-12',
      pageToken: 'a page key',
    });
    expect(withConsent).toMatchObject({
      consent: { questionKey: 'agree', channels: ['call'], purpose: 'service' },
      pageToken: 'a page key',
    });
    expect(withConsent).not.toHaveProperty('sourceId');
  });
});
