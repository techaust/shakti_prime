/** A number's quality as Integration Health shows it, the alert reads it and the sends obey it. */
export type QualityRating = 'green' | 'red' | 'unknown';

/**
 * What a `phone_number_quality_update` of Meta says of a number's quality. Only two of its events
 * name a rating: `FLAGGED` is Low (red), and `UNFLAGGED` is better than Low (green). The others say
 * nothing of it: `DOWNGRADE` and `UPGRADE` report the messaging limit lowered or raised (a limit is
 * lowered when a Low rating does not improve), `THROUGHPUT_UPGRADE` the speed, `ONBOARDING` that
 * the number is being set up.
 */
export function qualityRating(event: string | null): QualityRating {
  switch (event?.toUpperCase()) {
    case 'FLAGGED':
      return 'red';
    case 'UNFLAGGED':
      return 'green';
    default:
      return 'unknown';
  }
}
