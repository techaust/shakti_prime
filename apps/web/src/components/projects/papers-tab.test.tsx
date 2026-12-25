import type { ProjectPapersDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { PapersTab } from './papers-tab';

vi.mock('../../actions/documents', () => ({
  loadCustomerDocuments: vi.fn(),
  unfileDocument: vi.fn(),
}));
vi.mock('../../actions/document-collection', () => ({ askForDocuments: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const words = en.projects.papers;

const PAPERS: Omit<ProjectPapersDto, 'missingOf'> = {
  entityId: 1,
  projectId: id(1),
  accountId: id(2),
  stepKey: 'survey',
  neededNow: [
    { requirementKey: 'electricity_bill', stepKey: 'survey' },
    { requirementKey: 'site_photos', stepKey: 'survey' },
  ],
  neededLater: [{ requirementKey: 'commissioning_report', stepKey: 'installation' }],
  filed: [],
  filedUnseen: [],
  asks: {},
  toFile: 0,
  mayFile: true,
  fileElsewhere: [],
  surveyOpen: true,
};

/** Each step's papers as they stand in the lists: no two steps ask for one here. */
function missingOf(lists: readonly ProjectPapersDto['neededNow'][]) {
  const of: ProjectPapersDto['missingOf'] = {};
  for (const { stepKey, requirementKey } of lists.flat()) {
    (of[stepKey] ??= []).push(requirementKey);
  }
  return of;
}

function tab(over: Partial<ProjectPapersDto> = {}, { canAsk = true, writes = true } = {}) {
  const papers = { ...PAPERS, ...over };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <PapersTab
        papers={{ missingOf: missingOf([papers.neededNow, papers.neededLater]), ...papers }}
        customer="Suresh Jat"
        flow="surya_ghar"
        steps={[]}
        canAsk={canAsk}
        writes={writes}
        limit={{ contentTypes: ['image/jpeg'], maxBytes: 1_000_000 }}
      />
    </NextIntlClientProvider>,
  );
}

describe('asking the customer', () => {
  const LATER: ProjectPapersDto['neededLater'] = [
    { requirementKey: 'agreement', stepKey: 'agreement' },
  ];
  /** The button's words for a rooftop's stage: "Ask on WhatsApp for Step 5: Agreement". */
  const ask = (number: number, step: string) =>
    words.askFor.replace(
      '{step}',
      en.projects.steps.at.replace('{number}', String(number)).replace('{step}', step),
    );
  const { stages } = en.subsidy;
  const survey = ask(1, stages.survey);
  const agreement = ask(5, stages.agreement);
  const installation = ask(7, stages.installation);

  it('offers the ask for a step only while one of its papers is the customer’s', () => {
    const page = tab({ neededLater: [...LATER, ...PAPERS.neededLater] });
    expect(page).toContain(survey);
    expect(page).toContain(agreement);
    expect(page).not.toContain(installation);
    const photos = tab({ neededNow: PAPERS.neededNow.slice(1) });
    expect(photos).not.toContain(survey);
    expect(photos).toContain(words.file);
  });

  it('keeps the last ask of a later step beside it, and offers no second one that day', () => {
    const asks = {
      agreement: { askedAt: '2026-12-24T05:00:00.000Z', askedToday: true, outcome: 'queued' },
    } as const;
    const page = tab({ neededLater: LATER, asks });
    expect(page).toContain(
      `${words.asked.replace('{date}', '24-12-2026')} ${en.documents.ask.outcome.queued} ${words.askTomorrow}`,
    );
    expect(page).not.toContain(agreement);
    expect(page).toContain(survey);
    const yesterday = tab({
      neededLater: LATER,
      asks: { agreement: { ...asks.agreement, askedToday: false } },
    });
    expect(yesterday).toContain(words.asked.replace('{date}', '24-12-2026'));
    expect(yesterday).toContain(agreement);
  });
});

describe('who files a project’s papers', () => {
  it('whoever may file them gets the buttons, and no line sends them to a manager', () => {
    const page = tab();
    expect(page).toContain(words.file);
    expect(page).toContain(words.fileAnother);
    expect(page).not.toContain(words.managerFiles);
  });

  it('an engineer on the project reads what is missing and who files it, with no such button', () => {
    const page = tab({ mayFile: false });
    expect(page).toContain(en.documents.requirement.electricity_bill);
    expect(page).toContain(`${words.giver.customer} ${words.managerFiles}`);
    expect(page).toContain(`${words.giver.team} ${words.managerFiles}`);
    expect(page).not.toContain(words.file);
    expect(page).not.toContain(words.fileAnother);
  });

  it('leaves an identity paper to whoever also reads those, and says who files it', () => {
    const now = { neededNow: [{ requirementKey: 'identity_proof', stepKey: 'survey' }] } as const;
    const named = words.fileNamed.replace('{paper}', en.documents.requirement.identity_proof);
    expect(tab({ neededNow: [...now.neededNow] })).toContain(named);
    const page = tab({ neededNow: [...now.neededNow], fileElsewhere: ['identity_proof'] });
    expect(page).not.toContain(named);
    expect(page).toContain(`${words.giver.customer} ${words.managerFiles}`);
    // The other papers are still theirs to file.
    expect(page).toContain(words.fileAnother);
  });

  it('says the engineer adds the site photos only while the survey takes them', () => {
    expect(tab({ mayFile: false })).toContain(words.giver.engineer);
    const sent = tab({ mayFile: false, surveyOpen: false });
    expect(sent).not.toContain(words.giver.engineer);
    expect(sent.split(`${words.giver.team} ${words.managerFiles}`)).toHaveLength(3);
  });

  it('leads to the papers that came in only whoever may file them there', () => {
    const queue = '/projects/approvals?kind=paper&amp;company=1';
    expect(tab({ toFile: 2 })).toContain(queue);
    for (const page of [
      tab({ toFile: 2, mayFile: false }),
      tab({ toFile: 2 }, { canAsk: false, writes: false }),
    ]) {
      expect(page).not.toContain(queue);
      expect(page).toContain(en.projects.waiting.who.manager);
    }
  });
});
