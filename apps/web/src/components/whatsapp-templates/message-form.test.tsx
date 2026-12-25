// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { MessageForm } from './message-form';

const setWhatsAppMilestone = vi.hoisted(() => vi.fn());
vi.mock('../../actions/whatsapp-templates', () => ({ setWhatsAppMilestone }));
const push = vi.fn();
const router = { push };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/settings/whatsapp-templates/installed',
}));

beforeEach(async () => {
  setWhatsAppMilestone.mockReset().mockResolvedValue({ ok: true, data: {} });
  await mount(
    <MessageForm
      company={{ id: 1, name: 'Shakti Supreme' }}
      current={{ message: 'installed', template: undefined, isActive: true, state: 'none' }}
      templates={[]}
    />,
  );
});
afterEach(async () => {
  await settled();
  await unmount();
});

describe('a message that never had a template (M7)', () => {
  it('is switched off without one', async () => {
    const tick = document.querySelector<HTMLInputElement>('input[name="isActive"]');
    if (tick === null) throw new Error('no tick');
    await click(tick);
    await click(button('Save'));
    await settled();
    expect(setWhatsAppMilestone.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      milestone: 'installed',
      templateId: null,
      isActive: false,
    });
    expect(push).toHaveBeenCalled();
  });

  it('asks for a template, or to be switched off, while it is to go out', async () => {
    await click(button('Save'));
    expect(setWhatsAppMilestone).not.toHaveBeenCalled();
    expect(document.getElementById('message-template-error')?.textContent).toBe(
      en.whatsappTemplates.noTemplate,
    );
  });
});
