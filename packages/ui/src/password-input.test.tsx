import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Field } from './field';
import { PasswordInput } from './password-input';

describe('PasswordInput (SR1-L3)', () => {
  it("starts hidden, and the server's HTML has no toggle, which needs script to work", () => {
    const html = renderToStaticMarkup(
      <PasswordInput id="pw" name="password" showLabel="Show password" inputClassName="box" />,
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('id="pw"');
    expect(html).toMatch(/spell[cC]heck="false"/);
    // Drawn in the browser (the journeys press it): named, `aria-pressed`, inside the box.
    expect(html).not.toContain('<button');
    expect(html).not.toContain('Show password');
  });

  it('takes its id, error and description from its field, and adds its strength line', () => {
    const html = renderToStaticMarkup(
      <Field id="next" label="New password" error="Too short">
        <PasswordInput
          name="newPassword"
          showLabel="Show password"
          inputClassName="box"
          defaultValue="monsoon"
          strength={(length) => `${String(length)} characters so far`}
        />
      </Field>,
    );
    expect(html).toContain('id="next"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('7 characters so far');
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/aria-describedby="next-error [^"]+"/);
  });

  it('has no strength line unless asked, for a current password', () => {
    const html = renderToStaticMarkup(
      <PasswordInput name="password" showLabel="Show" inputClassName="box" />,
    );
    expect(html).not.toContain('aria-live');
    expect(html).not.toContain('aria-describedby');
  });
});
