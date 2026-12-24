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

const PAPERS: ProjectPapersDto = {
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
  askedAt: null,
  askedToday: false,
  askOutcome: null,
  toFile: 0,
  mayFile: true,
  surveyOpen: true,
};

function tab(over: Partial<ProjectPapersDto> = {}, { canAsk = true, writes = true } = {}) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <PapersTab
        papers={{ ...PAPERS, ...over }}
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

  it('says the engineer adds the site photos only while the survey takes them', () => {
    expect(tab({ mayFile: false })).toContain(words.giver.engineer);
    const sent = tab({ mayFile: false, surveyOpen: false });
    expect(sent).not.toContain(words.giver.engineer);
    expect(sent.split(`${words.giver.team} ${words.managerFiles}`)).toHaveLength(3);
  });

  it('leads to the papers that came in only whoever may file them there', () => {
    const queue = '/projects/documents?company=1';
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
