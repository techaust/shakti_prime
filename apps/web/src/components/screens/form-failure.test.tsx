// @vitest-environment jsdom
import { Button } from '@shakti/ui';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { FormFailure } from './form-failure';
import { useCommand } from './use-command';

// Why a form was refused is seen, and not only written under its last box
// (docs/runs/phase7/vs-people.md, finding 7): on each failed try, and read out as an alert.

let save: ReturnType<typeof heldAction>;
const seen: string[] = [];

function Form({ action }: { action: Parameters<typeof useCommand>[0] }) {
  const { run, failure } = useCommand(action);
  return (
    <>
      <FormFailure failure={failure} />
      <Button
        onClick={() => {
          run({}, () => undefined);
        }}
      >
        Save
      </Button>
    </>
  );
}

beforeEach(async () => {
  save = heldAction();
  seen.length = 0;
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
    seen.push(this.textContent);
  });
  await mount(<Form action={save.action as never} />);
});
afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
});

const alerts = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);

it('is brought into sight on each failed try, and read out', async () => {
  expect(seen).toEqual([]);
  await click(button('Save'));
  await save.answer(0, { ok: false, error: 'concurrent_change' });
  await settled();
  expect(alerts()).toEqual([en.errors.concurrent_change]);
  expect(seen).toEqual([en.errors.concurrent_change]);
  await click(button('Save'));
  await save.answer(1, { ok: false, error: 'concurrent_change' });
  await settled();
  expect(seen).toEqual([en.errors.concurrent_change, en.errors.concurrent_change]);
});

it('moves nothing when the form was saved', async () => {
  await click(button('Save'));
  await save.answer(0, { ok: true, data: {} });
  await settled();
  expect(seen).toEqual([]);
});
