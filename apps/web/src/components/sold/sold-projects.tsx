import type { SoldProjectDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import type { ActionResult } from '../../actions/result';
import { DEFAULT_PROJECT_STEPS } from '../../screens/contract-values';
import { isOneOf } from '../../screens/customers';
import { formatDate } from '../../screens/format';
import { orderHref } from '../../screens/orders';
import { PROJECT_STATE_TONE, projectHref } from '../../screens/projects';
import { wordsOf } from '../../screens/words';
import { SoldPart } from './sold-part';

type Step = NonNullable<SoldProjectDto['step']>;

/** A project's step by its name, for the three kinds of steps a project has. */
async function stepNames() {
  const t = await getTranslations('soldOrders.projects');
  const words = await getTranslations('projects');
  const stages = await getTranslations('subsidy.stages');
  const nameOf = (step: Step, flow: SoldProjectDto['flow']) => {
    if (step.key === null) return t(flow === 'surya_ghar' ? 'notStarted' : 'stepsDone');
    if (flow === 'surya_ghar') return stages(step.key as Parameters<typeof stages>[0]);
    if (step.title !== null) return step.title;
    return isOneOf(DEFAULT_PROJECT_STEPS, step.key)
      ? words(`defaultSteps.${step.key}`)
      : wordsOf(step.key);
  };
  return (step: Step, flow: SoldProjectDto['flow']) =>
    step.key === null
      ? nameOf(step, flow)
      : t('stepOf', { number: step.number, total: step.total, step: nameOf(step, flow) });
}

/** A project going on that its seller sold and may not open, as one line of what is open. */
export interface SoldGoing {
  orderId: string;
  title: string;
  detail: string;
}

/** The lines of Open now for the projects going on: those the person opens stand there already. */
export async function soldGoing(projects: readonly SoldProjectDto[]): Promise<SoldGoing[]> {
  const t = await getTranslations('soldOrders.projects');
  const stepName = await stepNames();
  return projects.flatMap((p) =>
    p.projectId !== null || p.step === null || p.waitsFor === null
      ? []
      : [
          {
            orderId: p.orderId,
            title: t('goingOn', { soNo: p.soNo }),
            detail: t('standing', {
              step: stepName(p.step, p.flow),
              waits: t(`waits.${p.waitsFor}`),
            }),
          },
        ],
  );
}

/**
 * How the projects of the orders a person sold stand (docs/runs/phase7/fu-seller-sees.md), for the
 * call of their customer: the step, what it waits for, the day of the next visit and who runs it.
 * With no row the sentence is the same whether there is none or it is not theirs to see.
 */
export async function SoldProjects({
  entityId,
  answer,
  showOrder,
}: {
  entityId: number;
  answer: ActionResult<{ projects: SoldProjectDto[] }>;
  /** On a customer's page each project names its order; an order's page is that order. */
  showOrder: boolean;
}) {
  const t = await getTranslations('soldOrders.projects');
  const words = await getTranslations('projects');
  const stepName = await stepNames();
  return (
    <SoldPart
      id="sold-projects"
      title={t('sectionTitle')}
      answer={answer}
      empty={(found) => (found.projects.length === 0 ? t('empty') : null)}
    >
      {(found) => (
        <ul className="flex flex-col gap-4">
          {found.projects.map((p, index) => (
            <li key={`${p.orderId}:${String(index)}`} className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={PROJECT_STATE_TONE[p.state]}>
                  {words(`states.${p.state}`)}
                </StatusBadge>
                {showOrder ? (
                  <Link
                    href={orderHref(entityId, p.orderId)}
                    className="text-accent-text tabular-nums hover:underline"
                  >
                    {t('ofOrder', { soNo: p.soNo })}
                  </Link>
                ) : null}
                {p.projectId === null ? null : (
                  <Link
                    href={projectHref(entityId, p.projectId)}
                    className="text-accent-text hover:underline"
                  >
                    {t('open')}
                  </Link>
                )}
              </div>
              <Facts
                layout="stacked"
                items={[
                  ...(p.step === null
                    ? []
                    : [
                        {
                          id: 'step',
                          label: t('step'),
                          value: stepName(p.step, p.flow),
                        },
                      ]),
                  ...(p.waitsFor === null
                    ? []
                    : [
                        { id: 'waits', label: t('waitsFor'), value: t(`waits.${p.waitsFor}`) },
                        {
                          id: 'visit',
                          label: t('nextVisit'),
                          value: p.nextVisitOn === null ? t('noVisit') : formatDate(p.nextVisitOn),
                        },
                      ]),
                  { id: 'manager', label: t('manager'), value: p.manager ?? t('nobody') },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
    </SoldPart>
  );
}
