import { describe, expect, it } from 'vitest';
import { formatCompanyPhone } from './company-phone';

describe('a company’s number on its papers', () => {
  it('groups a mobile, and never an office line as one, so its area code can be told', () => {
    expect(formatCompanyPhone('+919812345678')).toBe('+91 98123 45678');
    expect(formatCompanyPhone('+911412345678')).toBe('+91 1412345678');
    expect(formatCompanyPhone('+912212345678')).toBe('+91 2212345678');
  });

  it('leaves a number of another country as it is kept', () => {
    expect(formatCompanyPhone('+14155550100')).toBe('+14155550100');
  });
});
