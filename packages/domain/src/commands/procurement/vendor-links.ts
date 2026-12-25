import {
  DomainError,
  ItemLinkAsRead,
  ItemVendorAsRead,
  ItemVendorSetDto,
  newId,
  SetItemVendorInput,
  SetVendorContactsInput,
  VendorContactsAsRead,
  VendorContactsDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { z } from 'zod';
import { assertAsRead, lastChangeOf, type ChangedBy } from '../../command/as-read';
import { lockSetting } from '../../command/changed-meanwhile';
import { defineCommand } from '../../command/define-command';
import {
  readContacts,
  readItemLinks,
  readPreferredVendor,
} from '../../queries/procurement/vendor-read';
import { eventEntity } from '../catalogue/shared';
import { lockVendor } from './vendors';

/**
 * `procurement.vendor.contact.set`: a vendor's people as a set, in the order sent. The audit row
 * names the people and their roles only, never a phone number or an email. The set is replaced as a
 * whole, so the form sends the people it opened with (`seen`).
 */
export const setVendorContacts = defineCommand({
  name: 'procurement.vendor.contact.set',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SetVendorContactsInput,
  output: VendorContactsDto,
  auditFields: ['vendorContacts'],
  // Without `seen`, which holds the phone numbers and email addresses the form opened with.
  auditInput: (input) => ({ ...input, seen: undefined }),
  async handler(ctx, input) {
    // The vendor row is the set's lock: two saves of the same sheet run one after the other.
    await lockVendor(ctx, input.vendorId);
    const before = await readContacts(ctx.tx, input.vendorId);
    if (input.seen !== undefined) {
      const vc = schema.vendorContacts;
      const rows = await ctx.tx.select().from(vc).where(eq(vc.vendorId, input.vendorId));
      await assertAsRead(ctx, {
        seen: input.seen,
        now: { contacts: before },
        dto: VendorContactsAsRead,
        // Every save writes them all; a list emptied since has no row to say by whom.
        by: lastChangeOf(rows),
      });
    }
    await ctx.tx
      .delete(schema.vendorContacts)
      .where(eq(schema.vendorContacts.vendorId, input.vendorId));
    // Who stays under the same name and address keeps the id, so an order's page that lists them can
    // still send to them; under another address they are somebody new to it.
    const left = [...before];
    const keptId = (name: string, email: string | null) => {
      const at = left.findIndex((c) => c.name === name && c.email === email);
      return at === -1 ? undefined : left.splice(at, 1)[0]?.id;
    };
    if (input.contacts.length > 0) {
      await ctx.tx.insert(schema.vendorContacts).values(
        input.contacts.map((c, index) => ({
          id: keptId(c.name, c.email ?? null) ?? newId(),
          vendorId: input.vendorId,
          name: c.name,
          role: c.role ?? null,
          phoneE164: c.phone ?? null,
          email: c.email ?? null,
          position: index + 1,
          createdBy: ctx.principal.id,
        })),
      );
    }
    const after = await readContacts(ctx.tx, input.vendorId);
    const named = (list: typeof after) =>
      list.map((c) => (c.role === null ? c.name : `${c.name} (${c.role})`));
    ctx.audit({
      aggregateType: 'vendor',
      aggregateId: input.vendorId,
      entityId: null,
      before: { vendorContacts: named(before) },
      after: { vendorContacts: named(after) },
    });
    ctx.emit({
      type: 'procurement.vendor.updated',
      entityId: eventEntity(ctx),
      aggregateType: 'vendor',
      aggregateId: input.vendorId,
      payload: { part: 'contacts' },
    });
    return { vendorId: input.vendorId, contacts: after };
  },
});

type ItemLinkRow = typeof schema.itemVendors.$inferSelect;

/**
 * Who changed what the page showed of a vendor and an item: the link itself and, for a press that
 * marks, the links that had the mark and have it now. Nobody where one of those is gone, since a
 * link taken off leaves no row to say by whom.
 */
function linkChangedBy(
  links: readonly ItemLinkRow[],
  existing: ItemLinkRow | undefined,
  { seen, isPreferred }: Pick<z.output<typeof SetItemVendorInput>, 'seen' | 'isPreferred'>,
): ChangedBy {
  if (seen.supplies && existing === undefined) return {};
  const had = 'preferredVendor' in seen ? seen.preferredVendor : null;
  const before = links.find((link) => link.vendorId === had?.id);
  if (isPreferred && had !== null && before === undefined) return {};
  const marked = isPreferred ? [before, links.find((link) => link.isPreferred)] : [];
  return lastChangeOf([existing, ...marked].filter((link) => link !== undefined));
}

/**
 * `procurement.item_vendor.set`: whether an active vendor supplies an item still in the catalogue,
 * the vendor's own code for it and whether it is the item's preferred vendor. Marking one vendor
 * preferred takes the mark from the item's other preferred vendor in the same change. The page
 * sends what it showed of the pair (`seen`), and a press that marks also sends who had the mark
 * (`preferredVendor`): one a colleague gave another vendor meanwhile is not taken from it unseen.
 */
export const setItemVendor = defineCommand({
  name: 'procurement.item_vendor.set',
  permission: 'procurement.po.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SetItemVendorInput,
  output: ItemVendorSetDto,
  auditFields: ['itemSupplied', 'vendorItemCode', 'preferredVendor'],
  // The item's lock puts two people in turn; the database refuses what it would ever let past.
  constraintReasons: {
    item_vendors_one_preferred: 'item_vendor_changed',
    item_vendors_item_vendor_unique: 'item_vendor_changed',
  },
  async handler(ctx, input) {
    await lockVendor(ctx, input.vendorId);
    const [item] = await ctx.tx
      .select({ id: schema.items.id })
      .from(schema.items)
      .where(and(eq(schema.items.id, input.itemId), isNull(schema.items.archivedAt)))
      .limit(1);
    if (!item && input.supplies) {
      throw new DomainError('not_found', `item ${input.itemId} is not in the catalogue`, {
        reason: 'catalogue_item_missing',
      });
    }
    const iv = schema.itemVendors;
    // A save for another vendor of the item takes the preferred mark away, so changes of an item's
    // vendors take turns, a first link too, which has no row to lock yet. The links are locked as
    // well, always in one order, against an import that takes its vendors back.
    await lockSetting(ctx, 'item-vendors', input.itemId);
    await ctx.tx
      .select({ id: iv.id })
      .from(iv)
      .where(eq(iv.itemId, input.itemId))
      .orderBy(iv.id)
      .for('update');
    const links = await ctx.tx.select().from(iv).where(eq(iv.itemId, input.itemId));
    const existing = links.find((link) => link.vendorId === input.vendorId);
    await assertAsRead(ctx, {
      seen: input.seen,
      now: {
        supplies: existing !== undefined,
        vendorItemCode: existing?.vendorItemCode ?? null,
        isPreferred: existing?.isPreferred ?? false,
        preferredVendor: await readPreferredVendor(ctx.tx, input.itemId),
      },
      // Only a press that takes the mark is held to who has it.
      dto: input.isPreferred ? ItemVendorAsRead : ItemLinkAsRead,
      by: linkChangedBy(links, existing, input),
    });
    const audited = (row: typeof existing) =>
      row === undefined
        ? { itemSupplied: false, vendorItemCode: null, preferredVendor: false }
        : {
            itemSupplied: true,
            vendorItemCode: row.vendorItemCode,
            preferredVendor: row.isPreferred,
          };

    if (input.isPreferred) {
      const taken = await ctx.tx
        .update(iv)
        .set({ isPreferred: false, updatedBy: ctx.principal.id })
        .where(
          and(
            eq(iv.itemId, input.itemId),
            eq(iv.isPreferred, true),
            ne(iv.vendorId, input.vendorId),
          ),
        )
        .returning();
      for (const other of taken) {
        ctx.audit({
          aggregateType: 'item_vendor',
          aggregateId: other.id,
          entityId: null,
          before: { vendorId: other.vendorId, itemId: other.itemId, preferredVendor: true },
          after: { vendorId: other.vendorId, itemId: other.itemId, preferredVendor: false },
        });
      }
    }

    let linkId: string | undefined;
    if (!input.supplies) {
      if (existing) await ctx.tx.delete(iv).where(eq(iv.id, existing.id));
    } else if (existing) {
      await ctx.tx
        .update(iv)
        .set({
          vendorItemCode: input.vendorItemCode ?? null,
          isPreferred: input.isPreferred,
          updatedBy: ctx.principal.id,
        })
        .where(eq(iv.id, existing.id));
      linkId = existing.id;
    } else {
      linkId = newId();
      await ctx.tx.insert(iv).values({
        id: linkId,
        itemId: input.itemId,
        vendorId: input.vendorId,
        vendorItemCode: input.vendorItemCode ?? null,
        isPreferred: input.isPreferred,
        createdBy: ctx.principal.id,
      });
    }

    const [link] = await readItemLinks(ctx.tx, input.vendorId, input.itemId);
    ctx.audit({
      aggregateType: 'item_vendor',
      aggregateId: linkId ?? existing?.id ?? input.itemId,
      entityId: null,
      before: { vendorId: input.vendorId, itemId: input.itemId, ...audited(existing) },
      after: {
        vendorId: input.vendorId,
        itemId: input.itemId,
        ...(link === undefined
          ? audited(undefined)
          : {
              itemSupplied: true,
              vendorItemCode: link.vendorItemCode,
              preferredVendor: link.isPreferred,
            }),
      },
    });
    ctx.emit({
      type: 'procurement.vendor.updated',
      entityId: eventEntity(ctx),
      aggregateType: 'vendor',
      aggregateId: input.vendorId,
      payload: { part: 'items', itemId: input.itemId },
    });
    return { vendorId: input.vendorId, itemId: input.itemId, link: link ?? null };
  },
});
