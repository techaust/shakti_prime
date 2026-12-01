import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Field } from './field';
import { PasswordInput } from './password-input';

describe('PasswordInput (SR1-L3)', () => {
  it('starts hidden, with a named toggle that is not pressed and names the box it controls', () => {
    const html = renderToStaticMarkup(
      <PasswordInput id="pw" name="password" showLabel="Show password" />,
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('aria-label="Show password"');
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('aria-controls="pw"');
    expect(html).toContain('type="button"');
    // The toggle sits inside the box, centred on its line.
    expect(html).toContain('top-1/2');
    expect(html).toContain('-translate-y-1/2');
    expect(html).toMatch(/spell[cC]heck="false"/);
  });

  it('takes its id, error and description from its field, and adds its strength line', () => {
    const html = renderToStaticMarkup(
      <Field id="next" label="New password" error="Too short">
        <PasswordInput
          name="newPassword"
          showLabel="Show password"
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
    const html = renderToStaticMarkup(<PasswordInput name="password" showLabel="Show" />);
    expect(html).not.toContain('aria-live');
    expect(html).not.toContain('aria-describedby');
  });
});
