import type { CheckInReviewCause } from '@shakti/contracts';

/**
 * The geofence check of a check-in (docs/03-roadmap-appendix/phase4.md §8.5, PRD HR-01): pure, so
 * the command and its tests share it. A check-in is never refused for where it was; it is marked
 * for review when it is outside the nearest place's radius, when the phone's fix is less precise
 * than that radius, when there is no place to measure from (no office named yet, or a visit's site
 * with no coordinates), or when the phone sent no position (its location was off).
 */

export interface GeoPlace {
  id: string;
  lat: number;
  lng: number;
  radiusM: number;
}

export interface GeofenceOutcome {
  /** The place measured from: the nearest, or null when there is none. */
  placeId: string | null;
  /** Whole metres to that place, rounded; null when there is none. */
  distanceM: number | null;
  withinGeofence: boolean;
  needsReview: boolean;
}

/** The mean radius of the Earth, in metres (IUGG). */
const EARTH_RADIUS_M = 6_371_008.8;

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** The great-circle distance between two points, in metres (the haversine formula). */
export function distanceMetres(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = radians(b.lat - a.lat);
  const dLng = radians(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Measures a check-in at `point`, with the fix's accuracy radius, against the nearest of
 * `places`. Within the geofence means no farther than that place's radius; a fix whose accuracy
 * radius is wider than the geofence cannot show that, so it is marked for review either way. With
 * no `point` nothing is measured, and the check-in names no office.
 */
export function measureCheckIn(
  point: { lat: number; lng: number; accuracyM: number } | undefined,
  places: readonly GeoPlace[],
): GeofenceOutcome {
  const unmeasured = { placeId: null, distanceM: null, withinGeofence: false, needsReview: true };
  if (point === undefined) return unmeasured;
  let nearest: { place: GeoPlace; metres: number } | undefined;
  for (const place of places) {
    const metres = distanceMetres(point, place);
    if (nearest === undefined || metres < nearest.metres) nearest = { place, metres };
  }
  if (nearest === undefined) return unmeasured;
  const distanceM = Math.round(nearest.metres);
  const withinGeofence = distanceM <= nearest.place.radiusM;
  return {
    placeId: nearest.place.id,
    distanceM,
    withinGeofence,
    needsReview: !withinGeofence || point.accuracyM > nearest.place.radiusM,
  };
}

/** What a check-in marked for review carries of why. */
export interface ReviewedCheckIn {
  /** The phone sent where it was. */
  placed: boolean;
  /** At a job whose site was not entered. */
  noJobSite: boolean;
  distanceM: number | null;
  withinGeofence: boolean;
  /** The phone was surer of where it was than the radius asks. */
  precise: boolean;
  /** Its time is later than the office's own clock allows. */
  clockAhead: boolean;
}

/**
 * Why a check-in was marked for review, the first that applies: what `measureCheckIn()` found, or
 * the phone's clock. Inside the radius with a precise fix and no clock ahead, it is a visit whose
 * check-out does not fit its check-in's time, or whose site the phone did not know.
 */
export function checkInReviewCause(c: ReviewedCheckIn): CheckInReviewCause {
  if (!c.placed) return 'no_place';
  if (c.noJobSite) return 'no_job_site';
  if (c.distanceM === null) return 'nothing_to_measure';
  if (!c.withinGeofence) return 'outside';
  if (c.clockAhead) return 'clock_ahead';
  return c.precise ? 'time_or_site' : 'imprecise';
}
