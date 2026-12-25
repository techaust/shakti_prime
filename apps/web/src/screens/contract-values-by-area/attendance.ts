import type {
  AttendanceDayMark,
  AttendanceDayStatus,
  AttendanceEventType,
  AttendanceSiteKind,
  CheckInReviewDecision,
  RegularisationState,
} from '@shakti/contracts';

// Attendance: the contract values browser code reads (see `contract-values.ts`).

// F4 attendance and expense capture
/** A check-in's types: at the office or hub, or at a visit's site. */
export const ATTENDANCE_EVENT_TYPES = [
  'office_in',
  'office_out',
  'site_in',
  'site_out',
] as const satisfies readonly AttendanceEventType[];

/** The kinds of place people check in at. */
export const ATTENDANCE_SITE_KINDS = [
  'office',
  'hub',
] as const satisfies readonly AttendanceSiteKind[];

// HR2 attendance review and regularisation
/** The states of a request to correct a day, in the order the machine moves through them. */
export const REGULARISATION_STATES = [
  'requested',
  'approved',
  'rejected',
  'cancelled',
] as const satisfies readonly RegularisationState[];

/** A decision on a check-in under review. */
export const CHECK_IN_REVIEW_DECISIONS = [
  'accepted',
  'rejected',
] as const satisfies readonly CheckInReviewDecision[];

/** A day's status, the first that applies. */
export const ATTENDANCE_DAY_STATUSES = [
  'not_due',
  'on_leave',
  'holiday',
  'weekly_off',
  'waiting_review',
  'absent',
  'half_day',
  'late',
  'present',
] as const satisfies readonly AttendanceDayStatus[];

/** What is marked beside a day's status. */
export const ATTENDANCE_DAY_MARKS = [
  'late',
  'no_check_out',
  'regularised',
  'outside_geofence',
  'worked_on_day_off',
  'no_place',
  'no_job_site',
] as const satisfies readonly AttendanceDayMark[];

/** The shortest and longest reason or note (`ATTENDANCE_NOTE_MIN`, `ATTENDANCE_NOTE_MAX`). */
export const ATTENDANCE_NOTE_MIN = 3;

export const ATTENDANCE_NOTE_MAX = 300;

/** The most check-ins one review decides (`CHECK_IN_REVIEW_MAX`). */
export const CHECK_IN_REVIEW_MAX = 100;
