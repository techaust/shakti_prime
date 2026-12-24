'use client';

import type { ReorderRuleRowDto } from '@shakti/contracts';
import { Button, Field, Input, Select, toast, useFocusTargets } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, type SyntheticEvent } from 'react';
import { listReorderRules, removeReorderRule, setReorderRule } from '../../actions/purchase-orders';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { ConfirmDialog } from './confirm-dialog';

/** A stored quantity as people read it: `5.000` is `5`. */
const plain = (qty: string) => (qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty);

/**
 * Reorder rules on an item's stock card (docs/03-roadmap-appendix/phase3.md §7.2): per hub, the
 * level below which the reorder job drafts a purchase order of the quantity, from the item's
 * preferred vendor and with no rate. Set and removed with `procurement.po.write`; Remove asks first.
 */
export function ReorderRules({
  entityId,
  itemId,
  unit,
  hubs,
  initial,
  canWrite,
}: {
  entityId: number;
  itemId: string;
  /** The item's stock unit, as words. */
  unit: string;
  hubs: readonly { id: string; name: string }[];
  initial: ReorderRuleRowDto[];
  canWrite: boolean;
}) {
  const t = useTranslations('inventory.reorderRules');
  const [rules, setRules] = useState(initial);
  const save = useCommand(setReorderRule);
  const reload = useQuery<ReorderRuleRowDto[]>();
  const failure = save.failure ?? reload.failure;
  const [removing, setRemoving] = useState<ReorderRuleRowDto | undefined>();
  // Named by its rule, so one rule's failed removal is neither shown nor sent again for another.
  const remove = useCommand(removeReorderRule, removing?.id);
  const removeButtons = useFocusTargets<string>();
  const heading = useRef<HTMLHeadingElement>(null);

  function refresh() {
    reload.load(() => listReorderRules({ entityId, itemId }), setRules);
  }

  /** Takes the rule off the list at once, so the keyboard goes to a rule that is still there. */
  function confirmRemove(rule: ReorderRuleRowDto) {
    remove.run({ ruleId: rule.id }, () => {
      toast.success(t('removed'));
      setRules((current) => current.filter((r) => r.id !== rule.id));
      setRemoving(undefined);
      refresh();
    });
  }

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    save.run(
      {
        entityId,
        itemId,
        warehouseId: formText(data, 'warehouseId'),
        reorderLevel: formText(data, 'reorderLevel'),
        reorderQty: formText(data, 'reorderQty'),
      },
      () => {
        toast.success(t('saved'));
        refresh();
      },
    );
  }

  return (
    <section aria-labelledby="reorder-rules" className="flex flex-col gap-3">
      <h2 id="reorder-rules" ref={heading} tabIndex={-1} className="text-h3">
        {t('title')}
      </h2>
      <p className="text-text-muted text-body-dense">{t('intro')}</p>
      {rules.length === 0 ? (
        <p className="text-text-muted text-body-dense">{t('none')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="border-border flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
            >
              <span>
                {t('rule', {
                  hub: rule.hubName,
                  level: plain(rule.reorderLevel),
                  qty: plain(rule.reorderQty),
                  unit,
                })}
              </span>
              {canWrite ? (
                <Button
                  ref={removeButtons.ref(rule.id)}
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setRemoving(rule);
                  }}
                  aria-label={t('removeLabel', { hub: rule.hubName })}
                >
                  {t('remove')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="rule-hub" label={t('hub')}>
              <Select name="warehouseId" defaultValue={hubs[0]?.id ?? ''}>
                {hubs.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="rule-level" label={t('level', { unit })}>
              <Input name="reorderLevel" inputMode="decimal" required />
            </Field>
            <Field id="rule-qty" label={t('qty', { unit })}>
              <Input name="reorderQty" inputMode="decimal" required />
            </Field>
          </div>
          <div>
            <Button type="submit" pending={save.pending}>
              {t('save')}
            </Button>
          </div>
        </form>
      ) : null}
      {failure === undefined ? null : <FailureMessage failure={failure} />}
      {removing === undefined ? null : (
        <ConfirmDialog
          title={t('removeTitle')}
          intro={t('removeIntro', { hub: removing.hubName })}
          confirm={t('removeConfirm')}
          danger
          pending={remove.pending}
          failure={remove.failure}
          returnFocusTo={() => [
            removeButtons.get(removing.id),
            ...rules.map((r) => removeButtons.get(r.id)),
            heading.current,
          ]}
          onConfirm={() => {
            confirmRemove(removing);
          }}
          onClose={() => {
            setRemoving(undefined);
          }}
        />
      )}
    </section>
  );
}
