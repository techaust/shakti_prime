'use client';

import type { AgentAutonomy, AgentSettingDto, AgentSettingsDto } from '@shakti/contracts';
import { Button, Field, Input, toast } from '@shakti/ui';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { saveAgentSettings } from '../../actions/agents';
import { actionTypeName, paiseFromRupees, rupeesFromPaise } from '../../screens/agents';
import { agentNameKey } from '../../screens/contract-values';
import { FailureMessage } from '../screens/failure';
import { useCommand } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { PageProps } from '../shell/page';
import { LevelBox, LimitNote, WorkList } from './assistant-work';

/** The boxes of the page: the limit, the assistant's own level (`all`), and one for each kind. */
type Typed = Readonly<Record<string, string>>;
const LIMIT = 'limit';
const ALL = 'all';

/** What a box shows of a setting: empty for none of its own. */
function stored(setting: AgentSettingDto): Typed {
  return {
    [LIMIT]: rupeesFromPaise(setting.dailySpendCapPaise),
    [ALL]: setting.autonomy ?? '',
    ...Object.fromEntries(
      setting.actionTypes.filter((k) => !k.shadowOnly).map((k) => [k.actionType, k.autonomy ?? '']),
    ),
  };
}

const level = (typed: string | undefined) =>
  typed === undefined || typed === '' ? null : (typed as AgentAutonomy);

/**
 * What one assistant may do and its daily limit, at one level: a company, or the whole group. The
 * boxes are saved together with one press (`agents.settings.save`), each with the value this page
 * showed, so a change by someone else meanwhile refuses the save and keeps what was chosen here.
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
  const kept = stored(setting);
  const [typed, setTyped] = useState<Typed>({});
  /** What was typed when a save went through, until the page has read the settings again. */
  const [saved, setSaved] = useState<Typed>();
  const [invalid, setInvalid] = useState(false);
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
    const boxes = [
      { actionType: null, box: ALL },
      ...setting.actionTypes
        .filter((k) => !k.shadowOnly)
        .map((k) => ({ actionType: k.actionType, box: k.actionType })),
    ];
    save.run(
      {
        agent: setting.agent,
        entityId,
        dailySpendCapPaise: { seen: setting.dailySpendCapPaise, value: limit },
        // Every box goes with it, changed or not, so that the page is saved as the person saw it.
        autonomies: boxes.map(({ actionType, box }) => ({
          actionType,
          seen: level(kept[box]),
          value: level(value(box)),
        })),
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
      <FailureMessage failure={save.failure} />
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
            kept={(kind ?? setting).autonomy}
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
            error={invalid ? t('limitInvalid') : undefined}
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
