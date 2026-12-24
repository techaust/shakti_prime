// @vitest-environment jsdom
import { toast } from '@shakti/ui';
import type { ComponentType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, press, settled, unmount } from '../../testing/mount';
import { RecordCertificateButton } from './record-certificate-button';

vi.mock('../../actions/dispatch-gates', () => ({ setSerialDcrCertificate: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

type Form = ComponentType<Record<string, unknown>>;
/** How the form's file arrives: at once, later or not at all. */
const arrives = vi.hoisted(() => ({ as: undefined as unknown }));
vi.mock('./serial-dcr', async (original) => {
  const { CertificateDialog } = await original<{ CertificateDialog: Form }>();
  return {
    get CertificateDialog() {
      return typeof arrives.as === 'function'
        ? (arrives.as as (form: Form) => unknown)(CertificateDialog)
        : CertificateDialog;
    },
  };
});

const LABEL = 'Add certificate number';
const dialog = () => document.querySelector<HTMLElement>('[role=dialog]');
const opened = () =>
  vi.waitFor(async () => {
    await settled();
    expect(dialog()).not.toBeNull();
  });

beforeEach(async () => {
  await mount(
    <>
      <RecordCertificateButton
        entityId={1}
        serials={[
          { id: '01990000-0000-7000-8000-0000000000d1', serialNo: 'SP-001' },
          { id: '01990000-0000-7000-8000-0000000000d2', serialNo: 'SP-002' },
        ]}
        label={LABEL}
      />
      <button type="button">Another</button>
    </>,
  );
});
afterEach(async () => {
  await unmount();
  arrives.as = undefined;
  vi.restoreAllMocks();
});

describe('the form that records a certificate number', () => {
  it('opens on every serial, and gives the focus back to its button however it is closed', async () => {
    for (const close of [
      () => press('Escape'),
      () => click(button(en.common.notNow, dialog() ?? undefined)),
    ]) {
      await click(button(LABEL));
      await opened();
      expect(dialog()?.querySelectorAll('input[type=checkbox]:checked')).toHaveLength(2);
      await settled();
      expect(dialog()?.contains(document.activeElement)).toBe(true);
      await close();
      await settled();
      expect(dialog()).toBeNull();
      expect(document.activeElement).toBe(button(LABEL));
    }
  });

  it('waits on the button while it loads, and stays shut for someone who has gone elsewhere', async () => {
    let arrive = () => undefined as void;
    arrives.as = (form: Form) =>
      new Promise((resolve) => {
        arrive = () => {
          resolve(form);
        };
      });
    await click(button(LABEL));
    await settled();
    expect(dialog()).toBeNull();
    const waiting = document.querySelector<HTMLButtonElement>('button');
    expect(waiting?.getAttribute('aria-busy')).toBe('true');
    await click(button('Another'));
    await acted(arrive);
    await settled();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(button('Another'));
    expect(button(LABEL).getAttribute('aria-busy')).not.toBe('true');
    arrives.as = undefined;
    await click(button(LABEL));
    await opened();
  });

  it('says so when it cannot be fetched, and opens on the next press', async () => {
    const said = vi.spyOn(toast, 'error').mockReturnValue(undefined);
    arrives.as = () => Promise.reject(new Error('no signal'));
    await click(button(LABEL));
    await settled();
    expect(said).toHaveBeenCalledWith(en.common.openFailed);
    expect(dialog()).toBeNull();
    expect(button(LABEL).disabled).toBe(false);
    arrives.as = undefined;
    await click(button(LABEL));
    await opened();
  });
});
