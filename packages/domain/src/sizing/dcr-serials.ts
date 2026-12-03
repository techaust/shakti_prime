import type { DcrSerialReason, ItemCategory, SubsidyScheme } from '@shakti/contracts';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

/** One serial of a module line, with its DCR certificate number (`serials.dcr_certificate_no`). */
export interface DcrSerial {
  readonly serialId: string;
  readonly serialNo: string;
  readonly certificateNo: string | null;
}

/** One item's line of a dispatch or a project, with the item's facts and the serials it carries. */
export interface DcrLine {
  readonly itemId: string;
  readonly category: ItemCategory;
  /** `items.is_dcr`. */
  readonly isDcr: boolean;
  /** `items.almm_ref`. */
  readonly almmRef: string | null;
  /** `items.is_serial_tracked`. */
  readonly serialTracked: boolean;
  readonly serials: readonly DcrSerial[];
}

export interface DcrSerialCheckInput {
  readonly scheme: SubsidyScheme;
  readonly lines: readonly DcrLine[];
  /** Schemes that require DCR modules (`WORKSHOP_DEFAULTS.sizing.dcrSchemes`). */
  readonly dcrSchemes?: readonly SubsidyScheme[];
}

/** A problem of a line (no serial) or of one of its serials. */
export interface DcrSerialProblem {
  readonly reason: DcrSerialReason;
  readonly itemId: string;
  readonly serialId: string | null;
  readonly serialNo: string | null;
}

export interface DcrSerialCheckResult {
  /** The scheme requires DCR modules, so the serials are checked. */
  readonly required: boolean;
  readonly problems: readonly DcrSerialProblem[];
}

function blank(value: string | null): boolean {
  return value === null || value.trim().length === 0;
}

/**
 * The DCR serial check of a dispatch or a project (PRD PRJ-02, BLUEPRINT §8.3), the rule the
 * definers `app.dispatch_dcr_problems()`, `app.project_dcr_problems()` and `app.dispatch_gate()`
 * apply in SQL (`app.dcr_serial_check()`). Under a scheme that requires DCR, every solar module
 * line must be a DCR item (`dcr_module_not_dcr`) with an ALMM reference (`dcr_almm_missing`),
 * tracked by serial (`dcr_module_untracked`), and every serial of a DCR item must carry its
 * certificate number (`dcr_certificate_missing`). A serial of an item that is not DCR is not
 * listed: no number can be recorded on it, and its line is refused already. Lines of other
 * categories are not checked; a scheme that does not require DCR checks nothing.
 */
export function dcrSerialCheck({
  scheme,
  lines,
  dcrSchemes = WORKSHOP_DEFAULTS.sizing.dcrSchemes,
}: DcrSerialCheckInput): DcrSerialCheckResult {
  const required = dcrSchemes.includes(scheme);
  if (!required) return { required, problems: [] };
  const problems: DcrSerialProblem[] = [];
  for (const line of lines) {
    if (line.category !== 'solar_module') continue;
    const item = (reason: DcrSerialReason): DcrSerialProblem => ({
      reason,
      itemId: line.itemId,
      serialId: null,
      serialNo: null,
    });
    if (!line.isDcr) problems.push(item('dcr_module_not_dcr'));
    if (blank(line.almmRef)) problems.push(item('dcr_almm_missing'));
    if (!line.serialTracked) problems.push(item('dcr_module_untracked'));
    if (!line.isDcr) continue;
    for (const serial of line.serials) {
      if (blank(serial.certificateNo)) {
        problems.push({
          reason: 'dcr_certificate_missing',
          itemId: line.itemId,
          serialId: serial.serialId,
          serialNo: serial.serialNo,
        });
      }
    }
  }
  return { required, problems };
}
