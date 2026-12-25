// @vitest-environment jsdom
import { DateInput, Input, Select } from '@shakti/ui';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, mountAfter, settled, unmount } from '../../testing/mount';
import { useFormChanges as useRecordChanges } from '../catalogue/use-form-changes';
import { useFormChanges as useSettingChanges } from '../companies/form-changes';

// What is typed before the page is ready is not saved either: the header counts it, and the page
// asks before it is lost. The page's first script leaves its mark on each such box.

function Boxes() {
  return (
    <>
      <Input name="name" defaultValue="Solar pump" />
      <Input name="note" />
      <Select name="company" defaultValue="2">
        <option value="1">First</option>
        <option value="2">Second</option>
      </Select>
      <DateInput name="from" defaultValue="2027-01-11" />
    </>
  );
}

function Setting() {
  const { changes, ref, onInput } = useSettingChanges();
  return (
    <form ref={ref} onInput={onInput}>
      <Boxes />
      <output>{changes}</output>
    </form>
  );
}

function OnRecord() {
  const { changes, form, onInput } = useRecordChanges();
  return (
    <form ref={form} onInput={onInput}>
      <Boxes />
      <output>{changes}</output>
    </form>
  );
}

const count = () => document.querySelector('output')?.textContent;
const box = (name: string) => {
  const found = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (found === null) throw new Error(`no box ${name}`);
  return found;
};

afterEach(unmount);

describe.each([
  ['a settings form', Setting],
  ['the form of a record', OnRecord],
])('the changes of %s', (_what, Form) => {
  it('count what was typed before the page was ready', async () => {
    await mountAfter(<Form />, () => {
      for (const [name, value] of [
        ['name', 'Solar pump 5 HP'],
        ['company', '1'],
      ] as const) {
        box(name).value = value;
        Object.assign(box(name), { typedEarly: value });
      }
    });
    // As the script tells of it.
    box('name').dispatchEvent(new Event('input', { bubbles: true }));
    await settled();
    expect(box('name').value).toBe('Solar pump 5 HP');
    expect(count()).toBe('2');
  });

  it('are none on a page nobody touched, drawn by the server or in the browser', async () => {
    await mountAfter(<Form />, () => undefined);
    await settled();
    expect(count()).toBe('0');
    await unmount();
    await mount(<Form />);
    box('name').dispatchEvent(new Event('input', { bubbles: true }));
    await settled();
    expect(count()).toBe('0');
  });
});
