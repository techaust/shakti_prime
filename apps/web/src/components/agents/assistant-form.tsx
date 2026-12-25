'use client';

import type {
  AgentAutonomy,
  AgentSettingDto,
  AgentSettingsAsRead,
  AgentSettingsDto,
} from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { ChangedFacts } from '@shakti/ui/changed-facts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { saveAgentSettings } from '../../actions/agents';
import {
  actionTypeName,
  moneyFromPaise,
  paiseFromRupees,
  rupeesFromPaise,
} from '../../screens/agents';
import { agentNameKey } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useAsRead } from '../screens/use-as-read';
import { useCommaWords } from '../screens/use-comma-words';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { PageProps } from '../shell/page-layout';
import { LevelBox, LimitNote, WorkList } from './assistant-work';

/** The boxes of the page: the limit, the assistant's own level (`all`), and one for each kind. */
type Typed = Readonly<Record<string, string>>;
const LIMIT = 'limit';
const ALL = 'all';

/** The settings the page shows, which a save is held to: the limit, and every box of its work. */
const shownOn = (setting: AgentSettingDto): AgentSettingsAsRead => ({
  dailySpendCapPaise: setting.dailySpendCapPaise,
  autonomies: [
    { actionType: null, autonomy: setting.autonomy },
    ...setting.actionTypes
      .filter((k) => !k.shadowOnly)
      .map(({ actionType, autonomy }) => ({ actionType, autonomy })),
  ],
});

/** What a box shows of a setting: empty for none of its own. */
const boxesOf = ({ dailySpendCapPaise, autonomies }: AgentSettingsAsRead): Typed => ({
  [LIMIT]: rupeesFromPaise(dailySpendCapPaise),
  ...Object.fromEntries(autonomies.map((a) => [a.actionType ?? ALL, a.autonomy ?? ''])),
});

const level = (typed: string | undefined) =>
  typed === undefined || typed === '' ? null : (typed as AgentAutonomy);

/**
 * What one assistant may do and its daily limit, at one level: a company, or the whole group. The
 * boxes are saved together with one press (`agents.settings.save`), with everything this page
 * showed, so a change by someone else meanwhile refuses the save, says who changed what, and keeps
 * what was chosen here.
 * On its own is never chosen: a kind of work that earned it is let do it by its question.
 */
