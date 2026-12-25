// @vitest-environment jsdom
import type { EntityChannelDto, EntityDto } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { ChannelsDialog } from './channels-dialog';

const actions = vi.hoisted(() => ({ archiveEntityChannel: vi.fn(), setEntityChannel: vi.fn() }));
vi.mock('../../actions/org', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const company = { id: 1, legalName: 'Shakti Supreme' } as EntityDto;
const number: EntityChannelDto = {
  id: '01990000-0000-7000-8000-000000000001',
  entityId: 1,
  channel: 'call_service_160',
  numberE164: '+911600000001',
  verifiedAt: '2026-12-01T05:00:00.000Z',
  providerRef: null,
  dltHeader: null,
  isActive: true,
  inSeries: true,
};

afterEach(async () => {
  await settled();
  await unmount();
});

describe('taking a number out of use (M6)', () => {
  it('asks first, naming what stops and for which company', async () => {
    actions.archiveEntityChannel.mockResolvedValue({ ok: true, data: number });
    await mount(
      <ChannelsDialog
        company={company}
        numbers={{ inUse: [number], outOfUse: [], clickToDial: true }}
        failure={undefined}
        returnFocusTo={() => []}
        onClose={vi.fn()}
      />,
    );
    const ask = async () => {
      await click(button('Take out of use'));
      await vi.waitFor(async () => {
        await settled();
        expect(document.body.textContent).toContain('Service calls of Shakti Supreme from');
      });
    };
    await ask();
    expect(actions.archiveEntityChannel).not.toHaveBeenCalled();
    await click(button('Keep the number'));
    await settled();
    expect(document.body.textContent).not.toContain('Service calls of Shakti Supreme from');
    expect(actions.archiveEntityChannel).not.toHaveBeenCalled();
    await ask();
    const questions = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    const question = questions[questions.length - 1];
    if (question === undefined) throw new Error('no question');
    await click(button('Take out of use', question));
    await settled();
    expect(actions.archiveEntityChannel.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      channelId: number.id,
    });
  });
});
