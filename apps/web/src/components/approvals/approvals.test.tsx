import type { ApprovalsRowDto, PaperToCheckDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ApprovalsList } from './approvals-list';
import { PaperForm } from './paper-form';
import { SideTabs } from './side-tabs';

vi.mock('../../actions/approvals', () => ({ loadApprovalsQueue: vi.fn() }));
vi.mock('../../actions/document-collection', () => ({
  askForDocuments: vi.fn(),
  fileWaitingDocument: vi.fn(),
  openWaitingDocument: vi.fn(),
  rejectWaitingDocument: vi.fn(),
}));
vi.mock('../../actions/files', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects/approvals',
}));

// Papers and approvals, drawn with the catalogue (docs/runs/phase7/vs-visits.md, points 11 to 13).
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}
const read = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

const PROJECT = '01990000-0000-7000-8000-00000000d201';
const INTAKE = '01990000-0000-7000-8000-00000000d202';
const base = {
  id: INTAKE,
  entityId: 1,
  projectId: PROJECT,
  projectNo: 'PRJ/0007',
  customerName: 'Kamla Devi',
  village: 'Sikar',
  since: '2026-12-21T05:00:00.000Z',
};
const list = (row: ApprovalsRowDto, companies?: Record<number, string>) =>
  render(
    <ApprovalsList
      side={row.action === null || row.kind === 'with_authority' ? 'waiting' : 'todo'}
      first={[row]}
      cursor={null}
      read={{}}
      filters={{ q: 'kamla' }}
      today="2026-12-23"
      companies={companies}
    />,
  );

describe('a row of the queue', () => {
  const gate = 'feasibility' as const;
  const step = { stepKey: 'install', stepTitle: null };
  const paper = {
    kind: 'paper_to_check',
    action: 'file_papers',
    suggestedKind: 'electricity_bill',
    reviewReason: 'trial',
    senderIsCustomer: true,
    sensitive: false,
  } as const;
  it.each<[string, ApprovalsRowDto, string, string | undefined]>([
    [
      'papers sent back',
      {
        ...base,
        kind: 'approval_returned',
        action: 'put_right',
        gate,
        reason: 'The bill is not clear',
      },
      'Feasibility Sent back The bill is not clear',
      `/projects/1/${PROJECT}/send`,
    ],
    [
      'an approval to send',
      { ...base, kind: 'approval_to_send', action: 'send', gate },
      'Feasibility Ready to send All papers are here',
      `/projects/1/${PROJECT}/send`,
    ],
    [
      'an answer to record',
      {
        ...base,
        kind: 'with_authority',
        action: 'record_answer',
        gate,
        own: false,
        by: 'Asha',
        handedInOn: '2026-12-20',
      },
      'Feasibility Electricity company Handed in on 20-12-2026',
      `/projects/1/${PROJECT}/answer`,
    ],
    [
      'one the reader sent, which another answers',
      {
        ...base,
        kind: 'with_authority',
        action: null,
        gate: 'portal_registration',
        own: true,
        by: 'Asha',
        handedInOn: null,
      },
      'Portal registration Subsidy portal You sent it, so someone else records the answer',
      undefined,
    ],
    [
      'a paper to check',
      { ...base, ...paper },
      'Electricity bill Paper Sent on WhatsApp',
      `/projects/approvals/1/${INTAKE}?q=kamla`,
    ],
    [
      'a paper from another number that we could not name',
      { ...base, ...paper, suggestedKind: null, senderIsCustomer: false },
      'A paper Paper Sent on WhatsApp from another number',
      `/projects/approvals/1/${INTAKE}?q=kamla`,
    ],
    [
      'a paper of a customer who is not theirs',
      { ...base, ...paper, action: null },
      'Electricity bill Paper Someone who looks after this customer checks it',
      undefined,
    ],
    [
      'an identity paper the reader may not open',
      { ...base, ...paper, action: null, suggestedKind: 'identity_proof', sensitive: true },
      'Identity proof Paper Someone who may see identity and bank papers checks it',
      undefined,
    ],
    [
      'a check to sign off',
      { ...base, ...step, kind: 'check_to_sign', action: 'sign_off', own: false, by: 'Ravi' },
      'Installation, check Sign-off Filled in by Ravi',
      `/projects/1/${PROJECT}?tab=checks`,
    ],
    [
      'the reader’s own check, which another signs off',
      { ...base, ...step, kind: 'check_to_sign', action: null, own: true, by: 'Ravi' },
      'Installation, check Sign-off You filled it in, so someone else signs it off',
      undefined,
    ],
  ])('%s', (_name, row, words, href) => {
    const html = list(row);
    expect(read(html)).toContain(words);
    expect(read(html)).toContain('2 days');
    if (href === undefined) expect(html).not.toMatch(/<a [^>]*aria-label/);
    else expect(html).toMatch(new RegExp(`<a [^>]*href="${href.replace('?', '\\?')}"`));
  });

  it('asks a customer again from the row, and only once a day has passed', () => {
    const asked = {
      ...base,
      kind: 'customer_asked',
      action: 'ask',
      stepKey: 'survey',
      stepTitle: null,
      papers: ['property_papers', 'electricity_bill'],
      leftOut: ['site_photos'],
    } as const satisfies ApprovalsRowDto;
    const html = list(asked);
    expect(read(html)).toContain(
      'Property papers, Electricity bill Customer Asked on WhatsApp on 21-12-2026',
    );
    // The date never breaks at its hyphens in a phone's narrow column.
    expect(html).toContain('<span class="whitespace-nowrap">21-12-2026</span>');
    expect(html).toContain('aria-label="Ask on WhatsApp: Kamla Devi, Sikar"');
    expect(list({ ...asked, action: null })).not.toContain('Ask on WhatsApp:');
  });

  it('names its button for whose and which it is, and the company when several are chosen', () => {
    const html = list({ ...base, ...paper }, { 1: 'Shakti Supreme' });
    expect(html).toContain('aria-label="Check: Kamla Devi, Sikar, Electricity bill"');
    expect(html).toContain('PRJ/0007, Shakti Supreme');
    expect(list({ ...base, ...paper })).not.toContain('Shakti Supreme');
  });

  it('says the time of what came today', () => {
    expect(read(list({ ...base, ...paper, since: '2026-12-23T04:42:00.000Z' }))).toContain(
      'Today, 10:12',
    );
  });
});

