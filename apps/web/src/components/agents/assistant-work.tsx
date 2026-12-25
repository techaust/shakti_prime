import type {
  AgentAutonomy,
  AgentSettingDto,
  AgentSettingsDto,
  AppliedAutonomyDto,
} from '@shakti/contracts';
import { Select, StatusBadge } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { actionTypeName, formatShare, moneyFromPaise } from '../../screens/agents';
import { AUTONOMY_TONE, levelOf } from '../../screens/assistants';
import { AGENT_AUTONOMY_LEVELS, agentNameKey } from '../../screens/contract-values';
import { formatCount, formatDate, formatRupees } from '../../screens/format';
import { SignOff } from './sign-off';

type Kind = AgentSettingDto['actionTypes'][number];

/** The levels a person chooses; On its own is given by the sign-off alone (AU1). */
const CHOSEN = AGENT_AUTONOMY_LEVELS.filter((level) => level !== 'automatic');

/**
 * Each kind of work of one assistant: what people decided on it, what it may do, and the right it
 * has earned to do it on its own. `box` draws the choice for whoever may change it; without it the
 * level is read.
 */
export function WorkList({
  setting,
  settings,
  company,
  canSignOff,
  busy = false,
  box,
}: {
  setting: AgentSettingDto;
  settings: Pick<AgentSettingsDto, 'entityId' | 'promotionRule' | 'demotionRule'>;
  company: string | undefined;
  canSignOff: boolean;
  /** Something on the page is typed and not saved. */
  busy?: boolean;
  /** The box of one kind of work, or with none given, of all of them together. */
  box?: (kind: Kind | undefined) => ReactNode;
}) {
  const t = useTranslations('systems.assistant');
  const agents = useTranslations('agents');
  const kindName = (type: string) => {
    const key = actionTypeName(type);
    return key === undefined ? type : agents(`actionTypes.${key}`);
  };
  if (setting.actionTypes.length === 0) return null;
  return (
    <Section title={t('work')}>
      <ul className="flex flex-col">
        {box === undefined ? null : (
          <Line name={t('allWork')} detail={t('allWorkDetail')}>
            {box(undefined)}
          </Line>
        )}
        {setting.actionTypes.map((kind) => (
          <Line
            key={kind.actionType}
            name={kindName(kind.actionType)}
            detail={
              kind.shadowOnly ? (
                t('practisesOnlyDetail')
              ) : (
                <Decided kind={kind} settings={settings} />
              )
            }
            below={
              settings.entityId !== null && kind.meetsRule && levelOf(kind) !== 'automatic' ? (
                <Earned
                  setting={setting}
                  kind={kind}
                  name={kindName(kind.actionType)}
                  entityId={settings.entityId}
                  settings={settings}
                  company={company ?? ''}
                  canSignOff={canSignOff}
                  busy={busy}
                />
              ) : undefined
            }
          >
            {kind.shadowOnly ? (
              <span className="text-text-muted">{t('practisesOnly')}</span>
            ) : box === undefined ? (
              <StatusBadge tone={AUTONOMY_TONE[levelOf(kind)]}>
                {agents(`autonomy.${levelOf(kind)}`)}
              </StatusBadge>
            ) : (
              box(kind)
            )}
          </Line>
        ))}
      </ul>
    </Section>
  );
}

function Line({
  name,
  detail,
  below,
  children,
}: {
  name: string;
  detail: ReactNode;
  below?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="border-border flex flex-col gap-3 border-b py-3.5 last:border-b-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 grow basis-64">
          <p className="font-semibold">{name}</p>
          <div className="text-text-muted">{detail}</div>
        </div>
        <div className="w-full shrink-0 md:w-80">{children}</div>
      </div>
      {below}
    </li>
  );
}

