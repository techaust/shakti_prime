'use client';

import type { ContractorsDto, CostLineKind } from '@shakti/contracts';
import { Button, Field, Input, Select, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { addCostLine } from '../../actions/project-qc';
import { COST_LINE_KINDS } from '../../screens/contract-values';
import { moneyFromTyped } from '../../screens/typed-money';
import {
  costProblemAfterEdit,
  quantityFromTyped,
  type CostProblem,
} from '../../screens/project-qc';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';
import { useSentCommas } from '../screens/use-sent-commas';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { ActFailure } from './act-failure';
import { toFirstWrong } from './to-first-wrong';

/** A charge on the project; it asks before one half typed is lost. */
export function ChargeForm({
  entityId,
  projectId,
  contractors,
  onDone,
}: {
  entityId: number;
  projectId: string;
  contractors: ContractorsDto['contractors'];
  onDone: () => void;
}) {
  const t = useTranslations('projects.costs');
  const project = useTranslations('projects');
  const router = useRouter();
  const { run, pending, failure } = useCommand(addCostLine);
  const [typed, setTyped] = useState(false);
  const guard = useLeaveGuard(typed && !pending);
  const [kind, setKind] = useState<CostLineKind>('labour');
  const [problem, setProblem] = useState<CostProblem | undefined>();
  const commas = useSentCommas();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const quantity = quantityFromTyped(formText(data, 'quantity'));
    const rate = moneyFromTyped(formText(data, 'rate'));
    commas.keep(e.currentTarget, ['quantity', 'rate']);
    const vendorId = kind === 'contractor' ? formText(data, 'vendorId') : '';
    const note = formText(data, 'note');
    const found: CostProblem | undefined =
      kind === 'contractor' && vendorId === ''
        ? 'contractorMissing'
        : quantity === undefined
          ? 'quantityWrong'
          : rate === undefined || rate === '0.00'
            ? 'rateWrong'
            : undefined;
    setProblem(found);
    if (found !== undefined) {
      toFirstWrong();
      return;
    }
    run(
      {
        entityId,
        projectId,
        kind,
        vendorId: kind === 'contractor' ? vendorId : null,
        quantity,
        rate,
        note: note === '' ? null : note,
      },
      () => {
        setTyped(false);
        toast.success(t('added'));
        onDone();
        router.refresh();
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      onChange={() => {
        setTyped(true);
      }}
      className="max-w-form flex flex-col gap-4"
      aria-label={t('addTitle')}
      noValidate
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="cost-kind" label={t('kind')}>
          <Select
            name="kind"
            value={kind}
            onChange={(e) => {
              setKind(e.currentTarget.value as CostLineKind);
              setProblem((now) => costProblemAfterEdit(now, 'vendorId'));
            }}
          >
            {COST_LINE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(`kinds.${k}`)}
              </option>
            ))}
          </Select>
        </Field>
        {kind === 'contractor' ? (
          <Field
            id="cost-contractor"
            label={t('contractor')}
            helper={contractors.length === 0 ? t('noContractors') : undefined}
            error={problem === 'contractorMissing' ? t('contractorMissing') : undefined}
          >
            <Select
              name="vendorId"
              defaultValue=""
              onChange={() => {
                setProblem((now) => costProblemAfterEdit(now, 'vendorId'));
              }}
            >
              <option value="" disabled>
                {t('chooseContractor')}
              </option>
              {contractors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          id="cost-quantity"
          label={t('quantity')}
          helper={t('quantityHelper')}
          error={
            problem === 'quantityWrong'
              ? (commas.said('quantity') ?? t('quantityWrong'))
              : undefined
          }
        >
          <Input
            name="quantity"
            inputMode="decimal"
            autoComplete="off"
            onChange={() => {
              setProblem((now) => costProblemAfterEdit(now, 'quantity'));
            }}
          />
        </Field>
        <Field
          id="cost-rate"
          label={t('rate')}
          helper={t('rateHelper')}
          error={problem === 'rateWrong' ? (commas.said('rate') ?? t('rateWrong')) : undefined}
        >
          <Input
            name="rate"
            inputMode="decimal"
            autoComplete="off"
            onChange={() => {
              setProblem((now) => costProblemAfterEdit(now, 'rate'));
            }}
          />
        </Field>
      </div>
      <Field id="cost-note" label={t('note')}>
        <Textarea name="note" maxLength={300} rows={2} />
      </Field>
      <ActFailure failure={failure} underForm />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() => {
            guard.ask(onDone);
          }}
        >
          {project('goBack')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('saveCharge')}
        </Button>
      </div>
      {guard.question}
    </form>
  );
}
