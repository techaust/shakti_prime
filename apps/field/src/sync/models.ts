import { Model } from '@nozbe/watermelondb';
import { SYNC_TABLES } from './schema';

/** The purposes of the photos the app takes: F4's two and F3's field photos. */
export type PhotoPurpose =
  | 'attendance_selfie'
  | 'expense_receipt'
  | 'survey_photo'
  | 'qc_photo'
  | 'arrival_photo'
  | 'signature';

/**
 * The store's models, without decorators: each reads its raw columns, so the record the server
 * sent is handed to the screens as it came, already checked against its contract.
 */
abstract class SyncedRecord extends Model {
  get record(): Record<string, unknown> {
    return JSON.parse(String(this._getRaw('record'))) as Record<string, unknown>;
  }

  get changedAt(): string {
    return String(this._getRaw('changed_at'));
  }
}

export class ProjectModel extends SyncedRecord {
  static override table = SYNC_TABLES.projects;
}

export class MilestoneModel extends SyncedRecord {
  static override table = SYNC_TABLES.projectMilestones;
}

export class SiteModel extends SyncedRecord {
  static override table = SYNC_TABLES.customerSites;
}

export class ReferenceModel extends SyncedRecord {
  static override table = SYNC_TABLES.reference;
}

// F4 attendance and expense capture.
export class AttendanceSiteModel extends SyncedRecord {
  static override table = SYNC_TABLES.attendanceSites;
}

/** One of the person's own check-ins, as the office recorded it. */
export class AttendanceEventModel extends SyncedRecord {
  static override table = SYNC_TABLES.attendanceEvents;
}

export class ExpenseClaimModel extends SyncedRecord {
  static override table = SYNC_TABLES.expenseClaims;
}

// F3 field jobs in the app.
export class ScheduleSlotModel extends SyncedRecord {
  static override table = SYNC_TABLES.scheduleSlots;
}

export class ChecklistModel extends SyncedRecord {
  static override table = SYNC_TABLES.checklists;
}

export class QcInspectionModel extends SyncedRecord {
  static override table = SYNC_TABLES.qcInspections;
}

export class SurveyModel extends SyncedRecord {
  static override table = SYNC_TABLES.surveys;
}

export class SurveyPhotoModel extends SyncedRecord {
  static override table = SYNC_TABLES.surveyPhotos;
}

export class MaterialIssueModel extends SyncedRecord {
  static override table = SYNC_TABLES.materialIssues;
}

/** F3: a customer's signature taken on this phone, with the photo that holds it. */
export class SignatureModel extends Model {
  static override table = SYNC_TABLES.signatures;

  get owner(): string {
    return String(this._getRaw('owner'));
  }
  get projectId(): string {
    return String(this._getRaw('project_id'));
  }
  get signerName(): string {
    return String(this._getRaw('signer_name'));
  }
  get photoId(): string {
    return String(this._getRaw('photo_id'));
  }
  get recordedAt(): string {
    return String(this._getRaw('recorded_at'));
  }
}

/** A photo taken on the phone, kept with its place and time until the office has it. */
export class PhotoModel extends Model {
  static override table = SYNC_TABLES.photos;

