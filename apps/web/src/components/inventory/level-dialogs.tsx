'use client';

import type { ReorderRuleRowDto, StockItemDto } from '@shakti/contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  Input,
  Select,
  toast,
  type ReturnFocusTo,
} from '@shakti/ui';
import { Question } from '@shakti/ui/question';
import { useTranslations } from 'next-intl';
import { useState, type SyntheticEvent } from 'react';
import { removeReorderRule, setReorderRule } from '../../actions/purchase-orders';
import { formatQty, quantityFromTyped } from '../../screens/inventory';
import { useCatalogueText } from '../catalogue/use-spec-text';
import { useFieldFailure } from '../screens/failure';
import { FailureWords, SaveFailure } from '../screens/save-failure';
import { formText } from '../screens/form-data';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import type { HubChoice } from './stock-dialogs';

interface LevelProps {
  returnFocusTo: ReturnFocusTo;
  onClose: () => void;
  onSaved: () => void;
}

/**
 * The reorder level of an item at a hub (docs/03-roadmap-appendix/phase3.md §7.2): below it the
 * reorder job drafts a purchase order of the quantity, from the item's preferred vendor and with
 * no rate. It opens on what the hub chosen has now.
 */
export function LevelDialog({
  entityId,
  item,
  hubs,
  rules,
  returnFocusTo,
  onClose,
  onSaved,
}: LevelProps & {
  entityId: number;
  item: StockItemDto;
  hubs: readonly HubChoice[];
  rules: readonly ReorderRuleRowDto[];
}) {
  const t = useTranslations('inventory.level');
  const common = useTranslations('common');
  const catalogue = useCatalogueText();
  const commaWords = useCommaWords();
  const [hubId, setHubId] = useState(rules[0]?.warehouseId ?? hubs[0]?.id ?? '');
  const rule = rules.find((r) => r.warehouseId === hubId);
  const { run, pending, failure } = useCommand(setReorderRule);
  const { fieldError, formFailure } = useFieldFailure(failure, ['reorderLevel', 'reorderQty']);
  const [problem, setProblem] = useState<{ of: 'level' | 'qty'; words: string } | undefined>();
  const unit = catalogue.unit(item.unit);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const level = formText(data, 'reorderLevel');
    const qty = formText(data, 'reorderQty');
    const reorderLevel = quantityFromTyped(level);
    const reorderQty = quantityFromTyped(qty);
    if (reorderLevel === undefined) {
      setProblem({ of: 'level', words: commaWords(level) ?? t('qtyInvalid') });
      return;
    }
    if (reorderQty === undefined) {
      setProblem({ of: 'qty', words: commaWords(qty) ?? t('qtyInvalid') });
      return;
    }
    setProblem(undefined);
    run({ entityId, itemId: item.id, warehouseId: hubId, reorderLevel, reorderQty }, () => {
      toast.success(t('saved'));
      onSaved();
    });
  }

  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{t('title', { name: item.name })}</DialogTitle>
            <DialogDescription>{t('intro')}</DialogDescription>
          </DialogHeader>
          <Field id="level-hub" label={t('hub')}>
            <Select
              value={hubId}
              onChange={(e) => {
                setHubId(e.currentTarget.value);
              }}
            >
              {hubs.map((hub) => (
                <option key={hub.id} value={hub.id}>
                  {hub.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="level-level"
            label={t('level', { unit })}
            helper={t('levelHelper')}
            error={problem?.of === 'level' ? problem.words : fieldError('reorderLevel')}
          >
            <Input
              key={`level-${hubId}`}
              name="reorderLevel"
              inputMode="decimal"
              autoComplete="off"
              defaultValue={rule === undefined ? '' : formatQty(rule.reorderLevel)}
            />
          </Field>
          <Field
            id="level-qty"
            label={t('qty', { unit })}
            helper={t('qtyHelper')}
            error={problem?.of === 'qty' ? problem.words : fieldError('reorderQty')}
          >
            <Input
              key={`qty-${hubId}`}
              name="reorderQty"
              inputMode="decimal"
              autoComplete="off"
              defaultValue={rule === undefined ? '' : formatQty(rule.reorderQty)}
            />
          </Field>
          <SaveFailure failure={formFailure} />
          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              {common('notNow')}
            </Button>
            <Button type="submit" pending={pending}>
              {t('save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Removing a hub's reorder level, which asks first. */
export function RemoveLevelQuestion({
  rule,
  returnFocusTo,
  onClose,
  onSaved,
}: LevelProps & { rule: ReorderRuleRowDto }) {
  const t = useTranslations('inventory.level');
  const { run, pending, failure } = useCommand(removeReorderRule);
  return (
    <Question
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('removeTitle', { hub: rule.hubName })}
      detail={t('removeIntro', { hub: rule.hubName })}
      confirmLabel={t('removeConfirm')}
      keepLabel={t('keep')}
      serious
      pending={pending}
      {...(failure === undefined ? {} : { error: <FailureWords failure={failure} /> })}
      failed={t('questionFailed')}
      returnFocusTo={returnFocusTo}
      onConfirm={() => {
        run({ ruleId: rule.id }, () => {
          toast.success(t('removed'));
          onSaved();
        });
      }}
    />
  );
}
