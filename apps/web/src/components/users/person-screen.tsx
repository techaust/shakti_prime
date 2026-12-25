'use client';

import type {
  MobileDeviceDto,
  PersonDto,
  PersonStandingDto,
  SessionDto,
  TeamOptionsDto,
  UserDto,
} from '@shakti/contracts';
import { Button, Dialog, DialogContent, StatusBadge, toast } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { ChangeIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { PageCompany } from '../../screens/company-page';
import { formatDate, formatPhone } from '../../screens/format';
import { leftStep, type StandingLinks } from '../../screens/leaving';
import {
  needsEveryCompany,
  roleNeed,
  rolesHref,
  shownStatus,
  userActions,
} from '../../screens/user-roles';
import { DateTime, momentValues } from '../date-time';
import { StandingSection } from '../leaving/standing';
import { useLeftWords } from '../leaving/use-left-words';
import { FailureMessage } from '../screens/failure';
import type { CommandFailure } from '../screens/use-command';
import { Page } from '../shell/page';
import { PageMore } from '../shell/page-more';
import { PersonLeadsPart, type PersonLeads } from './person-leads';
import { PERSON_STATUS_TONE } from './people-table';
import { PersonPhones } from './person-phones';
import type { PersonAct } from './person-question';
import { PersonSessions } from './person-sessions';
import { moveLeadsCompanies, useMoveLeadsNotice } from './move-leads';
import { onDemand } from '../companies/on-demand';

/** Fetched when each is first opened. */
const PersonQuestion = onDemand(
  () => import('./person-question').then((m) => m.PersonQuestion),
  (props) => {
    props.onClose();
  },
);
const SuspendQuestion = onDemand(
  () => import('../leaving/suspend-question').then((m) => m.SuspendQuestion),
  (props) => {
    props.onClose();
  },
);
const ReactivateQuestion = onDemand(
  () => import('../leaving/reactivate-question').then((m) => m.ReactivateQuestion),
  (props) => {
    props.onClose();
  },
);
const MoveLeadsForm = onDemand(
  () => import('./user-dialogs').then((m) => m.MoveLeadsForm),
  (props) => {
    props.onCancel();
  },
);

/** What was read, or why it could not be. */
export interface PartRead<T> {
  data: T | undefined;
  failure: CommandFailure | undefined;
}

/** What the page asks before it does it. */
type Asked = PersonAct | 'suspend' | 'reactivate';

/**
 * Admin › People, one person: what they need first, and what still stands in the name of somebody
 * who has left; then what they can do in each company, how they sign in and where they are signed
 * in now. What reaches every company they work in is offered only while all of those are viewed;
 * from one company the page says what to do instead.
 */
export function PersonScreen({
  person,
  selfId,
  companies,
  teamOptions,
  sessions,
  currentSessionId,
  phones,
  standing,
  links,
  now,
  canOpenRoles,
  takes,
}: {
  person: PersonDto;
  selfId: string;
  /** The companies being viewed. */
  companies: readonly PageCompany[];
  teamOptions: TeamOptionsDto;
  sessions: PartRead<readonly SessionDto[]>;
  /** The sign-in this page is read with, which only the reader's own page can list. */
  currentSessionId: string | undefined;
  /** Left out for a reader who may not sign a phone out of the field app. */
  phones: PartRead<readonly MobileDeviceDto[]> | undefined;
  /** Left out of somebody at work, whose own work it is. */
  standing: PartRead<PersonStandingDto> | undefined;
  /** Where each thing in their name is handed over, for the reader's own menu. */
  links: StandingLinks;
  /** When the page was read: a sign-in past its end has ended. */
  now: string;
  canOpenRoles: boolean;
  /** How they take leads, in each company where leads are theirs to be given; else none. */
  takes: readonly PersonLeads[];
}) {
  const t = useTranslations('users');
  const p = useTranslations('users.person');
  const roles = useTranslations('roles');
  const common = useTranslations('common');
  const router = useRouter();
  const moveNotice = useMoveLeadsNotice();
  const { user, needs } = person;
  const name = user.displayName;
  const can = userActions(user, selfId);
  const [asking, setAsking] = useState<Asked | undefined>();
  const [moving, setMoving] = useState(false);
  const more = useRef<HTMLSpanElement>(null);
  const band = useRef<HTMLDivElement>(null);
  // What opened a question has the focus again after it: the band's button, or More once its line
  // has gone with the menu.
  const [fromBand, setFromBand] = useState(false);
  const returnFocusTo = () => [
    fromBand ? band.current?.querySelector('button') : undefined,
    more.current?.querySelector('button'),
  ];
  const close = () => {
    setAsking(undefined);
  };
  const done = () => {
    setAsking(undefined);
    router.refresh();
  };
  const ask = (act: Asked | 'move', byBand = false) => {
    setFromBand(byBand);
    if (act === 'move') setMoving(true);
    else setAsking(act);
  };

  const refused = needs.find((need) => need.kind === 'sign_in_refused');
  const left = needs.find((need) => need.kind === 'leaves_open_leads');
  const invited = needs.find((need) => need.kind === 'never_signed_in');
  const gaps = needs.filter((need) => need.kind === 'needs_team');
  const leads = (person.openLeads ?? []).reduce((total, row) => total + row.leads, 0);
  const rolesText = new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
    [...new Set(user.entityRoles.map((r) => r.roleKey))].map((key) => roles(key)),
  );
  const companyNames = Object.fromEntries(companies.map((c) => [c.id, c.name]));
  const companyName = (id: number) => companyNames[id] ?? '';
  const { leftSignIn } = person;
  const leftWords = useLeftWords(companyNames, selfId);
  // Where the leads of the band are: all of a leaver's, else those where the person has no role.
  const gone = user.status === 'suspended' || user.status === 'offboarded';
  const leadsLeft = (person.openLeads ?? []).filter(
    (row) => gone || !user.entityRoles.some((r) => r.entityId === row.entityId),
  );
  const leadsWhere = new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
    leadsLeft.map((row) => p('leadsIn', { company: companyName(row.entityId), count: row.leads })),
  );

  // The band says the leads of a closed sign-in with the way to move them; of somebody who left and
  // can still sign in, all of theirs stand with the rest of what is in their name.
  const inTheirName =
    standing?.data === undefined || !gone
      ? standing?.data
      : { ...standing.data, openLeads: standing.data.openLeads === null ? null : [] };
  const leadsInBand = left !== undefined && (gone || inTheirName === undefined);

  const items: MoreItem[] = [
    ...(can.moveLeads
      ? [
          {
            id: 'move',
            label: t('menu.moveLeads'),
            onSelect: () => {
              ask('move');
            },
          },
        ]
      : []),
    ...(can.inviteAgain
      ? [
          {
            id: 'inviteAgain',
            label: t('menu.inviteAgain'),
            onSelect: () => {
              ask('inviteAgain');
            },
          },
        ]
      : []),
    ...(can.reactivate
      ? [
          {
            id: 'reactivate',
            label: t('menu.reactivate'),
            onSelect: () => {
              ask('reactivate');
            },
          },
        ]
      : []),
    ...(can.resetAuthenticator
      ? [
          {
            id: 'reset',
            label: t('menu.resetAuthenticator'),
            serious: true,
            onSelect: () => {
              ask('reset');
            },
          },
        ]
      : []),
    ...(can.suspend
      ? [
          {
            id: 'suspend',
            label: t('menu.suspend'),
            serious: true,
            onSelect: () => {
              ask('suspend');
            },
          },
        ]
      : []),
  ];

  return (
    <Page
      title={user.id === selfId ? t('you', { name }) : name}
      description={p('subtitle', { roles: rolesText, leads })}
      back={{ href: '/admin/users', label: p('back') }}
      badge={<StandingBadge user={user} refused={refused !== undefined} />}
      width="detail"
      primary={
        can.changeRoles ? (
          <Button asChild>
            <Link href={rolesHref(user.id)}>
              <ChangeIcon aria-hidden />
              {t('menu.changeRoles')}
            </Link>
          </Button>
        ) : undefined
      }
      more={
        items.length === 0 ? undefined : (
          <span ref={more} className="contents">
            <PageMore label={p('more', { name })} items={items} />
          </span>
        )
      }
    >
      <div ref={band} className="contents">
        {leftSignIn === null ? null : (
          <WaitBand
            tone="you"
            title={leftWords.title(leftSignIn)}
            detail={leftWords.detail(leftSignIn)}
            action={
              leftStep(leftSignIn, selfId) === 'suspend' && can.suspend ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    ask('suspend', true);
                  }}
                >
                  {t('menu.suspend')}
                </Button>
              ) : leftStep(leftSignIn, selfId) === 'roles' && can.changeRoles ? (
                <Button variant="secondary" asChild>
                  <Link href={rolesHref(user.id)}>{t('menu.changeRoles')}</Link>
                </Button>
              ) : undefined
            }
          />
        )}
        {refused === undefined ? null : (
          <WaitBand
            tone="you"
            title={p('refusedTitle')}
            detail={p.rich('refusedDetail', { name, ...momentValues(refused.at) })}
            action={
              can.letIn ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    ask('letIn', true);
                  }}
                >
                  {t('liftLockDialog.submit')}
                </Button>
              ) : undefined
            }
          />
        )}
        {!leadsInBand ? null : (
          <WaitBand
            tone="you"
            title={p('leadsTitle', { count: left.leads, name })}
            detail={p(leadsLeft.length === 1 ? 'leadsDetailOne' : 'leadsDetail', {
              where: leadsWhere,
            })}
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  ask('move', true);
                }}
              >
                {t('menu.moveLeads')}
              </Button>
            }
          />
        )}
        {invited === undefined ? null : (
          <NoticeBand
            tone="plain"
            title={p('invitedTitle', { name })}
            detail={p('invitedDetail', { date: formatDate(invited.since) })}
            action={
              can.inviteAgain ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    ask('inviteAgain', true);
                  }}
                >
                  {t('menu.inviteAgain')}
                </Button>
              ) : undefined
            }
          />
        )}
      </div>
      {gaps.map((need) => (
        <WaitBand
          key={need.entityId}
          tone="you"
          title={p('teamTitle', { name, company: companyName(need.entityId) })}
          detail={p(`teamDetail.${need.gap}`)}
          action={
            can.changeRoles ? (
              <Button variant="secondary" asChild>
                <Link href={rolesHref(user.id)}>{t('need.chooseTeam')}</Link>
              </Button>
            ) : undefined
          }
        />
      ))}
      {needsEveryCompany(user, selfId) ? (
        <div role="note">
          <NoticeBand tone="plain" title={p('elsewhereTitle', { name })} detail={t('groupNote')} />
        </div>
      ) : null}

      <FailureMessage failure={standing?.failure} />
      {inTheirName === undefined ? null : (
        <StandingSection
          name={name}
          standing={inTheirName}
          companies={companyNames}
          links={links}
          buttons={{
            openLeads: (
              <Button
                variant="secondary"
                onClick={() => {
                  ask('move');
                }}
              >
                {t('menu.moveLeads')}
              </Button>
            ),
          }}
        />
      )}

      <div className="grid gap-x-10 gap-y-7 lg:grid-cols-2">
        <Section title={p('canDo')}>
          <Facts
            items={companies.map((company) => ({
              id: String(company.id),
              label: company.name,
              value: (
                <RoleThere
                  held={user.entityRoles.find((r) => r.entityId === company.id)}
                  teamOptions={teamOptions}
                  canOpenRoles={canOpenRoles}
                />
              ),
            }))}
          />
        </Section>
        {takes.length === 0 ? null : (
          <PersonLeadsPart name={name} rows={takes} companyName={companyName} />
        )}
        <Section title={p('signingIn')}>
          <Facts
            items={[
              {
                id: 'email',
                label: p('email'),
                value: <span className="break-all">{user.email}</span>,
              },
              {
                id: 'phone',
                label: p('phone'),
                value: user.phone === null ? p('phoneNone') : formatPhone(user.phone),
                numeric: true,
              },
              {
                id: 'authenticator',
                label: p('authenticator'),
                value: user.twoFactorEnabled ? t('authenticatorOn') : t('authenticatorOff'),
              },
              {
                id: 'last',
                label: p('lastSignedIn'),
                value:
                  user.lastLoginAt === null ? t('notYet') : <DateTime value={user.lastLoginAt} />,
                numeric: true,
              },
            ]}
          />
        </Section>
      </div>
      <PersonSessions user={user} {...sessions} currentId={currentSessionId} now={now} />
      {phones === undefined ? null : <PersonPhones user={user} {...phones} />}

      {asking === undefined ? null : asking === 'suspend' ? (
        <SuspendQuestion
          userId={user.id}
          name={name}
          onStaffElsewhere={leftSignIn?.onStaffElsewhere}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      ) : asking === 'reactivate' ? (
        <ReactivateQuestion
          userId={user.id}
          name={name}
          left={user.left}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      ) : (
        <PersonQuestion
          act={asking}
          user={user}
          returnFocusTo={returnFocusTo}
          onClose={close}
          onDone={done}
        />
      )}
      <Dialog open={moving} onOpenChange={setMoving}>
        {moving ? (
          <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
            <MoveLeadsForm
              user={user}
              offered={moveLeadsCompanies(user, companies)}
              onCancel={() => {
                setMoving(false);
              }}
              onDone={(result) => {
                setMoving(false);
                toast.success(moveNotice(result, name));
                router.refresh();
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>
    </Page>
  );
}

/** How the person stands, only when that is not simply at work. */
function StandingBadge({ user, refused }: { user: UserDto; refused: boolean }) {
  const t = useTranslations('users');
  const status = shownStatus(user);
  if (status !== 'active') {
    return <StatusBadge tone={PERSON_STATUS_TONE[status]}>{t(`status.${status}`)}</StatusBadge>;
  }
  return refused ? <StatusBadge tone="danger">{t('need.sign_in_refused')}</StatusBadge> : null;
}

/** The role in one company and the team there, or that there is none. */
function RoleThere({
  held,
  teamOptions,
  canOpenRoles,
}: {
  held: UserDto['entityRoles'][number] | undefined;
  teamOptions: TeamOptionsDto;
  canOpenRoles: boolean;
}) {
  const p = useTranslations('users.person');
  const roles = useTranslations('roles');
  if (held === undefined) {
    return <span className="text-text-muted font-normal">{p('noAccess')}</span>;
  }
  // As high as a finger needs on a phone, with the role on the line of the company's name: the room
  // for the finger reaches into the space around the two links, never over the other one.
  const link =
    'text-accent-text max-md:min-h-control-phone inline-flex min-h-6 items-center underline-offset-4 hover:underline';
  const team = teamOptions.teams.find((x) => x.id === held.teamId);
  const need = roleNeed(held.roleKey, teamOptions);
  const role = roles(held.roleKey);
  return (
    <>
      {canOpenRoles ? (
        <Link
          href={`/admin/roles/${held.roleKey}`}
          className={`${link} max-md:-mt-2.5 ${team === undefined ? 'max-md:-mb-2.5' : ''}`}
        >
          {role}
        </Link>
      ) : (
        role
      )}
      {team !== undefined ? (
        <span className="block">
          <Link
            href={`/admin/teams?company=${String(held.entityId)}`}
            className={`${link} text-body-dense font-normal max-md:-mb-2.5`}
          >
            {p('inTeam', { team: team.name })}
          </Link>
        </span>
      ) : need === undefined ? null : (
        <span className="text-text-muted text-body-dense block font-normal">
          {p(`noTeamNeeds.${need}`)}
        </span>
      )}
    </>
  );
}
