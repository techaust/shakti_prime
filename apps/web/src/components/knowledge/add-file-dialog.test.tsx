// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { there } from '../../testing/there';
import { AddFileDialog } from './add-file-dialog';

const { addKnowledgeFile, sendFile } = vi.hoisted(() => ({
  addKnowledgeFile: vi.fn(),
  sendFile: vi.fn(),
}));
vi.mock('../../actions/knowledge', () => ({ addKnowledgeFile }));
vi.mock('../files/send-file', () => ({ useSendFile: () => sendFile }));
vi.mock('next/navigation', () => import('../../testing/navigation'));

const words = en.knowledge.add;
const MB = 1024 * 1024;
const writer: ComponentProps<typeof AddFileDialog>['writer'] = {
  sensitivities: ['staff_ai_ok', 'management'],
  limit: {
    contentTypes: ['application/pdf', 'audio/wav'],
    maxBytes: MB,
    recordingMaxBytes: 25 * MB,
  },
  companies: [
    { id: 1, name: 'Shakti Supreme' },
    { id: 2, name: 'Shakti Motor Pumps' },
  ],
  allCompanies: true,
};
const pdf = (name: string, size = 10) =>
  new File([new Uint8Array(size)], name, { type: 'application/pdf' });

/** Chooses a file, as the browser's picker gives it. */
async function choose(file: File): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('no file box');
  await acted(() => {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settled();
}
const setValue = (box: HTMLInputElement | HTMLSelectElement, value: string) =>
  acted(() => {
    const proto = box instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(
      new Event(box instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });
const nameBox = () => there(document.querySelector<HTMLInputElement>('#knowledge-name'));
const forBox = () => there(document.querySelector<HTMLSelectElement>('#knowledge-for'));

const onAdded = vi.fn();
let sent = 0;
beforeEach(async () => {
  sent = 0;
  onAdded.mockReset();
  addKnowledgeFile.mockReset().mockResolvedValue({ ok: true, data: {} });
  sendFile
    .mockReset()
    .mockImplementation((_file, _to, _controls, text: { ready: string }, onRecorded) => {
      sent += 1;
      (onRecorded as (id: string) => void)(`upload ${String(sent)}`);
      return Promise.resolve({ status: 'done', message: text.ready });
    });
  await mount(<AddFileDialog writer={writer} onClose={vi.fn()} onAdded={onAdded} />);
});
afterEach(unmount);

describe('adding a file', () => {
  it('takes the name from the file, and keeps one a person wrote', async () => {
    await choose(pdf('Pump_warranty 2027.pdf'));
    expect(nameBox().value).toBe('Pump warranty 2027');
    await choose(pdf('Pump warranty 2028.pdf'));
    expect(nameBox().value).toBe('Pump warranty 2028');
    await setValue(nameBox(), 'Warranty terms');
    await choose(pdf('final.pdf'));
    expect(nameBox().value).toBe('Warranty terms');
  });

  it('adds it for every company, with who may find it', async () => {
    await choose(pdf('Terms.pdf'));
    await click(there(document.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1]));
    await click(button(words.addButton));
    await settled();
    expect(addKnowledgeFile).toHaveBeenCalledWith(
      {
        entityId: 1,
        fileId: 'upload 1',
        title: 'Terms',
        sensitivity: 'management',
        wholeGroup: true,
      },
      expect.anything(),
    );
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it('sends the file again when the company is changed after it, and adds that one', async () => {
    await choose(pdf('Terms.pdf'));
    await setValue(forBox(), '2');
    await click(button(words.addButton));
    await settled();
    expect(sendFile.mock.calls.map((call) => (call[1] as { entityId: number }).entityId)).toEqual([
      1, 2,
    ]);
    expect(addKnowledgeFile).toHaveBeenCalledWith(
      expect.objectContaining({ entityId: 2, fileId: 'upload 2', wholeGroup: false }),
      expect.anything(),
    );
  });

  it('says so and adds nothing when it could not be sent again', async () => {
    await choose(pdf('Terms.pdf'));
    await setValue(forBox(), '2');
    sendFile.mockResolvedValue({ status: 'failed', message: 'It did not arrive.', canRetry: true });
    await click(button(words.addButton));
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('It did not arrive.');
    expect(addKnowledgeFile).not.toHaveBeenCalled();
  });

  it('says beside the box why a file cannot be used, and keeps the one before', async () => {
    await choose(new File(['x'], 'first-call.mp3', { type: 'audio/mpeg' }));
    expect(document.querySelector('#knowledge-file-status')?.textContent).toBe(words.wrongType);
    expect(sendFile).not.toHaveBeenCalled();
    await choose(pdf('big.pdf', MB + 1));
    expect(document.querySelector('#knowledge-file-status')?.textContent).toContain(
      'This file is too large.',
    );
    expect(sendFile).not.toHaveBeenCalled();
    await choose(pdf('Terms.pdf'));
    await choose(new File(['x'], 'first-call.mp3', { type: 'audio/mpeg' }));
    expect(document.body.textContent).toContain('To be added: Terms.pdf');
  });

  it('asks for the file and then for a name', async () => {
    await click(button(words.addButton));
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(words.uploadFirst);
    await choose(pdf('Terms.pdf'));
    await setValue(nameBox(), '  ');
    await click(button(words.addButton));
    expect(document.body.textContent).toContain(words.nameMissing);
    expect(addKnowledgeFile).not.toHaveBeenCalled();
  });
});
