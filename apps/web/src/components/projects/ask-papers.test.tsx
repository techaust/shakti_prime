// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { AskPapers } from './ask-papers';

// The message to a customer asks for the papers the question named, or does not go.

const { askForDocuments, refresh } = vi.hoisted(() => ({
  askForDocuments: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock('../../actions/document-collection', () => ({ askForDocuments }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));

const words = en.projects.ask;
const paper = en.documents.requirement;
const PROJECT = '01990000-0000-7000-8000-000000000001';
const sent = () => askForDocuments.mock.calls.at(-1)?.[0] as unknown;
const refused = (requirementKeys: string[]) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: { changed: ['requirementKeys'], by: null, at: null, now: { requirementKeys } },
});
const page = () => document.body.textContent;
/** The question's own button; the one that opened it has the same words. */
const confirm = () => {
  const found = [...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button')].find(
    (b) => b.textContent === words.confirm,
  );
  if (found === undefined) throw new Error('the question is not open');
  return found;
};
const open = async () => {
  await mount(
    <AskPapers
      asked={{
        entityId: 1,
        projectId: PROJECT,
        stepKey: 'survey',
        customer: 'Suresh Jat',
        missing: ['identity_proof', 'site_photos'],
      }}
    />,
  );
  await click(button(en.projects.waiting.button.ask));
  await settled();
};

beforeEach(() => {
  askForDocuments.mockReset().mockResolvedValue({ ok: true, data: {} });
  refresh.mockReset();
});
afterEach(unmount);

it('names the papers now missing before the message goes, and asks for those', async () => {
  askForDocuments.mockResolvedValueOnce(
    refused(['electricity_bill', 'identity_proof', 'site_photos']),
  );
  await open();
  const detail = (papers: string) =>
    words.detail.replaceAll('{name}', 'Suresh Jat').replace('{papers}', papers);
  expect(page()).toContain(detail(paper.identity_proof));
  expect(page()).toContain(words.notAsked.replace('{papers}', paper.site_photos));
  await click(confirm());
  await settled();
  expect(sent()).toEqual({
    entityId: 1,
    projectId: PROJECT,
    stepKey: 'survey',
    seen: { requirementKeys: ['identity_proof', 'site_photos'] },
  });
  expect(document.activeElement?.textContent).toContain(en.common.changed.heading);
  expect(page()).toContain(detail(`${paper.electricity_bill}, ${paper.identity_proof}`));
  await click(confirm());
  await settled();
  expect(sent()).toMatchObject({
    seen: { requirementKeys: ['electricity_bill', 'identity_proof', 'site_photos'] },
  });
  expect(document.querySelector('[role="alertdialog"]')).toBeNull();
});

it('says when none of the papers now missing is the customer’s, and closed, reads the page again', async () => {
  askForDocuments.mockResolvedValueOnce(refused(['site_photos']));
  await open();
  await click(confirm());
  await settled();
  expect(page()).toContain(words.noneOfTheirs);
  expect(refresh).not.toHaveBeenCalled();
  await click(button(en.projects.goBack));
  expect(refresh).toHaveBeenCalledOnce();
});