describe('the two sides', () => {
  it('has the count of both, once they are read, and keeps the filters', () => {
    const tabs = (counts?: { todo: number; waiting: number }) =>
      render(<SideTabs side="todo" filters={{ group: 'paper' }} counts={counts} />);
    const html = tabs({ todo: 6, waiting: 4 });
    expect(read(html)).toContain('6 things for you to do');
    expect(html).toContain('href="/projects/approvals?side=waiting&amp;kind=paper"');
    expect(tabs({ todo: 0, waiting: 4 })).not.toContain('things for you to do');
    expect(tabs()).toContain('Waiting for others');
  });
});

describe('a paper beside its form', () => {
  const paper: PaperToCheckDto = {
    intakeId: INTAKE,
    entityId: 1,
    projectId: PROJECT,
    projectNo: 'PRJ/0007',
    customerName: 'Kamla Devi',
    village: 'Sikar',
    receivedAt: '2026-12-23T05:00:00.000Z',
    suggestedKind: 'electricity_bill',
    confidence: 0.92,
    reviewReason: 'trial',
    senderIsCustomer: true,
    sensitive: false,
    stepKey: 'survey',
    askedFor: ['electricity_bill', 'property_papers'],
    needed: ['electricity_bill', 'property_papers'],
    accepts: [
      { requirementKey: 'electricity_bill', kinds: ['electricity_bill'] },
      { requirementKey: 'property_papers', kinds: ['property_papers'] },
    ],
    mayFile: true,
    mayFileSensitive: true,
    next: null,
    left: 3,
  };
  const form = (over: Partial<PaperToCheckDto> = {}, sure = true) =>
    render(
      <PaperForm
        paper={{ ...paper, ...over }}
        name="Kamla Devi, Sikar"
        description="3 papers to check, with this one."
        sure={sure}
        filters={{}}
      />,
    );
  const checked = (html: string) =>
    [...html.matchAll(/<input[^>]*type="radio"[^>]*>/g)]
      .map(([input]) => input)
      .filter((input) => input.includes('checked'))
      .map((input) => /value="([^"]*)"/.exec(input)?.[1]);

  it('opens on what we think it is, and says what it counts for', () => {
    const html = form();
    expect(checked(html)).toEqual(['electricity_bill']);
    const words = read(html);
    expect(words).toContain('Electricity bill We are fairly sure it is this one.');
    expect(words).toContain('Property papers Asked for, not here yet');
    expect(words).toContain('Another paper Choose from the full list');
    expect(words).toContain('Counts for Electricity bill');
    expect(read(form({}, false))).toContain('It may be this one. Look at it closely.');
  });

  it('chooses nothing by itself when we could not tell', () => {
    const html = form({ suggestedKind: null, confidence: null });
    expect(checked(html)).toEqual([]);
    expect(read(html)).not.toContain('Counts for');
  });

  it('says so when it counts for no paper of the step', () => {
    expect(read(form({ suggestedKind: 'net_meter_certificate' }))).toContain(
      'No paper of this step. It is kept with the customer’s papers.',
    );
  });

  it('asks which it counts for when two of them take it', () => {
    const accepts: PaperToCheckDto['accepts'] = [
      ...paper.accepts,
      { requirementKey: 'sanctioned_load_letter', kinds: ['electricity_bill'] },
    ];
    expect(form({ accepts })).toContain('id="paper-counts"');
    expect(form()).not.toContain('id="paper-counts"');
  });

  it('shows no picture and no button to who may not see an identity paper', () => {
    const html = form({ sensitive: true, mayFile: false, mayFileSensitive: false });
    expect(read(html)).toContain('You cannot open this paper');
    expect(read(html)).toContain('Someone who may see such papers checks it.');
    expect(html).not.toMatch(/File this paper|Reject|type="radio"/);
  });

  it('says that the customer is another’s, and offers nothing, for a paper that is no secret', () => {
    const html = form({ mayFile: false, mayFileSensitive: false });
    expect(read(html)).toContain('The customer is not one of yours.');
    expect(read(html)).not.toContain('identity or bank');
    expect(html).not.toMatch(/File this paper|Reject|type="radio"/);
  });
});
