'use client';

import type { ContractorsDto, CostLineDto, CostLineKind, ProjectCostsDto } from '@shakti/contracts';
import { Button, CardList, Field, Input, Select, StatusBadge, Textarea, toast } from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState, type SyntheticEvent } from 'react';
import { addCostLine, reverseCostLine } from '../../actions/project-qc';
import { COST_LINE_KINDS } from '../../screens/contract-values';
import { formatDate, formatRupees } from '../../screens/format';
import { moneyFromTyped } from '../../screens/typed-money';
import {
  costProblemAfterEdit,
  quantityFromTyped,
  quantityShown,
  type CostProblem,
} from '../../screens/project-qc';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand } from '../screens/use-command';

/**
 * The project's Costs tab (docs/03-roadmap-appendix/phase4.md §7.3, PRD PRJ-05), shown only to a
 * holder of `finance.cost.read`: the labour, contractor and other direct charges, newest first and
 * at most `COST_LINES_SHOWN` of them, reversals among them, and the total of every charge as the
 * database added it up. A holder of `projects.cost.write` for the company adds a charge and
 * reverses one; nothing is ever changed.
 */
export function CostsPanel({
  entityId,
  projectId,
  costs,
  contractors,
  canWrite,
}: {
  entityId: number;
  projectId: string;
  costs: ProjectCostsDto;
  contractors: ContractorsDto['contractors'];
  /** The viewer adds and reverses charges (`projects.cost.write`) as well as reading them. */
  canWrite: boolean;
}) {
  const t = useTranslations('projects.costs');
  const [adding, setAdding] = useState(false);
  const [reversing, setReversing] = useState<string | undefined>();
  const names = Object.fromEntries(costs.people.map((p) => [p.id, p.name]));
  const reversible = (line: CostLineDto) =>
    canWrite && line.reversesId === null && line.reversedById === null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-text-muted text-sm">{t('intro')}</p>
        {canWrite && !adding ? (
          <Button
            size="sm"
            onClick={() => {
              setAdding(true);
            }}
          >
            {t('addCharge')}
          </Button>
        ) : null}
      </div>
      {adding ? (
        <AddChargeForm
          entityId={entityId}
          projectId={projectId}
          contractors={contractors}
          onDone={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {costs.lines.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <>
          {/* On a phone each charge is a card with every figure and Reverse in view (docs/08-design-system.md §5). */}
          <CardList
            label={t('caption')}
            items={costs.lines.map((line) => ({
              key: line.id,
              title: <KindCell line={line} />,
              fields: [
                {
                  id: 'date',
                  label: t('columns.date'),
                  value: <span data-dynamic>{formatDate(line.createdAt)}</span>,
                },
                {
                  id: 'quantity',
                  label: t('columns.quantity'),
                  value: quantityShown(line.quantity),
                  numeric: true,
                },
                {
                  id: 'rate',
                  label: t('columns.rate'),
                  value: formatRupees(line.rate),
                  numeric: true,
                },
                {
                  id: 'amount',
                  label: t('columns.amount'),
                  value: formatRupees(line.amount),
                  numeric: true,
                },
                ...(line.note === null
                  ? []
                  : [{ id: 'note', label: t('columns.note'), value: line.note }]),
                { id: 'by', label: t('columns.by'), value: names[line.createdBy] ?? '' },
              ],
              ...(reversible(line) && reversing !== line.id
                ? {
                    actions: (
                      <ReverseButton
                        onClick={() => {
                          setReversing(line.id);
                        }}
                      />
                    ),
                  }
                : {}),
            }))}
          />
          <div className="border-border bg-surface hidden overflow-x-auto rounded-lg border md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('caption')}</caption>
              <thead className="text-text-muted text-left">
                <tr className="border-border border-b">
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('columns.date')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('columns.kind')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('columns.quantity')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('columns.rate')}
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    {t('columns.amount')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('columns.note')}
                  </th>
                  <th scope="col" className="px-3 py-2 font-medium">
                    {t('columns.by')}
                  </th>
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">{t('reverse')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {costs.lines.map((line) => (
                  <tr key={line.id} className="border-border border-b last:border-b-0 align-top">
                    <td className="px-3 py-2 whitespace-nowrap" data-dynamic>
                      {formatDate(line.createdAt)}
                    </td>
                    <td className="px-3 py-2">
                      <KindCell line={line} />
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {quantityShown(line.quantity)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatRupees(line.rate)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatRupees(line.amount)}
                    </td>
                    <td className="px-3 py-2 break-words">{line.note ?? ''}</td>
                    <td className="px-3 py-2">{names[line.createdBy] ?? ''}</td>
                    <td className="px-3 py-2 text-right">
                      {reversible(line) && reversing !== line.id ? (
                        <ReverseButton
                          onClick={() => {
                            setReversing(line.id);
                          }}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {costs.lineCount > costs.lines.length ? (
        <p className="text-text-muted text-sm" data-dynamic>
          {t('cut', { shown: costs.lines.length, count: costs.lineCount })}
        </p>
      ) : null}
      {reversing === undefined ? null : (
        <ReverseForm
          entityId={entityId}
          lineId={reversing}
          onDone={() => {
            setReversing(undefined);
          }}
        />
      )}
      <p className="font-medium" data-dynamic>
        {t('total', { amount: formatRupees(costs.total) })}
      </p>
    </div>
  );
}

/** A charge's kind, its contractor, and whether it reverses or was reversed. */
function KindCell({ line }: { line: CostLineDto }) {
  const t = useTranslations('projects.costs');
  return (
    <span className="flex flex-col gap-1">
      <span>{t(`kinds.${line.kind}`)}</span>
      {line.vendorName === null ? null : (
        <span className="text-text-muted font-normal">{line.vendorName}</span>
      )}
      {line.reversesId === null ? null : (
        <span className="text-text-muted font-normal">{t('reversal')}</span>
      )}
      {line.reversedById === null ? null : (
        <span>
          <StatusBadge tone="neutral">{t('reversed')}</StatusBadge>
        </span>
      )}
    </span>
  );
}

function ReverseButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations('projects.costs');
  return (
    <Button size="sm" variant="secondary" onClick={onClick}>
      {t('reverse')}
    </Button>
  );
}

type Problem = CostProblem;

function AddChargeForm({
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
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(addCostLine);
  const [kind, setKind] = useState<CostLineKind>('labour');
  const [problem, setProblem] = useState<Problem | undefined>();

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    const quantity = quantityFromTyped(formText(data, 'quantity'));
    const rate = moneyFromTyped(formText(data, 'rate'));
    const vendorId = kind === 'contractor' ? formText(data, 'vendorId') : '';
    const note = formText(data, 'note');
    const found: Problem | undefined =
      kind === 'contractor' && vendorId === ''
        ? 'contractorMissing'
        : quantity === undefined
          ? 'quantityWrong'
          : rate === undefined || rate === '0.00'
            ? 'rateWrong'
            : undefined;
    setProblem(found);
    if (found !== undefined) return;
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
        toast.success(t('added'));
        onDone();
        router.refresh();
      },
    );
  }

  return (
    <form
      onSubmit={submit}
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
      aria-label={t('addTitle')}
      noValidate
    >
      <div className="grid gap-3 sm:grid-cols-2">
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
          error={problem === 'quantityWrong' ? t('quantityWrong') : undefined}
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
          error={problem === 'rateWrong' ? t('rateWrong') : undefined}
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
      <FailureMessage failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onDone}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('saveCharge')}
        </Button>
      </div>
    </form>
  );
}

function ReverseForm({
  entityId,
  lineId,
  onDone,
}: {
  entityId: number;
  lineId: string;
  onDone: () => void;
}) {
  const t = useTranslations('projects.costs');
  const common = useTranslations('common');
  const router = useRouter();
  const { run, pending, failure } = useCommand(reverseCostLine);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const note = formText(new FormData(e.currentTarget), 'note');
    run({ entityId, lineId, note: note === '' ? null : note }, () => {
      toast.success(t('reversedToast'));
      onDone();
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={submit}
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-4"
      aria-label={t('reverseTitle')}
      noValidate
    >
      <p className="text-text-muted text-sm">{t('reverseIntro')}</p>
      <Field id="cost-reverse-note" label={t('reverseNote')}>
        <Textarea name="note" maxLength={300} rows={2} />
      </Field>
      <FailureMessage failure={failure} />
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onDone}>
          {common('cancel')}
        </Button>
        <Button type="submit" pending={pending}>
          {t('reverseCharge')}
        </Button>
      </div>
    </form>
  );
}
