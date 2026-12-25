import { WORKSHOP_DEFAULTS } from '@shakti/domain';
import {
  homeAgents,
  homeCash,
  homeCredit,
  homeMargins,
  homeMoneyBack,
  homePipeline,
  homeResponseTimes,
  homeSales,
  homeSalesBySegment,
  homeSlas,
} from '../../actions/home';
import type { HomeReach } from '../../screens/home-waiting';
import { firstFailure } from '../../screens/result';
import { FailureMessage } from '../screens/failure';
import { MarginsBlock } from './margins';
import { AgentsBlock, CashBlock, SalesBySegmentBlock, ServiceBlock } from './report-sections';
import { AccountsSection, ExecutiveSection, ManagerSection, MoneyBackSection } from './sections';

// The figures Home held before it opened on the day (docs/runs/phase7/vs-home.md point 8): the
// General Manager's and the Executive's stand on their tab "Figures", read only when it is opened,
// and Accounts' on their home until it gets one of its own.

type Companies = Record<number, string>;

/** The General Manager's first-call response times, what waits on the team, and the pipeline. */
export async function ManagerPart({ companies }: { companies: Companies }) {
  const [response, pipelines, slas] = await Promise.all([
    homeResponseTimes(),
    homePipeline('manager'),
    homeSlas(),
  ]);
  if (!response.ok || !pipelines.ok) {
    return <FailureMessage failure={firstFailure(response, pipelines)} />;
  }
  return (
    <>
      <ManagerSection response={response.data} pipelines={pipelines.data} companies={companies} />
      {slas.ok ? (
        <ServiceBlock
          slas={slas.data}
          companies={companies}
          reservationDays={WORKSHOP_DEFAULTS.stock.reservationReminderDays}
          overdueDays={WORKSHOP_DEFAULTS.procurement.overdueAfterDays}
        />
      ) : (
        <FailureMessage failure={firstFailure(slas)} />
      )}
    </>
  );
}

/** Accounts' dealer credit, after the money to give back where there is any. */
export async function AccountsPart({
  companies,
  reach,
}: {
  companies: Companies;
  reach: HomeReach;
}) {
  const [credit, money] = await Promise.all([homeCredit(), homeMoneyBack()]);
  return (
    <>
      {money.ok ? (
        <MoneyBackSection
          waiting={money.data.filter((m) => m.orders > 0)}
          companies={companies}
          reach={reach}
        />
      ) : (
        <FailureMessage failure={firstFailure(money)} />
      )}
      {credit.ok ? (
        <AccountsSection credit={credit.data} companies={companies} reach={reach} />
      ) : (
        <FailureMessage failure={firstFailure(credit)} />
      )}
    </>
  );
}

/**
 * The Executive's quotes, orders and pipeline, then sales by business line, money to come in and
 * the agents (RP1a); each of the last three shows its own failure in its place, and is left out
 * where the person holds its grant in no company.
 */
export async function ExecutivePart({
  companies,
  reach,
}: {
  companies: Companies;
  reach: HomeReach;
}) {
  const [sales, pipelines, segments, cash, agents] = await Promise.all([
    homeSales(),
    homePipeline('executive'),
    homeSalesBySegment(),
    homeCash(),
    homeAgents(),
  ]);
  if (!sales.ok || !pipelines.ok) {
    return <FailureMessage failure={firstFailure(sales, pipelines)} />;
  }
  return (
    <>
      <ExecutiveSection sales={sales.data} pipelines={pipelines.data} companies={companies} />
      {/* A block whose grant the person holds in no company is left out (null). */}
      {!segments.ok ? (
        <FailureMessage failure={firstFailure(segments)} />
      ) : segments.data === null ? null : (
        <SalesBySegmentBlock
          sales={segments.data}
          companies={companies}
          linked={reach.page('executive', 'reports')}
        />
      )}
      {!cash.ok ? (
        <FailureMessage failure={firstFailure(cash)} />
      ) : cash.data === null ? null : (
        <CashBlock
          cash={cash.data}
          companies={companies}
          linked={reach.page('executive', 'finance-ageing')}
        />
      )}
      {!agents.ok ? (
        <FailureMessage failure={firstFailure(agents)} />
      ) : agents.data === null ? null : (
        <AgentsBlock agents={agents.data} companies={companies} />
      )}
    </>
  );
}

/**
 * RP1b: the Executive's margin on jobs and project margins, only where the person holds
 * `finance.cost.read` and `finance.read` (null leaves the part out: no tile and no refusal).
 */
export async function MarginsPart({
  companies,
  reach,
}: {
  companies: Companies;
  reach: HomeReach;
}) {
  const margins = await homeMargins();
  if (!margins.ok) return <FailureMessage failure={firstFailure(margins)} />;
  if (margins.data === null) return null;
  return <MarginsBlock margins={margins.data} companies={companies} reach={reach} />;
}
