// @vitest-environment jsdom
import type {
  DiscomPackDto,
  HandoverSignatureViewDto,
  ProjectHandoverDto,
} from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { mount, settled, unmount } from '../../testing/mount';
import { GatePack } from './gate-pack';
import { HandoverTab } from './handover-tab';

// What is not here is said, and nobody is told to press a button they do not have
// (docs/runs/phase7/vs-projects.md, findings S14 and S15).

const packs = vi.hoisted(() => ({ listDiscomPacks: vi.fn(), prepareDiscomPack: vi.fn() }));
vi.mock('../../actions/discom-packs', () => packs);
vi.mock('../../actions/project-handover', () => ({
  getProjectHandover: vi.fn(() => new Promise(() => undefined)),
  prepareHandoverKit: vi.fn(),
  renewCmc: vi.fn(),
}));
vi.mock('../../actions/files', () => ({ fileStatus: vi.fn(), signDownload: vi.fn() }));
vi.mock('../../actions/paper-gaps', () => ({ loadPaperGaps: vi.fn() }));
vi.mock('../files/paper-gaps', () => ({ PaperGaps: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const words = en.projects.handover;
const HANDED: ProjectHandoverDto = {
  projectId: '01990000-0000-7000-8000-000000000001',
  entityId: 1,
  flow: 'standard',
  handover: {
    id: '01990000-0000-7000-8000-000000000002',
    handedOverAt: '2026-12-01T06:00:00.000Z',
    warrantyBasis: 'handover',
    serialsRegistered: 0,
    kitRequestedAt: '2026-12-01T06:00:00.000Z',
    kitFileId: '01990000-0000-7000-8000-000000000003',
    kitReadyAt: '2026-12-01T06:01:00.000Z',
  },
  serials: [],
  sends: [],
  cmc: null,
};
const tab = async (
  signature: HandoverSignatureViewDto | undefined,
  initial: ProjectHandoverDto = HANDED,
) => {
  await mount(
    <HandoverTab
      initial={initial}
      signature={signature}
      name="Suresh Jat"
      canOpenKit={false}
      manages={false}
    />,
  );
  return document.body.textContent;
};
afterEach(unmount);

describe('the customer’s signature', () => {
  const NONE: HandoverSignatureViewDto = { signature: null, count: 0 };

  it('says that a finished project is not signed for', async () => {
    const said = await tab(NONE);
    expect(said).toContain(words.notSigned);
    expect(said).not.toContain(words.signatureUnread);
  });

  it('says that it could not be read, before the handover and after it', async () => {
    for (const initial of [HANDED, { ...HANDED, handover: null }]) {
      const said = await tab(undefined, initial);
      expect(said).toContain(words.signatureUnread);
      expect(said).not.toContain(words.notSigned);
      await unmount();
    }
  });

  it('is not missed before the handover', async () => {
    expect(await tab(NONE, { ...HANDED, handover: null })).not.toContain(words.notSigned);
  });
});

describe('a pack that takes long', () => {
  const BY_HAND: DiscomPackDto['reason'] = 'prepared';
  it.each([
    [true, en.discomPacks.slow],
    [false, en.discomPacks.slowReader],
  ])('offers to prepare it again only to whoever can: %s', async (canPrepare, said) => {
    packs.listDiscomPacks.mockResolvedValue({
      ok: true,
      data: {
        packs: [
          {
            id: '01990000-0000-7000-8000-000000000005',
            gateId: 'gate',
            state: 'preparing',
            reason: BY_HAND,
            requestedBy: 'Project Manager',
            requestedAt: '2026-12-01T06:00:00.000Z',
            fileId: null,
          },
        ],
      },
    });
    await mount(
      <GatePack
        project={{ entityId: 1, id: 'project' }}
        gateId="gate"
        canPrepare={canPrepare}
        version=""
      />,
    );
    await settled();
    expect(document.body.textContent).toContain(said);
    expect(document.querySelectorAll('button')).toHaveLength(canPrepare ? 1 : 0);
  });
});
