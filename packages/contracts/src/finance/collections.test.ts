import { describe, expect, it } from 'vitest';
import { UpiIdSchema } from './collections';

describe('UpiIdSchema (Settings › Companies, entities_upi_id_check)', () => {
  it('takes a UPI id: letters, digits, dots, hyphens or underscores, then @ and the bank', () => {
    for (const id of ['shakti.pumps@okaxis', '9876543210@ybl', 'agro_solar-hub@icici', 'ab@sbi']) {
      expect(UpiIdSchema.safeParse(id).success).toBe(true);
    }
    expect(UpiIdSchema.parse('  shakti@okhdfcbank ')).toBe('shakti@okhdfcbank');
  });

  it('refuses anything else', () => {
    for (const id of [
      'shakti',
      '@okaxis',
      'a@okaxis',
      '.shakti@okaxis',
      'shakti@ok axis',
      'shakti@okaxis.com',
      'shakti@1bank',
      'shak ti@okaxis',
      'shakti@@okaxis',
      'shakti@o',
    ]) {
      expect(UpiIdSchema.safeParse(id).success).toBe(false);
    }
  });
});
