import { describe, expect, it } from 'vitest';
import { checkInReviewCause, distanceMetres, measureCheckIn } from './geofence';

// A hub in Bikaner and a point about 150 metres north of it (0.00135 degrees of latitude).
const hub = { id: 'hub', lat: 28.0229, lng: 73.3119, radiusM: 200 };
const north150 = { lat: 28.02425, lng: 73.3119 };

describe('distanceMetres', () => {
  it('is zero at the same point and symmetric', () => {
    expect(distanceMetres(hub, hub)).toBe(0);
    expect(distanceMetres(hub, north150)).toBeCloseTo(distanceMetres(north150, hub), 6);
  });

  it('measures a degree of latitude as about 111 km', () => {
    const metres = distanceMetres({ lat: 28, lng: 73 }, { lat: 29, lng: 73 });
    expect(metres).toBeGreaterThan(111_000);
    expect(metres).toBeLessThan(111_400);
  });

  it('measures 150 metres north of the hub', () => {
    expect(Math.round(distanceMetres(hub, north150))).toBe(150);
  });
});

describe('measureCheckIn', () => {
  it('is within the geofence and needs no review inside the radius with a good fix', () => {
    expect(measureCheckIn({ ...north150, accuracyM: 12 }, [hub])).toEqual({
      placeId: 'hub',
      distanceM: 150,
      withinGeofence: true,
      needsReview: false,
    });
  });

  it('records a check-in outside the radius with its distance, marked for review', () => {
    const far = { lat: 28.0329, lng: 73.3119, accuracyM: 10 };
    const outcome = measureCheckIn(far, [hub]);
    expect(outcome.withinGeofence).toBe(false);
    expect(outcome.needsReview).toBe(true);
    expect(outcome.distanceM).toBe(1112);
  });

  it('marks a fix less precise than the geofence for review, even inside it', () => {
    const outcome = measureCheckIn({ ...north150, accuracyM: 250 }, [hub]);
    expect(outcome.withinGeofence).toBe(true);
    expect(outcome.needsReview).toBe(true);
  });

  it('measures from the nearest place, by that place’s own radius', () => {
    const office = { id: 'office', lat: 28.0329, lng: 73.3119, radiusM: 50 };
    const near = { lat: 28.033, lng: 73.3119, accuracyM: 5 };
    expect(measureCheckIn(near, [hub, office])).toMatchObject({
      placeId: 'office',
      withinGeofence: true,
      needsReview: false,
    });
  });

  it('marks a check-in for review with no place to measure from', () => {
    expect(measureCheckIn({ ...north150, accuracyM: 5 }, [])).toEqual({
      placeId: null,
      distanceM: null,
      withinGeofence: false,
      needsReview: true,
    });
  });

  it('measures nothing with no position, and marks the check-in for review', () => {
    expect(measureCheckIn(undefined, [hub])).toEqual({
      placeId: null,
      distanceM: null,
      withinGeofence: false,
      needsReview: true,
    });
  });
});

describe('checkInReviewCause', () => {
  const at = (accuracyM: number, place = north150, places = [hub], clockAhead = false) => {
    const m = measureCheckIn({ ...place, accuracyM }, places);
    return {
      placed: true,
      noJobSite: false,
      distanceM: m.distanceM,
      withinGeofence: m.withinGeofence,
      precise: accuracyM <= hub.radiusM,
      clockAhead,
    };
  };

  it('says what measureCheckIn found, before the phone’s clock', () => {
    const far = { lat: 28.1229, lng: 73.3119 };
    expect(checkInReviewCause(at(10, far, [hub], true))).toBe('outside');
    expect(checkInReviewCause(at(10, far, []))).toBe('nothing_to_measure');
    expect(checkInReviewCause(at(900))).toBe('imprecise');
    expect(checkInReviewCause(at(10, north150, [hub], true))).toBe('clock_ahead');
    expect(checkInReviewCause({ ...at(10, far, []), placed: false })).toBe('no_place');
  });

  it('never blames the phone for a job with no site, or for a visit that does not fit', () => {
    expect(checkInReviewCause({ ...at(10, north150, []), noJobSite: true })).toBe('no_job_site');
    expect(checkInReviewCause(at(10))).toBe('time_or_site');
  });
});
