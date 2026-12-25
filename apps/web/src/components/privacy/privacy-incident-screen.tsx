'use client';

import type { PrivacyIncidentDto, PrivacyIncidentParty } from '@shakti/contracts';
import { Button, StatusBadge, type ReturnFocusTo } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { MoreMenu } from '@shakti/ui/more-menu';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { formatCount, formatDateTime } from '../../screens/format';
import { privacyIncidentsHref } from '../../screens/privacy';
import { personPhonesHref } from '../../screens/staff';
import { Page } from '../shell/page';
import { ToldWhen } from './told-when';
import { usePrivacyDialogs } from './use-privacy-dialogs';

/** Records that a party has been told; it says which button to go back to when it is called off. */
function TellButton({
  party,
  main,
  pending,
  onPress,
}: {
  party: PrivacyIncidentParty;
  main: boolean;
  pending: boolean;
  onPress: (party: PrivacyIncidentParty, button: HTMLElement) => void;
}) {
  const t = useTranslations('privacy.incidents');
  return (
    <Button
      pending={pending}
      variant={main ? 'primary' : 'secondary'}
      onClick={(event) => {
        onPress(party, event.currentTarget);
      }}
    >
      {t(party === 'board' ? 'tellBoard' : 'tellPeople')}
    </Button>
  );
}

/**
 * The one step nobody writes (fu-phone-empty): the lost phone itself says when it is empty, or the
 * office took its order back. Its person's phones are one press away for who may read them.
 */
function LostPhoneState({
  phone,
  opensPhones,
}: {
  phone: NonNullable<PrivacyIncidentDto['phone']>;
  opensPhones: boolean;
}) {
  const t = useTranslations('privacy.incidents');
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      {phone.emptiedAt !== null
        ? t('phoneEmptied', { at: formatDateTime(phone.emptiedAt) })
        : t(phone.takenBack ? 'phoneTakenBack' : 'phoneWaiting')}
      {phone.takenBack ? (
        <StatusBadge tone="neutral">{t('phoneStopped')}</StatusBadge>
      ) : phone.emptiedAt === null ? (
        <StatusBadge tone="warning">{t('phoneOpen')}</StatusBadge>
      ) : (
        <StatusBadge tone="success">{t('phoneDone')}</StatusBadge>
      )}
      {phone.personId === null || !opensPhones ? null : (
        <Link
          href={personPhonesHref(phone.personId)}
          className="text-accent-text underline underline-offset-4"
        >
          {t('phonesLink')}
        </Link>
      )}
    </span>
  );
}

type Open =
  | { kind: 'told'; party: PrivacyIncidentParty; returnFocusTo: ReturnFocusTo }
  | { kind: 'note' | 'close'; returnFocusTo: ReturnFocusTo }
  | undefined;

/**
 * One incident's page (DP1): what happened, the records affected, by when the Board and the
 * people affected are to be told and when they were, and every step of the response; the
 * Executive records who was told, adds a step and closes it.
 */
