'use client';

import type { EntityChannelDto } from '@shakti/contracts';
import { Button, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { Fold } from '@shakti/ui/fold';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { Switch } from '@shakti/ui/switch';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { restoreEntityChannel, setClickToDial, type CompanyNumbers } from '../../actions/org';
import { ENTITY_CHANNEL_KINDS } from '../../screens/contract-values';
import { formatPhone } from '../../screens/format';
import { FailureMessage } from '../screens/failure';
import { useCommand, type CommandFailure } from '../screens/use-command';

/**
 * The numbers a company calls and messages from, those taken out of use, each brought back as it
 * was with one press, and whether its callers call from the screen. A number is added or changed
 * from the header (`ChannelsDialog`).
 */
export function CompanyNumbersSection({
  entityId,
  numbers,
  failure,
}: {
  entityId: number;
  numbers: CompanyNumbers | undefined;
  failure: CommandFailure | undefined;
}) {
  const t = useTranslations('companies');
  if (numbers === undefined) {
    return (
      <Section title={t('numbers')}>
        <FailureMessage failure={failure} />
      </Section>
    );
  }
  return (
    <Section title={t('numbers')}>
      <Facts
        items={ENTITY_CHANNEL_KINDS.map((kind) => ({
          id: kind,
          label: t(`channels.kind.${kind}`),
          value: <NumberInUse channel={numbers.inUse.find((c) => c.channel === kind)} />,
          numeric: true,
        }))}
      />
      {numbers.outOfUse.length === 0 ? null : (
        <OutOfUse entityId={entityId} channels={numbers.outOfUse} />
      )}
      <CallingFromTheScreen entityId={entityId} on={numbers.clickToDial} />
    </Section>
  );
}

/** A number, and what keeps calls or messages on it from going out. */
function NumberInUse({ channel }: { channel: EntityChannelDto | undefined }) {
  const t = useTranslations('companies.channels');
  if (channel === undefined) return t('notConnected');
  const problem =
    channel.inSeries === false
      ? t(channel.channel === 'call_service_160' ? 'outOfSeries160' : 'outOfSeries140')
      : undefined;
  return (
    <>
      {formatPhone(channel.numberE164)}
      {problem !== undefined || channel.verifiedAt === null ? (
        <span
          className={`text-body-dense block font-normal ${problem === undefined ? 'text-text-muted' : 'text-danger'}`}
        >
          {problem ?? t('unverified')}
        </span>
      ) : null}
    </>
  );
}

function OutOfUse({
  entityId,
  channels,
}: {
  entityId: number;
  channels: readonly EntityChannelDto[];
}) {
  const t = useTranslations('companies.channels');
  const router = useRouter();
  const { run, pending, failure } = useCommand(restoreEntityChannel);
  return (
    <Fold title={t('outOfUse')} count={channels.length}>
      <div className="flex flex-col gap-2">
        <p className="text-text-muted text-body-dense">{t('outOfUseIntro')}</p>
        <PlainTable
          caption={t('outOfUse')}
          rows={channels}
          rowKey={(channel) => channel.id}
          columns={[
            {
              id: 'number',
              header: t('columns.number'),
              cell: (channel) => formatPhone(channel.numberE164),
              numeric: true,
              primary: true,
            },
            {
              id: 'kind',
              header: t('columns.kind'),
              cell: (channel) => t(`kind.${channel.channel}`),
            },
          ]}
          actions={{
            label: t('rowLabel'),
            cell: (channel) => {
              const number = formatPhone(channel.numberE164);
              return (
                <Button
                  variant="secondary"
                  size="sm"
                  pending={pending}
                  aria-label={t('restoreLabel', { number })}
                  onClick={() => {
                    run({ entityId, channelId: channel.id }, () => {
                      toast.success(t('restored', { number }));
                      router.refresh();
                    });
                  }}
                >
                  {t('restore')}
                </Button>
              );
            },
          }}
        />
        <FailureMessage failure={failure} />
      </div>
    </Fold>
  );
}

/** Whether the company's callers call from the screen, or dial every call by hand. */
function CallingFromTheScreen({ entityId, on }: { entityId: number; on: boolean }) {
  const t = useTranslations('companies.channels.clickToDial');
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const { run, pending, failure } = useCommand(setClickToDial, `${String(entityId)}:${String(on)}`);
  return (
    <div className="flex flex-col gap-2">
      <Switch
        label={t('heading')}
        detail={on ? t('onNote') : t('offNote')}
        checked={on}
        pending={pending || refreshing}
        onCheckedChange={(enabled) => {
          run({ entityId, enabled }, (saved) => {
            toast.success(saved.enabled ? t('turnedOn') : t('turnedOff'));
            startRefresh(() => {
              router.refresh();
            });
          });
        }}
      />
      <FailureMessage failure={failure} />
    </div>
  );
}
