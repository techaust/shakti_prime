import { describe, expect, it } from 'vitest';
import { dcrSerialCheck, type DcrLine } from './dcr-serials';

// The DCR serial check (PRD PRJ-02): under a scheme that requires DCR, every solar module line is
// a DCR item with its ALMM reference, tracked by serial, and every serial carries its certificate
// number. The SQL rule (`app.dcr_serial_check()`) answers the same cases in
// packages/domain/tests/commands/dcr-loan-gates.test.ts.

const ITEM = '01990000-0000-7000-8000-0000000000a1';
const OTHER = '01990000-0000-7000-8000-0000000000a2';
const PUMP = '01990000-0000-7000-8000-0000000000a3';
const S1 = '01990000-0000-7000-8000-0000000000b1';
const S2 = '01990000-0000-7000-8000-0000000000b2';

function moduleLine(overrides: Partial<DcrLine> = {}): DcrLine {
  return {
    itemId: ITEM,
    category: 'solar_module',
    isDcr: true,
    almmRef: 'ALMM-LIST-I-0042',
    serialTracked: true,
    serials: [
      { serialId: S1, serialNo: 'PNL-0001', certificateNo: 'DCR/2026/0007' },
      { serialId: S2, serialNo: 'PNL-0002', certificateNo: 'DCR/2026/0007' },
    ],
    ...overrides,
  };
}

describe('dcrSerialCheck', () => {
  it('passes a DCR line whose every serial carries its certificate number', () => {
    expect(dcrSerialCheck({ scheme: 'pm_surya_ghar', lines: [moduleLine()] })).toEqual({
      required: true,
      problems: [],
    });
  });

  it('refuses an item that is not DCR, and lists none of its serials', () => {
    const result = dcrSerialCheck({
      scheme: 'pm_surya_ghar',
      lines: [
        moduleLine({
          isDcr: false,
          serials: [{ serialId: S1, serialNo: 'PNL-0001', certificateNo: null }],
        }),
      ],
    });
    expect(result.problems).toEqual([
      { reason: 'dcr_module_not_dcr', itemId: ITEM, serialId: null, serialNo: null },
    ]);
  });

  it('refuses an item with no ALMM reference, a blank one included', () => {
    for (const almmRef of [null, '  ']) {
      expect(
        dcrSerialCheck({ scheme: 'pm_kusum', lines: [moduleLine({ almmRef })] }).problems,
      ).toEqual([{ reason: 'dcr_almm_missing', itemId: ITEM, serialId: null, serialNo: null }]);
    }
  });

  it('refuses a module not tracked by serial, since no serial can carry a certificate', () => {
    expect(
      dcrSerialCheck({
        scheme: 'pm_surya_ghar',
        lines: [moduleLine({ serialTracked: false, serials: [] })],
      }).problems,
    ).toEqual([{ reason: 'dcr_module_untracked', itemId: ITEM, serialId: null, serialNo: null }]);
  });

  it('names each serial missing its certificate number', () => {
    const result = dcrSerialCheck({
      scheme: 'pm_surya_ghar',
      lines: [
        moduleLine({
          serials: [
            { serialId: S1, serialNo: 'PNL-0001', certificateNo: 'DCR/2026/0007' },
            { serialId: S2, serialNo: 'PNL-0002', certificateNo: null },
          ],
        }),
      ],
    });
    expect(result.problems).toEqual([
      { reason: 'dcr_certificate_missing', itemId: ITEM, serialId: S2, serialNo: 'PNL-0002' },
    ]);
  });

  it('checks nothing under a scheme that needs no DCR', () => {
    expect(
      dcrSerialCheck({
        scheme: 'none',
        lines: [moduleLine({ isDcr: false, almmRef: null, serialTracked: false, serials: [] })],
      }),
    ).toEqual({ required: false, problems: [] });
  });

  it('follows the schemes it is given', () => {
    expect(
      dcrSerialCheck({ scheme: 'pm_kusum', lines: [], dcrSchemes: ['pm_surya_ghar'] }).required,
    ).toBe(false);
  });

  it('checks every module line of a mixed dispatch and leaves other categories alone', () => {
    const result = dcrSerialCheck({
      scheme: 'pm_surya_ghar',
      lines: [
        moduleLine(),
        {
          itemId: OTHER,
          category: 'solar_module',
          isDcr: true,
          almmRef: null,
          serialTracked: true,
          serials: [{ serialId: S2, serialNo: 'PNL-0100', certificateNo: '' }],
        },
        {
          itemId: PUMP,
          category: 'pump',
          isDcr: false,
          almmRef: null,
          serialTracked: false,
          serials: [],
        },
      ],
    });
    expect(result).toEqual({
      required: true,
      problems: [
        { reason: 'dcr_almm_missing', itemId: OTHER, serialId: null, serialNo: null },
        { reason: 'dcr_certificate_missing', itemId: OTHER, serialId: S2, serialNo: 'PNL-0100' },
      ],
    });
  });
});