export function PrivacyIncidentScreen({
  incident,
  company,
  canWrite,
  opensPhones,
}: {
  incident: PrivacyIncidentDto;
  company: string;
  canWrite: boolean;
  /** Whether the reader may open people's phones, the lost one's among them. */
  opensPhones: boolean;
}) {
  const t = useTranslations('privacy.incidents');
  const shell = useTranslations('shell');
  const router = useRouter();
  const [open, setOpen] = useState<Open>();
  const more = useRef<HTMLButtonElement>(null);
  const { dialogs, opening, ask } = usePrivacyDialogs();
  const live = incident.closedAt === null;
  const peopleTold = incident.peopleNotifiedAt !== null;
  /** Who is to be told next; no one once both know, and then the incident waits for its close. */
  const next: PrivacyIncidentParty | undefined =
    incident.boardNotifiedAt === null ? 'board' : peopleTold ? undefined : 'people';
  const ref = { entityId: incident.entityId, incidentId: incident.id };

  function saved() {
    setOpen(undefined);
    router.refresh();
  }
  const close = () => {
    setOpen(undefined);
  };

  /** `more` stays when the button that was pressed has gone with what it did. */
  function openTold(party: PrivacyIncidentParty, pressed: HTMLElement) {
    ask(pressed, () => {
      setOpen({ kind: 'told', party, returnFocusTo: () => [pressed, more.current] });
    });
  }
  function openStep(kind: 'note' | 'close', pressed = more.current) {
    ask(pressed, () => {
      setOpen({ kind, returnFocusTo: () => [pressed, more.current] });
    });
  }

  return (
    <Page
      width="detail"
      back={{ href: privacyIncidentsHref(incident.entityId), label: t('back') }}
      title={t('pageTitle')}
      badge={
        live ? (
          <StatusBadge tone="warning">{t('open')}</StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{t('closed')}</StatusBadge>
        )
      }
      description={t('foundAt', { at: formatDateTime(incident.detectedAt), company })}
      primary={
        !canWrite || !live ? undefined : next === undefined ? (
          <Button
            pending={opening}
            onClick={(event) => {
              openStep('close', event.currentTarget);
            }}
          >
            {t('close')}
          </Button>
        ) : (
          <TellButton party={next} main pending={opening} onPress={openTold} />
        )
      }
      secondary={
        canWrite && live && next === 'board' && !peopleTold ? (
          <TellButton party="people" main={false} pending={opening} onPress={openTold} />
        ) : undefined
      }
      more={
        canWrite && live ? (
          <MoreMenu
            label={t('more')}
            buttonRef={more}
            failed={shell('moreFailed')}
            items={[
              {
                id: 'note',
                label: t('addStep'),
                onSelect: () => {
                  openStep('note');
                },
              },
              ...(next === undefined
                ? []
                : [
                    {
                      id: 'close',
                      label: t('close'),
                      serious: true,
                      onSelect: () => {
                        openStep('close');
                      },
                    },
                  ]),
            ]}
          />
        ) : undefined
      }
    >
      {!live ? null : (
        <WaitBand
          tone={canWrite ? 'you' : 'others'}
          title={t(`waits.${next ?? 'toClose'}`)}
          detail={
            next === undefined ? (
              t('waits.closeDetail')
            ) : (
              <ToldWhen
                told={null}
                due={next === 'board' ? incident.boardDueAt : incident.peopleDueAt}
                late={next === 'board' ? incident.boardLate : incident.peopleLate}
              />
            )
          }
        />
      )}
      <div className="max-w-form">
        <Facts
          items={[
            {
              id: 'nature',
              label: t('fields.nature'),
              value: <span className="whitespace-pre-line">{incident.nature}</span>,
            },
            {
              id: 'records',
              label: t('fields.records'),
              value: formatCount(incident.recordsAffected),
            },
            {
              id: 'board',
              label: t('fields.board'),
              value: (
                <ToldWhen
                  told={incident.boardNotifiedAt}
                  due={incident.boardDueAt}
                  late={incident.boardLate}
                  closed={!live}
                />
              ),
            },
            {
              id: 'people',
              label: t('fields.people'),
              value: (
                <ToldWhen
                  told={incident.peopleNotifiedAt}
                  due={incident.peopleDueAt}
                  late={incident.peopleLate}
                  closed={!live}
                />
              ),
            },
            ...(incident.phone === null
              ? []
              : [
                  {
                    id: 'phone',
                    label: t('fields.phone'),
                    value: <LostPhoneState phone={incident.phone} opensPhones={opensPhones} />,
                  },
                ]),
          ]}
        />
      </div>
      <p className="text-text-muted">{t('deadlinesNote')}</p>
      <Section title={t('stepsTitle')}>
        {incident.steps.length === 0 ? (
          <p>{t('noSteps')}</p>
        ) : (
          <ol className="flex list-decimal flex-col gap-2 ps-6">
            {incident.steps.map((s) => (
              <li key={s.at}>
                <span className="break-words whitespace-pre-line">{s.note}</span>
                <span className="text-text-muted block">
                  {s.by === null
                    ? formatDateTime(s.at)
                    : t('stepBy', { at: formatDateTime(s.at), name: s.by })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </Section>
      {open?.kind === 'told' && dialogs !== undefined ? (
        <dialogs.NotifyDialog
          {...ref}
          party={open.party}
          returnFocusTo={open.returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
      {(open?.kind === 'note' || open?.kind === 'close') && dialogs !== undefined ? (
        <dialogs.StepDialog
          {...ref}
          mode={open.kind}
          returnFocusTo={open.returnFocusTo}
          onClose={close}
          onSaved={saved}
        />
      ) : null}
    </Page>
  );
}
