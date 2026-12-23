'use client';

import type { TallyConnectorDto } from '@shakti/contracts';
import {
  Button,
  EmptyState,
  Field,
  Input,
  Select,
  Skeleton,
  StatusBadge,
  toast,
  useFocusTargets,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import {
  listTallyConnectors,
  mapTallyCompany,
  registerTallyConnector,
  retireTallyConnectorKey,
  revokeTallyConnector,
  rotateTallyConnectorKey,
  unmapTallyCompany,
} from '../../actions/tally';
import { momentValues } from '../date-time';
import type { ConfirmCommand as ConfirmCommandType } from '../screens/confirm-dialog';
import { FailureMessage } from '../screens/failure';
import { formText } from '../screens/form-data';
import { useCommand, useQuery } from '../screens/use-command';
import { ReadAgainButton } from './read-again-button';

/** The question before a key, a link or a connector is turned off, fetched when first asked. */
const ConfirmCommand = dynamic(
  () => import('../screens/confirm-dialog').then((m) => m.ConfirmCommand),
  { loading: () => null },
) as typeof ConfirmCommandType;

interface Company {
  id: number;
  name: string;
}

/** A key made just now, shown once: whose it is and the key itself. */
interface ShownKey {
  connectorId: string;
  name: string;
  key: string;
  rotated: boolean;
}

/**
 * Admin › Integrations › Tally (TC2, docs/03-roadmap-appendix/phase5.md §6.3): set up the connector
 * that runs on the office computer beside Tally (its key shown once), link each Tally company to
 * one of the group's companies, make a new key and turn the old one off, and turn a connector off.
 * What stops says so and asks first. A connector serves the whole group, so all but the links are
 * offered only in a request for every company (ADR 0016); otherwise the screen says to choose All
 * companies, or who can. An Executive's screen (`admin.integrations.write`).
 */
export function TallyConnectorsScreen({
  companies,
  coversGroup,
  canChooseAll,
}: {
  companies: readonly Company[];
  /** Whether the request is for every company of the group. */
  coversGroup: boolean;
  /** Whether the person is showing one company of several, and may choose All companies. */
  canChooseAll: boolean;
}) {
  const t = useTranslations('tallyConnectors');
  const id = useId();
  const { load, failure } = useQuery<TallyConnectorDto[]>();
  const [connectors, setConnectors] = useState<TallyConnectorDto[] | undefined>();
  const [shown, setShown] = useState<ShownKey | undefined>();
  const register = useCommand(registerTallyConnector, 'tally:register');

  // Only the latest read lands, so a list read before a change never covers the change after it.
  const reads = useRef(0);
  const reload = useCallback(() => {
    const read = ++reads.current;
    load(
      () => listTallyConnectors(),
      (list) => {
        if (read === reads.current) setConnectors(list);
      },
    );
  }, [load]);

  /** A card's change: its connector as the command answered it at once, then the list again. */
  const changed = useCallback(
    (updated?: TallyConnectorDto) => {
      if (updated !== undefined) {
        setConnectors((list) => list?.map((c) => (c.id === updated.id ? updated : c)));
      }
      reload();
    },
    [reload],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (register.pending) return;
    const form = e.currentTarget;
    const name = formText(new FormData(form), 'name');
    register.run({ name }, (made) => {
      setShown({
        connectorId: made.connector.id,
        name: made.connector.name,
        key: made.key,
        rotated: false,
      });
      form.reset();
      reload();
    });
  }

  return (
    <div className="flex flex-col gap-8">
      {shown === undefined ? null : (
        <KeyShownOnce
          shown={shown}
          onDone={() => {
            setShown(undefined);
          }}
        />
      )}
      {coversGroup ? (
        <section aria-labelledby={`${id}-new`} className="flex flex-col gap-3">
          <h2 id={`${id}-new`} className="text-h2">
            {t('newHeading')}
          </h2>
          <p className="text-text-muted text-sm">{t('newIntro')}</p>
          <form onSubmit={submit} noValidate className="flex flex-col gap-2">
            <Field
              id={`${id}-name`}
              label={t('name')}
              helper={t('nameHelper')}
              actions={
                <Button type="submit" pending={register.pending}>
                  {t('register')}
                </Button>
              }
            >
              <Input name="name" required maxLength={80} autoComplete="off" />
            </Field>
            <FailureMessage failure={register.failure} />
          </form>
        </section>
      ) : (
        <p role="note" className="bg-info-soft border-border rounded-md border px-4 py-3">
          {canChooseAll ? t('groupNote') : t('groupAsk')}
        </p>
      )}
      <section aria-labelledby={`${id}-list`} className="flex flex-col gap-3">
        <h2 id={`${id}-list`} className="text-h2">
          {t('listHeading')}
        </h2>
        {connectors === undefined ? (
          failure === undefined ? (
            <Skeleton className="h-40 w-full" />
          ) : (
            <FailureMessage failure={failure} />
          )
        ) : connectors.length === 0 ? (
          <EmptyState message={t('none')} />
        ) : (
          <ul className="flex flex-col gap-6" aria-label={t('listHeading')}>
            {connectors.map((c) => (
              <ConnectorCard
                key={c.id}
                connector={c}
                companies={companies}
                coversGroup={coversGroup}
                onKey={setShown}
                onChanged={changed}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/** The key just made, with what the office computer's setup asks for, shown this once. */
function KeyShownOnce({ shown, onDone }: { shown: ShownKey; onDone: () => void }) {
  const t = useTranslations('tallyConnectors');
  return (
    <div role="status" className="border-border bg-card flex flex-col gap-2 rounded-md border p-4">
      <p className="font-semibold">
        {shown.rotated ? t('keyRotated', { name: shown.name }) : t('keyMade', { name: shown.name })}
      </p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-text-muted">{t('connectorNumber')}</dt>
        <dd>
          <code data-dynamic className="font-mono break-all">
            {shown.connectorId}
          </code>
        </dd>
        <dt className="text-text-muted">{t('key')}</dt>
        <dd>
          <code data-dynamic className="bg-muted rounded-sm px-2 py-1 font-mono break-all">
            {shown.key}
          </code>
        </dd>
      </dl>
      <p className="text-text-muted text-sm">{t('keyOnce')}</p>
      <div>
        <Button variant="secondary" size="sm" onClick={onDone}>
          {t('keyCopied')}
        </Button>
      </div>
    </div>
  );
}

/** What the card asks before it stops something, and what it sends once the answer is yes. */
interface Asking {
  /** The button that asked, by its key in the card's focus targets. */
  button: string;
  title: string;
  body: string;
  confirm: string;
  /** What is said once it is done. */
  done: string;
  send: (input: undefined, idempotencyKey?: unknown) => ReturnType<typeof revokeTallyConnector>;
}

function ConnectorCard({
  connector,
  companies,
  coversGroup,
  onKey,
  onChanged,
}: {
  connector: TallyConnectorDto;
  companies: readonly Company[];
  coversGroup: boolean;
  onKey: (shown: ShownKey) => void;
  onChanged: (updated?: TallyConnectorDto) => void;
}) {
  const t = useTranslations('tallyConnectors');
  const id = useId();
  const rotate = useCommand(rotateTallyConnectorKey, `tally:rotate:${connector.id}`);
  const map = useCommand(mapTallyCompany, `tally:map:${connector.id}`);
  const [asking, setAsking] = useState<Asking | undefined>();
  const buttons = useFocusTargets<string>();
  const heading = useRef<HTMLHeadingElement>(null);
  const live = connector.revokedAt === null;
  const next = connector.nextKeyHint;
  // Refused, perhaps because a colleague changed the connector first: the card shows it as it is.
  const refusal = rotate.failure ?? map.failure;
  const readAgain = useEffectEvent(() => {
    onChanged();
  });
  useEffect(() => {
    if (refusal !== undefined) readAgain();
  }, [refusal]);
  const companyName = (entityId: number) =>
    companies.find((c) => c.id === entityId)?.name ?? t('otherCompany');

  function linkCompany(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault();
    if (map.pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    map.run(
      {
        connectorId: connector.id,
        tallyCompany: formText(data, 'tallyCompany'),
        entityId: Number(formText(data, 'entityId')),
      },
      (updated) => {
        toast.success(t('linked'));
        form.reset();
        onChanged(updated);
      },
    );
  }

  return (
    <li className="border-border flex flex-col gap-4 rounded-md border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {/* Takes focus once the button that asked has gone with what it turned off. */}
          <h3 ref={heading} tabIndex={-1} className="text-h3">
            {connector.name}
          </h3>
          <span className="text-text-muted text-sm">
            {t('endsWith', { hint: connector.keyHint })}
          </span>
          {connector.nextKeyHint === null ? null : (
            <span className="text-text-muted text-sm">
              {t('newEndsWith', { hint: connector.nextKeyHint })}
            </span>
          )}
          <span className="text-text-muted text-sm">
            {connector.lastHeartbeatAt === null
              ? t('neverCheckedIn')
              : t.rich('lastCheckIn', momentValues(connector.lastHeartbeatAt))}
          </span>
          {connector.connectorVersion === null ? null : (
            <span className="text-text-muted text-sm">
              {t('version', { version: connector.connectorVersion })}
            </span>
          )}
        </div>
        {!live ? (
          <StatusBadge tone="neutral">{t('off')}</StatusBadge>
        ) : coversGroup ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              pending={rotate.pending}
              onClick={() => {
                rotate.run({ connectorId: connector.id }, (made) => {
                  onKey({
                    connectorId: made.connector.id,
                    name: made.connector.name,
                    key: made.key,
                    rotated: true,
                  });
                  onChanged(made.connector);
                });
              }}
            >
              {t('rotate')}
            </Button>
            {next === null ? null : (
              <Button
                variant="secondary"
                size="sm"
                ref={buttons.ref('retire')}
                onClick={() => {
                  setAsking({
                    button: 'retire',
                    title: t('retireTitle'),
                    body: t('retireBody', {
                      name: connector.name,
                      hint: connector.keyHint,
                      newHint: next,
                    }),
                    confirm: t('retire'),
                    done: t('oldKeyOff'),
                    // The keys the question names: another pair by now is refused.
                    send: (_, key) =>
                      retireTallyConnectorKey(
                        {
                          connectorId: connector.id,
                          keyHint: connector.keyHint,
                          nextKeyHint: next,
                        },
                        key,
                      ),
                  });
                }}
              >
                {t('retire')}
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              ref={buttons.ref('revoke')}
              aria-label={t('revokeLabel', { name: connector.name })}
              onClick={() => {
                setAsking({
                  button: 'revoke',
                  title: t('revokeTitle', { name: connector.name }),
                  body: t('revokeBody'),
                  confirm: t('revoke'),
                  done: t('revoked', { name: connector.name }),
                  send: (_, key) => revokeTallyConnector({ connectorId: connector.id }, key),
                });
              }}
            >
              {t('revoke')}
            </Button>
          </div>
        ) : null}
      </div>
      <FailureMessage failure={rotate.failure} />
      <div className="flex flex-col gap-2">
        <h4 className="font-semibold">{t('companiesHeading')}</h4>
        {connector.companies.length === 0 ? (
          <p className="text-text-muted text-sm">{t('noCompanies')}</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y" aria-label={t('companiesHeading')}>
            {connector.companies.map((m) => {
              const link = `${String(m.entityId)}-${m.tallyCompany}`;
              return (
                <li key={link} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>
                    {t('linkedTo', { tally: m.tallyCompany, company: companyName(m.entityId) })}
                  </span>
                  {live ? (
                    <div className="flex flex-wrap gap-2">
                      {/* G5: Tally restored from a backup, the company read again (INCIDENTS §40). */}
                      <ReadAgainButton
                        connectorId={connector.id}
                        entityId={m.entityId}
                        tallyCompany={m.tallyCompany}
                        companyName={companyName(m.entityId)}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        ref={buttons.ref(link)}
                        aria-label={t('unlinkLabel', {
                          tally: m.tallyCompany,
                          company: companyName(m.entityId),
                        })}
                        onClick={() => {
                          setAsking({
                            button: link,
                            title: t('unlinkTitle', { tally: m.tallyCompany }),
                            body: t('unlinkBody', { company: companyName(m.entityId) }),
                            confirm: t('unlink'),
                            done: t('unlinked'),
                            send: (_, key) =>
                              unmapTallyCompany(
                                {
                                  connectorId: connector.id,
                                  entityId: m.entityId,
                                  tallyCompany: m.tallyCompany,
                                },
                                key,
                              ),
                          });
                        }}
                      >
                        {t('unlink')}
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {live ? (
          <form onSubmit={linkCompany} noValidate className="flex flex-col gap-2">
            <Field id={`${id}-company`} label={t('company')}>
              <Select name="entityId" defaultValue={String(companies[0]?.id ?? '')}>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              id={`${id}-tally`}
              label={t('tallyCompany')}
              helper={t('tallyCompanyHelper')}
              actions={
                <Button type="submit" pending={map.pending}>
                  {t('link')}
                </Button>
              }
            >
              <Input name="tallyCompany" required maxLength={120} autoComplete="off" />
            </Field>
            <FailureMessage failure={map.failure} />
          </form>
        ) : null}
      </div>
      {asking === undefined ? null : (
        <ConfirmCommand
          title={asking.title}
          body={asking.body}
          confirm={asking.confirm}
          action={asking.send}
          input={undefined}
          returnFocusTo={() => [buttons.get(asking.button), heading.current]}
          onDone={(updated) => {
            setAsking(undefined);
            toast.success(asking.done);
            onChanged(updated);
          }}
          onRefused={onChanged}
          onClose={() => {
            setAsking(undefined);
          }}
        />
      )}
    </li>
  );
}
