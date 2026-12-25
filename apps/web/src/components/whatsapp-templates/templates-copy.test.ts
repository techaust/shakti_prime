import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

describe('Settings › Message templates says only what is true now (review 9)', () => {
  it('sends a company with no fitting template to the form that registers one', () => {
    expect(en.whatsappTemplates.noFit).toBe(
      'No template of this company fits this message. Register one that does with Register a template, on the page before this one.',
    );
    expect(en.whatsappTemplates.register.open).toBe('Register a template');
  });
});
