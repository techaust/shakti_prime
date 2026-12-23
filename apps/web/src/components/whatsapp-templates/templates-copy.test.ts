import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';

describe('Settings › WhatsApp templates says only what is true now (review 9)', () => {
  it('sends a company with no fitting template to the form that registers one', () => {
    expect(en.whatsappTemplates.noFit).toBe(
      'No template of this company fits this update. Register one that does under Registered templates.',
    );
    expect(en.whatsappTemplates.templatesHeading).toBe('Registered templates');
  });
});
