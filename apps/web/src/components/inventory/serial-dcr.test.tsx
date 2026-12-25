// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, typeIn, unmount } from '../../testing/mount';
import { CertificateDialog } from './serial-dcr';

const setSerialDcrCertificate = vi.hoisted(() => vi.fn());
vi.mock('../../actions/dispatch-gates', () => ({ setSerialDcrCertificate }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(unmount);

describe('recording a certificate number', () => {
  it('says that a lost answer is lost and that trying again saves nothing twice', async () => {
    setSerialDcrCertificate.mockResolvedValue({ ok: false, error: 'connection_lost' });
    await mount(
      <CertificateDialog
        entityId={1}
        serials={[{ id: '01990000-0000-7000-8000-0000000000d1', serialNo: 'SP-001' }]}
        current={null}
        returnFocusTo={() => []}
        onClose={vi.fn()}
      />,
    );
    const box = (name: string) => document.querySelector<HTMLInputElement>(`[name=${name}]`);
    const [number, reason] = [box('certificateNo'), box('reason')];
    if (number === null || reason === null) throw new Error('the form is not there');
    await typeIn(number, 'DCR/1');
    await typeIn(reason, 'It came later');
    await click(button(en.dispatch.gates.certificate.submit));
    await settled();
    expect(document.querySelector('[role=alert]')?.textContent).toBe(en.errors.answer_lost);
  });
});