export function AssistantForm({
  setting,
  settings,
  company,
  before,
  canSignOff,
  ...header
}: Pick<PageProps, 'title' | 'description' | 'back' | 'badge' | 'more' | 'tabs'> & {
  setting: AgentSettingDto;
  settings: Pick<AgentSettingsDto, 'entityId' | 'promotionRule' | 'demotionRule'>;
  /** The company's name; nothing for the group. */
  company: string | undefined;
  /** The box that chooses the level, and what the page says before its settings. */
  before: ReactNode;
  canSignOff: boolean;
}) {
  const t = useTranslations('systems.assistant');
  const agents = useTranslations('agents');
  const router = useRouter();
  const save = useCommand(saveAgentSettings);
  const { entityId } = settings;
  const [typed, setTyped] = useState<Typed>({});
  /** What was typed when a save went through, until the page has read the settings again. */
  const [saved, setSaved] = useState<Typed>();
  const [invalid, setInvalid] = useState(false);
  const commaWords = useCommaWords();
  const {
    seen,
    changed: moved,
    otherFailure,
  } = useAsRead(shownOn(setting), save.failure, {
    dailySpendCapPaise: {
      label: t('limit'),
      show: (paise) => formatRupees(moneyFromPaise(paise ?? 0)),
    },
    autonomies: {
      label: t('work'),
      show: (all) => (
        <ul>
          {all.map(({ actionType, autonomy }) => (
            <li key={actionType ?? ALL}>
              {t('workNow', {
                work: workName(actionType),
                level: autonomy === null ? t('noChoice') : agents(`autonomy.${autonomy}`),
              })}
            </li>
          ))}
        </ul>
      ),
    },
  });
  // A box nobody touched shows what was read last, a colleague's change once it was told of.
  const kept = boxesOf(seen);
  const value = (box: string) => typed[box] ?? kept[box] ?? '';
  const changed =
    typed === saved ? [] : Object.keys(typed).filter((box) => typed[box] !== kept[box]);
  const guard = useLeaveGuard(changed.length > 0);
  const limitId = useId();
  const labelOf = (type: string | undefined) => {
    const key = type === undefined ? undefined : actionTypeName(type);
    const agent = agents(`names.${agentNameKey(setting.agent)}`);
    return type === undefined
      ? t('allWorkLabel', { agent })
      : t('kindLabel', { agent, action: key === undefined ? type : agents(`actionTypes.${key}`) });
  };
  const workName = (type: string | null) => {
    const key = type === null ? undefined : actionTypeName(type);
    return type === null ? t('allWork') : key === undefined ? type : agents(`actionTypes.${key}`);
  };
  const set = (box: string) => (next: string) => {
    setTyped((before) => ({ ...before, [box]: next }));
  };

  function submit() {
    if (changed.length === 0 || save.pending) return;
    const limit = paiseFromRupees(value(LIMIT));
    setInvalid(limit === undefined);
    if (limit === undefined) {
      document.getElementById(limitId)?.focus();
      return;
    }
    save.run(
      {
        agent: setting.agent,
        entityId,
        seen,
        ...(limit === seen.dailySpendCapPaise ? {} : { dailySpendCapPaise: limit }),
        autonomies: seen.autonomies.flatMap(({ actionType, autonomy }) => {
          const chosen = level(value(actionType ?? ALL));
          return chosen === autonomy ? [] : [{ actionType, autonomy: chosen }];
        }),
      },
      () => {
        setSaved(typed);
        toast.success(t('saved'));
        router.refresh();
      },
    );
  }

  return (
    <FormPage
      {...header}
      width="detail"
      changes={changed.length}
      cancel={
        <Button
          variant="secondary"
          aria-disabled={changed.length === 0 || undefined}
          onClick={() => {
            setInvalid(false);
            setTyped({});
          }}
        >
          {t('undo')}
        </Button>
      }
      failure={<FailureMessage failure={otherFailure} />}
      save={
        <Button
          pending={save.pending}
          aria-disabled={changed.length === 0 || undefined}
          onClick={submit}
        >
          {t('save')}
        </Button>
      }
    >
      {before}
      {moved === undefined ? null : <ChangedFacts {...moved} />}
      <WorkList
        setting={setting}
        settings={settings}
        company={company}
        canSignOff={canSignOff}
        // Letting it act on its own reads the page again, so nothing typed may be waiting.
        busy={changed.length > 0}
        box={(kind) => (
          <LevelBox
            label={labelOf(kind?.actionType)}
            value={value(kind?.actionType ?? ALL)}
            onChange={set(kind?.actionType ?? ALL)}
            inherited={(kind ?? setting).inherited}
            kept={level(kept[kind?.actionType ?? ALL])}
            earns={
              kind !== undefined && kind.automaticAvailable && entityId !== null
                ? { needs: settings.promotionRule.minDecided, has: kind.decided }
                : undefined
            }
          />
        )}
      />
      <Section title={t('limit')}>
        <div className="max-w-form">
          <Field
            id={limitId}
            label={t('limitLabel')}
            helper={<LimitNote setting={setting} company={company} canSet />}
            error={invalid ? (commaWords(value(LIMIT)) ?? t('limitInvalid')) : undefined}
          >
            <span className="relative flex w-40">
              <span
                aria-hidden
                className="text-text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
              >
                {'₹'}
              </span>
              <Input
                inputMode="decimal"
                autoComplete="off"
                className="pl-7"
                value={value(LIMIT)}
                onChange={(event) => {
                  setInvalid(false);
                  set(LIMIT)(event.target.value);
                }}
              />
            </span>
          </Field>
        </div>
      </Section>
      {guard.question}
    </FormPage>
  );
}