  get owner(): string {
    return String(this._getRaw('owner'));
  }
  get purpose(): PhotoPurpose {
    return this._getRaw('purpose') as PhotoPurpose;
  }
  get entityId(): number {
    return Number(this._getRaw('entity_id'));
  }
  get uri(): string {
    return String(this._getRaw('uri'));
  }
  get name(): string {
    return String(this._getRaw('name'));
  }
  get contentType(): string {
    return String(this._getRaw('content_type'));
  }
  get size(): number {
    return Number(this._getRaw('size'));
  }
  get sha256(): string {
    return String(this._getRaw('sha256'));
  }
  get takenAt(): string {
    return String(this._getRaw('taken_at'));
  }
  /** F3: where the photo was taken, as the phone read it; null with no position. */
  get position(): { lat: number; lng: number; accuracyM: number | null } | null {
    const lat = this._getRaw('lat');
    const lng = this._getRaw('lng');
    const accuracy = this._getRaw('accuracy_m');
    return typeof lat === 'number' && typeof lng === 'number'
      ? { lat, lng, accuracyM: typeof accuracy === 'number' ? accuracy : null }
      : null;
  }
  /** The office's file id as `/files/presign` answered it, before the upload is complete. */
  get uploadFileId(): string | null {
    const value = this._getRaw('upload_file_id');
    return typeof value === 'string' && value !== '' ? value : null;
  }
  /** The bytes reached the store under `uploadFileId`; they are never sent again. */
  get sent(): boolean {
    return this._getRaw('sent') === true;
  }
  /** The photo's own key for `/files/:id/complete`. */
  get completeKey(): string {
    return String(this._getRaw('complete_key'));
  }
  /** The office's file id once uploaded, or null while it waits. */
  get fileId(): string | null {
    const value = this._getRaw('file_id');
    return typeof value === 'string' && value !== '' ? value : null;
  }
  /** F5: the key `/files/presign` is called with: the photo's own id until a new file is begun. */
  get uploadKey(): string {
    const value = this._getRaw('upload_key');
    return typeof value === 'string' && value !== '' ? value : this.id;
  }
  /** F5: when the address the last presign answered ends, in milliseconds; null before one. */
  get expiresAt(): number | null {
    const value = this._getRaw('expires_at');
    return typeof value === 'number' ? value : null;
  }
  /** F5: the tries that failed since the last one that went through. */
  get tries(): number {
    const value = this._getRaw('tries');
    return typeof value === 'number' ? value : 0;
  }
  /** F5: when the next try may start, in milliseconds; null when it may start now. */
  get nextTryAt(): number | null {
    const value = this._getRaw('next_try_at');
    return typeof value === 'number' ? value : null;
  }
  /** F5: when the phone began the file under the upload key, in milliseconds; null if unknown. */
  get beganAt(): number | null {
    const value = this._getRaw('began_at');
    return typeof value === 'number' ? value : null;
  }
  /** F5: why the last try stopped, or null. */
  get lastReason(): string | null {
    const value = this._getRaw('last_reason');
    return typeof value === 'string' && value !== '' ? value : null;
  }
}

/**
 * Waiting to be sent; for the person's choice; refused; or `sent`: the office has it, and it stands
 * for the office's own record of it until a pull has brought that.
 */
export type OutboxStatus = 'pending' | 'conflict' | 'rejected' | 'sent';

/** A command made offline, waiting to be sent or for the person's choice. */
export class OutboxModel extends Model {
  static override table = SYNC_TABLES.outbox;

  get seq(): number {
    return Number(this._getRaw('seq'));
  }
  /** Who made it: the email signed in at the time. */
  get owner(): string {
    return String(this._getRaw('owner'));
  }
  get recordId(): string {
    return String(this._getRaw('record_id'));
  }
  /** The sync collection of the record the command touches. */
  get syncCollection(): string {
    return String(this._getRaw('collection'));
  }
  get name(): string {
    return String(this._getRaw('name'));
  }
  get input(): Record<string, unknown> {
    return JSON.parse(String(this._getRaw('input'))) as Record<string, unknown>;
  }
  get idempotencyKey(): string {
    return String(this._getRaw('idempotency_key'));
  }
  get clientTime(): string {
    return String(this._getRaw('client_time'));
  }
  get status(): OutboxStatus {
    return this._getRaw('status') as OutboxStatus;
  }
  get reason(): string | null {
    const value = this._getRaw('reason');
    return typeof value === 'string' && value !== '' ? value : null;
  }
  /**
   * The record as the server holds it, sent with a conflict; null when it is gone. On a change of a
   * claim not sent yet, what the office's claim held when the person began it (`NewCommand.from`).
   */
  get server(): Record<string, unknown> | null {
    const value = this._getRaw('server');
    return typeof value === 'string' && value !== ''
      ? (JSON.parse(value) as Record<string, unknown> | null)
      : null;
  }
  /** The fields of an edit the server kept as it has them, shown first on the Conflicts screen. */
  get kept(): string[] {
    const value = this._getRaw('kept');
    if (typeof value !== 'string' || value === '') return [];
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((f): f is string => typeof f === 'string') : [];
  }
  get attempts(): number {
    return Number(this._getRaw('attempts'));
  }
  /** The local ids of the photos the command names, which it waits for (F4). */
  get photos(): string[] {
    const value = this._getRaw('photos');
    if (typeof value !== 'string' || value === '') return [];
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === 'string') : [];
  }
  /**
   * F3: the record the command belongs to (a survey photo's survey), whose later commands wait
   * while this one is in the outbox; null for most commands.
   */
  get parentId(): string | null {
    const value = this._getRaw('parent_id');
    return typeof value === 'string' && value !== '' ? value : null;
  }
}

export const MODEL_CLASSES = [
  ProjectModel,
  MilestoneModel,
  SiteModel,
  ReferenceModel,
  OutboxModel,
  AttendanceSiteModel,
  AttendanceEventModel,
  ExpenseClaimModel,
  PhotoModel,
  // F3 field jobs in the app.
  ScheduleSlotModel,
  ChecklistModel,
  QcInspectionModel,
  SurveyModel,
  SurveyPhotoModel,
  MaterialIssueModel,
  SignatureModel,
];
