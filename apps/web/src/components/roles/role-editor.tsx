'use client';

import type { RoleGrantsDto, RolePermissionDto } from '@shakti/contracts';
import { Button, Input, Select, toast } from '@shakti/ui';
import { SearchIcon } from '@shakti/ui/icons';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ModuleNameKey, PermissionNameKey } from '../../i18n/types';
import {
  byModule,
  changedChoices,
  choicesFor,
  costWarning,
  grantsOf,
  initialChoices,
  isScopeChoice,
  permissionMessageKey,
  roleViewOf,
  type Choices,
  type RoleView,
  type ScopeChoice,
} from '../../screens/roles';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import { PageLayout } from '../shell/page-layout';
import { onDemand } from '../companies/on-demand';

/** The question before a save, fetched when the Executive first saves rather than with the page. */
const SaveRoleDialog = onDemand(
  () => import('./save-role-dialog').then((m) => m.SaveRoleDialog),
  (props) => {
    props.onClose();
  },
);

const VIEWS: readonly RoleView[] = ['can', 'not', 'locked'];
const viewOfHash = (hash: string): RoleView => VIEWS.find((view) => hash === `#${view}`) ?? 'can';

/**
 * One staff role's permissions (docs/03-roadmap-appendix/phase1.md §6.2) in three views: what it can
 * do, what it is not given, and what is not its to choose, with why. Each choice offers only the
 * scopes the permission honours. A changed one stays where it is, marked with what it was, until
 * Save, which asks with the list of changes and how many people are signed out. Leaving with
 * changes not saved asks first. From one company of several the page is to read, and says why.
 */
export function RoleEditor({
  initial,
  holdsRole,
  badge,
  notice,
}: {
  initial: RoleGrantsDto;
  holdsRole: boolean;
  /** Since when the role differs from how it was set up; drawn by the server's page, as `notice`. */
  badge?: ReactNode;
  /** Why nothing can be changed from here. */
  notice?: ReactNode;
}) {
  const t = useTranslations('adminRoles');
  const names = useTranslations('roles');
  const permissionName = usePermissionName();
  const router = useRouter();
  const [saved, setSaved] = useState<Choices>(() => initialChoices(initial.permissions));
  const [chosen, setChosen] = useState<Choices>(saved);
  const [version, setVersion] = useState(initial.version);
  const [confirming, setConfirming] = useState(false);
  const [view, setView] = useState<RoleView>('can');
  const [words, setWords] = useState('');
  const saveButton = useRef<HTMLButtonElement>(null);
  const changed = changedChoices(initial.permissions, saved, chosen);
  const guard = useLeaveGuard(changed.length > 0);

  // The view is in the address after its #, so that Back returns to the one before and leaving the
  // page is never asked about for it.
  useEffect(() => {
    const follow = () => {
      setView(viewOfHash(window.location.hash));
    };
    follow();
    window.addEventListener('hashchange', follow);
    return () => {
      window.removeEventListener('hashchange', follow);
    };
  }, []);

  const typed = words.trim().toLowerCase();
  const found = initial.permissions.filter((p) =>
    permissionName(p.key).toLowerCase().includes(typed),
  );
  const inView = (which: RoleView) => found.filter((p) => roleViewOf(p, saved) === which);
  const shown = inView(view);
  const roleName = names(initial.role.key);

  const tabs = (
    <PageTabs label={t('views.label')}>
      {VIEWS.map((which) => (
        <PageTab
          key={which}
          href={`#${which}`}
          current={which === view}
          count={inView(which).length}
        >
          {t(`views.${which === 'locked' && initial.role.key === 'executive' ? 'kept' : which}`)}
        </PageTab>
      ))}
    </PageTabs>
  );
  const page = {
    title: roleName,
    description: t('people', { count: initial.role.holderCount }),
    back: { href: '/admin/roles', label: t('back') } as const,
    badge,
    tabs,
  };
  const body = (
    <>
      {notice}
      <p className="text-text-muted">{t('roleIntro')}</p>
      <span className="relative flex w-full max-w-80">
        <SearchIcon
          aria-hidden
          className="text-text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
        />
        <Input
          type="search"
          value={words}
          aria-label={t('find')}
          placeholder={t('find')}
          onChange={(e) => {
            setWords(e.target.value);
          }}
          className="pl-9"
        />
      </span>
      {shown.length === 0 ? (
        <p role="status" className="text-text-muted">
          {found.length === 0 ? t('findNone') : typed === '' ? t(`none.${view}`) : t('findNone')}
        </p>
      ) : (
        byModule(shown).map((group) => (
          <Section key={group.module} title={t(`modules.${group.module as ModuleNameKey}`)}>
            <ul className="border-border border-t">
              {group.permissions.map((p) => (
                <PermissionRow
                  key={p.key}
                  permission={p}
                  name={permissionName(p.key)}
                  value={chosen[p.key] ?? 'none'}
                  was={saved[p.key] ?? 'none'}
                  readOnly={!initial.groupScope}
                  onChange={(value) => {
                    setChosen((all) => ({ ...all, [p.key]: value }));
                  }}
                />
              ))}
            </ul>
          </Section>
        ))
      )}
    </>
  );

  if (!initial.groupScope) {
    return (
      <PageLayout {...page} width="form">
        {body}
      </PageLayout>
    );
  }
  const nothing = changed.length === 0 || undefined;
  return (
    <FormPage
      {...page}
      changes={changed.length}
      cancel={
        <Button
          variant="secondary"
          aria-disabled={nothing}
          onClick={() => {
            setChosen(saved);
          }}
        >
          {t('reset')}
        </Button>
      }
      // Said in the question that lists the changes.
      failure={null}
      save={
        <Button
          ref={saveButton}
          aria-disabled={nothing}
          onClick={() => {
            if (changed.length > 0) setConfirming(true);
          }}
        >
          {t('save')}
        </Button>
      }
    >
      {body}
      {guard.question}
      {confirming ? (
        <SaveRoleDialog
          roleKey={initial.role.key}
          roleName={roleName}
          grants={grantsOf(initial.permissions, chosen)}
          expectedVersion={version}
          changed={changed}
          holderCount={initial.role.holderCount}
          holdsRole={holdsRole}
          returnFocusTo={() => [saveButton.current]}
          onSaved={(result) => {
            setSaved(chosen);
            setVersion(result.version);
            setConfirming(false);
            toast.success(t('done', { role: roleName }));
            // The day it was changed, in the server's badge.
            router.refresh();
          }}
          onClose={() => {
            setConfirming(false);
          }}
        />
      ) : null}
    </FormPage>
  );
}