/** What people decided on a kind of work, and why it stands where it does. */
function Decided({
  kind,
  settings,
}: {
  kind: Kind;
  settings: Pick<AgentSettingsDto, 'entityId' | 'promotionRule'>;
}) {
  const t = useTranslations('systems.assistant');
  const agents = useTranslations('agents');
  const { promotionRule: rule } = settings;
  const days = formatCount(rule.windowDays);
  return (
    <>
      <p>
        {kind.decided === 0
          ? t('noneDecided', { days })
          : t('decided', {
              days,
              unedited: formatCount(kind.unedited),
              decided: formatCount(kind.decided),
              edited: formatCount(kind.edited),
              rejected: formatCount(kind.rejected),
            })}
      </p>
      {!kind.automaticAvailable ? <p>{t('neverAlone')}</p> : null}
      {levelOf(kind) === 'automatic' ? <p>{t('actsAlone')}</p> : null}
      {kind.effective.automaticHeld ? <p>{t('aloneHeld')}</p> : null}
      {kind.lastDemotion === null ? null : (
        <p>
          {t('wentBack', {
            date: formatDate(kind.lastDemotion.at),
            cause: agents(`demotionCause.${kind.lastDemotion.cause}`),
          })}
        </p>
      )}
    </>
  );
}

function Earned({
  setting,
  kind,
  name,
  entityId,
  settings,
  company,
  canSignOff,
  busy,
}: {
  setting: AgentSettingDto;
  kind: Kind;
  name: string;
  entityId: number;
  settings: Pick<AgentSettingsDto, 'promotionRule' | 'demotionRule'>;
  company: string;
  canSignOff: boolean;
  busy: boolean;
}) {
  const t = useTranslations('systems.assistant');
  const { promotionRule: rule, demotionRule: back } = settings;
  const counts = {
    needs: formatCount(rule.minDecided),
    share: formatShare(rule.minUneditedShare),
    has: formatCount(kind.decided),
    hasShare: formatShare(kind.uneditedShare ?? 0),
  };
  return (
    <div className="bg-accent-soft flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl px-4 py-3">
      <div className="min-w-0 grow basis-64">
        <p className="font-semibold">{t('earned')}</p>
        <p className="text-text-muted">{t('earnedDetail', counts)}</p>
      </div>
      {!canSignOff ? (
        <p>{t('executiveDecides')}</p>
      ) : busy ? (
        <p className="text-text-muted">{t('saveFirst')}</p>
      ) : (
        <SignOff
          input={{ entityId, agent: setting.agent, actionType: kind.actionType }}
          agent={agentNameKey(setting.agent)}
          action={name}
          company={company}
          share={formatShare(back.minUneditedShare)}
          days={formatCount(back.windowDays)}
        />
      )}
    </div>
  );
}

/**
 * The choice of a level. The empty choice says what would hold without one. On its own is shown
 * where it holds, and where it can be earned with what it still needs, and is never chosen here.
 */
export function LevelBox({
  label,
  value,
  onChange,
  inherited,
  kept,
  earns,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  inherited: AppliedAutonomyDto;
  kept: AgentAutonomy | null;
  earns: { needs: number; has: number } | undefined;
}) {
  const t = useTranslations('systems.assistant');
  const agents = useTranslations('agents');
  const name = (level: AgentAutonomy) => agents(`autonomy.${level}`);
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    >
      <option value="">
        {t(`inherit.${inherited.source}`, { level: name(inherited.autonomy) })}
      </option>
      {CHOSEN.map((level) => (
        <option key={level} value={level}>
          {name(level)}
        </option>
      ))}
      {kept === 'automatic' ? (
        <option value="automatic">{name('automatic')}</option>
      ) : earns === undefined ? null : (
        <option value="automatic" disabled>
          {t('aloneNeeds', { needs: formatCount(earns.needs), has: formatCount(earns.has) })}
        </option>
      )}
    </Select>
  );
}

/** What holds beside the limit in the box: whose it is, the group's, and what is spent today. */
export function LimitNote({
  setting,
  company,
  canSet,
}: {
  setting: AgentSettingDto;
  company: string | undefined;
  /** The limit stands in a box, so what an empty one means is said. */
  canSet: boolean;
}) {
  const t = useTranslations('systems.assistant');
  const { groupCapPaise: group } = setting;
  const money = (paise: number) => formatRupees(moneyFromPaise(paise));
  return (
    <>
      <span className="block">
        {company === undefined
          ? t(canSet ? 'limitGroup' : 'limitGroupRead')
          : group === null
            ? t(canSet ? 'limitCompany' : 'limitCompanyRead', { company })
            : t('limitBoth', { company, amount: money(group) })}
      </span>
      {/* data-dynamic: today's spend changes with every run, so screenshots mask it. */}
      <span className="block" data-dynamic>
        {t('spentToday', { spent: money(setting.spentTodayPaise), count: setting.runsToday })}
      </span>
    </>
  );
}
