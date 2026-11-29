import { Model } from '@nozbe/watermelondb';
import { SYNC_TABLES } from './schema';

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

export type OutboxStatus = 'pending' | 'conflict' | 'rejected';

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
  /** The record as the server holds it, sent with a conflict; null when it is gone. */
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
}

export const MODEL_CLASSES = [ProjectModel, MilestoneModel, SiteModel, ReferenceModel, OutboxModel];
