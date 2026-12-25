import type { PermissionKey, Scope } from '@shakti/contracts';
import type { z } from 'zod';
import type { CommandContext } from './context';

/** A permission at the narrowest scope that satisfies it. */
export interface Requirement {
  permission: PermissionKey;
  minScope: Scope;
  /**
   * This requirement is a person's work: the guard refuses an agent, a voice session and a system
   * principal whatever they hold, as `Command.peopleOnly` does (`people_only`). Honoured for a
   * permission by input and in `alsoRequires` (J6: a quality check's photo, which an agent holding
   * `projects.write` would otherwise pass).
   */
  peopleOnly?: true;
}

/**
 * Any one of several requirements (RP1b: the incentive statements' `hr.incentive.read` or
 * `hr.incentive.manage` for every company). The guard passes when one holds, and otherwise
 * refuses as the first one refuses.
 */
export interface AnyOfRequirement {
  anyOf: readonly [Requirement, ...Requirement[]];
}

/**
 * The permission of a command that serves several kinds of record, named by its input: one upload
 * command for every file purpose, each purpose with its own permission (`files/purposes.ts`).
 * Still a declaration: the guard reads it before the handler runs.
 */
export interface PermissionByInput<I> {
  /** Every permission the input can name, for the agent refusal sweep. */
  keys: readonly PermissionKey[];
  /** What this input needs; null when no request may send it, which the guard refuses. */
  of: (input: I) => Requirement | null;
}

export interface Command<I extends z.ZodType, O extends z.ZodType> {
  /** `module.resource.action`, the name UI, agents, voice and imports call. */
  name: string;
  /** Declared, never checked inline (AGENTS.md §5); by input for a command of several kinds. */
  permission: PermissionKey | PermissionByInput<z.output<I>>;
  /**
   * Narrowest scope that satisfies the guard (a permission by input names its own). Row
   * visibility is then decided by RLS.
   */
  minScope?: Scope;
  /** Further permissions the command needs, each at its own narrowest scope (AUDIT L9). */
  alsoRequires?: readonly Requirement[];
  /**
   * Further permissions the input names, checked by the guard as `alsoRequires` is: a download of
   * several kinds of report, each read with its own data grant. The guard runs before a key is
   * claimed or its answer given back, so a caller without the grant is never answered from a
   * stored call. An entry may be any one of several requirements (`AnyOfRequirement`). `keys`
   * lists every permission it can name, for the agent refusal sweep.
   */
  alsoRequiresByInput?: {
    keys: readonly PermissionKey[];
    of: (input: z.output<I>) => readonly (Requirement | AnyOfRequirement)[];
  };
  /**
   * Only people may run it: the guard refuses an agent, a voice session and the system principal
   * (`people_only`) before it checks the permission, whatever they hold (docs/07-security.md §3.3),
   * such as a customer note, a tag of the company or a sizing (ADR 0021).
   */
  peopleOnly?: boolean;
  /**
   * With `peopleOnly`: a person's own voice session may run it as the person too (docs/07-security.md
   * §3.4), as Ask's spoken answers record the person's question. Agents and the system principal
   * are still refused at the guard; every other command for people only refuses a voice session.
   */
  voiceSession?: boolean;
  input: I;
  /** A strict DTO. Anything the handler returns beyond it is an error, never a leak. */
  output: O;
  /** Catalogue reasons for unique or check constraints the handler may race against. */
  constraintReasons?: Readonly<Record<string, string>>;
  /**
   * What the audit row records of the input, when the input itself is too large or carries
   * customer data in shapes the redaction cannot recognise (an import file's rows). Redacted
   * like any other input; left out, the whole parsed input is recorded.
   */
  auditInput?: (input: z.output<I>) => unknown;
  /**
   * Every top-level key the handler's `ctx.audit()` calls record in `before` or `after`, other
   * than ids (`id`, `…Id`, `…Ids`); `[]` when they record none. The Activity log gives each one
   * a name on screen (a test in `apps/web` checks the labels against these lists), and the runner
   * refuses an undeclared key outside production, so a list cannot fall behind its command.
   */
  auditFields: readonly string[];
  /**
   * When the call writes its audit row: `always` (the default), one row for the call even when the
   * handler named no change; `changed`, only rows for what the handler named, so a scheduled scan
   * or batch that found nothing leaves no row (audit 2026-10, DATA-6). Refusals and failures are
   * recorded either way.
   */
  auditWhen?: 'always' | 'changed';
  /**
   * The input fields that hold another long number by design, which the runner never masks as an
   * Aadhaar number (`maskInputIdentity()`, docs/07-security.md §5): dot paths of object keys,
   * arrays passed through (`bankDetails.accountNumber`), each covering everything under it. Every
   * other string of the input keeps only the last four digits of an Aadhaar number typed into it.
   * Each entry carries its reason in a comment, and a registry test refuses a path the input
   * schema does not have.
   */
  unmaskedFields?: readonly string[];
  handler: (ctx: CommandContext, input: z.output<I>) => Promise<z.input<O>>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- registry of heterogeneous commands
export type AnyCommand = Command<z.ZodType<any>, z.ZodType<any>>;

/**
 * What the registry holds each of its commands to: a whole command, its schemas by zod's core type.
 * Held to `z.ZodType`, every method of a thousand schemas is compared, some 200 MB of the
 * compiler's memory in each workspace that reads the registry (docs/09-testing.md §7).
 */
export type RegisteredCommand = Omit<AnyCommand, 'input' | 'output'> &
  Record<'input' | 'output', z.core.$ZodType>;

/**
 * A command, frozen: nothing can swap its handler, permission or audit fields after it is defined,
 * so the object the registry holds is the one `executeCommand()` runs (audit ARCH-1).
 */
export function defineCommand<I extends z.ZodType, O extends z.ZodType>(
  command: Command<I, O>,
): Command<I, O> {
  return Object.freeze(command);
}
