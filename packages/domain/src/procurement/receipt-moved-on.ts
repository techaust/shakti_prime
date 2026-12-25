import {
  DomainError,
  IdSchema,
  ReceiptMovedOnDto,
  REVERSIBLE_STOCK_REASONS,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';

// Why a receipt cannot be taken back (docs/runs/phase7/vs-buying.md, N1): the movement of its goods
// that stands in the way, so that whoever keeps the stock knows which one to reverse.

const BY_HAND: ReadonlySet<string> = new Set(REVERSIBLE_STOCK_REASONS);
const DAY_MS = 24 * 60 * 60 * 1000;

/** The movement `app.goods_receipt_unpost()` refused for; undefined for any other failure. */
function movementOf(e: unknown): string | undefined {
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
  if (!(cause instanceof Error)) return undefined;
  const failure = cause as { constraint_name?: unknown; detail?: unknown };
  if (failure.constraint_name !== 'goods_receipt_moved_on') return undefined;
  try {
    const { movementId } = JSON.parse(String(failure.detail)) as { movementId?: unknown };
    const id = IdSchema.safeParse(movementId);
    return id.success ? id.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The refusal with the movement in the way (`details.movedOn`), read as the caller: one who may not
 * read it, as during a count that hides it, is refused without it. Call it once the refused step's
 * savepoint is rolled back.
 */
export async function withMovement(ctx: CommandContext, e: unknown): Promise<unknown> {
  const id = movementOf(e);
  if (id === undefined) return e;
  const [row] = (await ctx.tx.execute(sql`
    select i.name as item, i.unit, m.qty::text as qty, m.reason, m.moved_at as "movedAt",
           f.code as "from", t.code as "to", s.serial_no as "serialNo"
      from stock_movements m
      join items i on i.id = m.item_id
      left join bins f on f.id = m.from_bin_id
      left join bins t on t.id = m.to_bin_id
      left join serials s on s.id = m.serial_id
     where m.id = ${id}`)) as unknown as {
    item: string;
    unit: string;
    qty: string;
    reason: string;
    movedAt: Date | string;
    from: string | null;
    to: string | null;
    serialNo: string | null;
  }[];
  if (row === undefined) return e;
  const movedAt = new Date(row.movedAt);
  const age = ctx.now.getTime() - movedAt.getTime();
  return new DomainError(
    'conflict',
    'goods of the receipt have moved on',
    {
      reason: 'goods_receipt_moved_on',
      movedOn: ReceiptMovedOnDto.parse({
        ...row,
        movedAt: movedAt.toISOString(),
        byHand: BY_HAND.has(row.reason) && age <= WORKSHOP_DEFAULTS.stock.reversalDays * DAY_MS,
      }),
    },
    { cause: e },
  );
}