function usePermissionName() {
  const t = useTranslations('adminRoles.permissions');
  return (key: string) => t(permissionMessageKey(key) as PermissionNameKey);
}

function PermissionRow({
  permission,
  name,
  value,
  was,
  readOnly,
  onChange,
}: {
  permission: RolePermissionDto;
  name: string;
  value: ScopeChoice;
  was: ScopeChoice;
  readOnly: boolean;
  onChange: (value: ScopeChoice) => void;
}) {
  const t = useTranslations('adminRoles');
  const id = `grant-${permissionMessageKey(permission.key)}`;
  const { locked } = permission;
  const warning = costWarning(permission.key);
  const note = 'text-body-dense block';
  const text = readOnly || locked !== null;
  return (
    <li className="border-border grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-4 border-b py-2">
      <div className="min-w-0 break-words">
        {text ? <span>{name}</span> : <label htmlFor={id}>{name}</label>}
        <span id={`${id}-note`}>
          {value === was ? null : (
            <span className={`text-warning ${note}`}>
              {was === 'none' ? t('wasNone') : t('was', { scope: t(`scope.${was}`) })}
            </span>
          )}
          {locked === null ? null : (
            <span className={`text-text-muted ${note}`}>{t(`locked.${locked}`)}</span>
          )}
          {warning === undefined || locked !== null ? null : (
            <span className={`text-text-muted ${note}`}>{t(warning)}</span>
          )}
        </span>
      </div>
      {text ? (
        <span className="text-text-muted text-right">{t(`scope.${value}`)}</span>
      ) : (
        <Select
          id={id}
          aria-describedby={`${id}-note`}
          value={value}
          onChange={(e) => {
            const next = e.currentTarget.value;
            if (isScopeChoice(next)) onChange(next);
          }}
        >
          {choicesFor(permission).map((choice) => (
            <option key={choice} value={choice}>
              {t(`scope.${choice}`)}
            </option>
          ))}
        </Select>
      )}
    </li>
  );
}
