import { nextCallingWindowStart } from '../../src/telecom/dial-policy';

/**
 * A time for a call back in `hours` from now, or when calls may next be made where that lies outside
 * the calling hours: a call back is set inside them alone, whatever hour the suites run at.
 */
export const callBackIn = (hours: number): string =>
  nextCallingWindowStart(new Date(Date.now() + hours * 3_600_000)).toISOString();
