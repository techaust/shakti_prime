'use client';

import { Button, Field, Select, StatusBadge, type FocusTargets } from '@shakti/ui';
import { FailedState } from '@shakti/ui/failed-state';
import { FilterToggle } from '@shakti/ui/filter-toggle';
import { MoreMenu, type MoreItem } from '@shakti/ui/more-menu';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { FormSkeleton } from '@shakti/ui/skeletons';
import type { Route } from 'next';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
} from 'react';
import { useErrorWords } from '../../i18n/use-error-words';
import { FailureMessage } from '../screens/failure';
import { leavesFor } from '../screens/leaving';
import type { CommandFailure } from '../screens/use-command';
import { useLeaveGuard } from '../screens/use-leave-guard';
import { FormPage } from '../shell/form-page';
import type { CompanyInView } from '../../screens/setting-company';
import { PageLayout } from '../shell/page-layout';
import type { CompanyOption } from './hr-text';
import { morePlace } from './setting-lists';

// The parts HR's five settings share, so that each is read and changed the same way.

/** The name of a setting that belongs to every company, in a form's values. */
export const EVERY_COMPANY = 'group';

/** A row's own name, with whose it is under it, and that it is out of use. */
export function SettingName({
  name,
  detail,
  notInUse = false,
}: {
  name: string;
  detail: ReactNode;
  notInUse?: boolean;
}) {
  const t = useTranslations('hr.settings');
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 font-semibold break-words">{name}</span>
        {notInUse ? <StatusBadge tone="neutral">{t('notInUse')}</StatusBadge> : null}
      </span>
      <span className="text-text-muted text-body-dense font-normal">{detail}</span>
    </span>
  );
}

/** What a row does: its one button, and the rest under More, each with the row's name in its own. */
export function RowActions({
  name,
  label,
  spoken,
  onPress,
  items,
  place,
  places,
  linkAs,
}: {
  name: string;
  label: string;
  /** The button's whole name, which begins with its words. */
  spoken: string;
  onPress: () => void;
  items: readonly MoreItem[];
  /** Files both buttons, so that the focus comes back to the one that was pressed. */
  place: string;
  places: FocusTargets<string>;
  /** The link of an item that opens a page. */
  linkAs?: ComponentProps<typeof MoreMenu>['linkAs'];
}) {
  const common = useTranslations('common');
  return (
    // On a card at twice the text the two stand under each other; a table keeps them in one line.
    <span className="inline-flex flex-wrap items-center gap-2 @md:flex-nowrap">
      <Button ref={places.ref(place)} variant="secondary" aria-label={spoken} onClick={onPress}>
        {label}
      </Button>
      <MoreMenu
        buttonRef={places.ref(morePlace(place))}
        label={common('rowActions', { name })}
        failed={common('openFailed')}
        items={items}
        {...(linkAs === undefined ? {} : { linkAs })}
      />
    </span>
  );
}

/** A link to a place on the map, in a window of its own that is not told where it came from. */
export function MapLink(props: ComponentProps<'a'>) {
  return <a {...props} target="_blank" rel="noopener noreferrer" />;
}

/**
 * The companies of a setting that belongs to one company, as the page's tabs: the address holds
 * the company, so Back and a shared link keep it. A person who views one company sees none.
 */
export function CompanyTabs({
  companies,
  current,
  hrefOf,
}: {
  companies: readonly CompanyInView[];
  current: number;
  hrefOf: (company: number) => Route;
}) {
  const t = useTranslations('hr.settings');
  if (companies.length < 2) return null;
  return (
    <PageTabs label={t('companies')}>
      {companies.map(({ id, name }) => (
        <PageTab key={id} current={id === current} asChild>
          <Link href={hrefOf(id)}>{name}</Link>
        </PageTab>
      ))}
    </PageTabs>
  );
}

/** Shows the rows that are not in use, when a page has any. */
export function NotInUseFilter({
  count,
  on,
  onChange,
}: {
  count: number;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const t = useTranslations('hr.settings');
  if (count === 0) return null;
  return (
    <div>
      <FilterToggle on={on} onChange={onChange} count={count}>
        {t('notInUse')}
      </FilterToggle>
    </div>
  );
}

/**
 * What a form says by itself once it is so. Its place is always there, so that a screen reader says
 * it as it comes, and takes no room while it is empty.
 */
export function FormNote({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="empty:-mt-5">
      {children}
    </div>
  );
}

/** Why a row that every company shares has no button here, and who can change it. */
export function SharedRowsNote({ canChooseAll }: { canChooseAll: boolean }) {
  const t = useTranslations('hr.settings');
  return <p className="text-text-muted">{t(canChooseAll ? 'sharedChoose' : 'sharedAsk')}</p>;
}

/** The list on the page is the one read before: why it could not be read again, and Try again. */
export function NotFresh({
  failure,
  pending,
  onRetry,
}: {
  failure: CommandFailure | undefined;
  pending: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('hr.settings');
  const common = useTranslations('common');
  const words = useErrorWords(failure?.error);
  if (failure === undefined) return null;
  return (
    <div role="alert">
      <NoticeBand
        tone="failed"
        title={t('notFresh')}
        detail={words(failure.error, { reference: failure.reference })}
        action={
          <Button variant="secondary" pending={pending} onClick={onRetry}>
            {common('tryAgain')}
          </Button>
        }
      />
    </div>
  );
}

/**
 * Who a setting is for: every company or one. It is always chosen, never filled in; where there is
 * one answer only, or the row exists already and keeps its company, it is said as text.
 */
export function WhoFor({
  id,
  value,
  fixed,
  companies,
  missing,
  onChoose,
}: {
  id: string;
  value: string;
  /** Whose an existing row is, which never changes. */
  fixed?: string | undefined;
  companies: readonly CompanyOption[];
  missing: boolean;
  onChoose: (value: string) => void;
}) {
  const t = useTranslations('hr.settings');
  const only = companies.length === 1 ? companies[0]?.name : undefined;
  const said = fixed ?? only;
  if (said !== undefined) {
    return (
      <dl className="flex flex-col gap-0.5">
        <dt className="text-text-muted font-medium">{t('who')}</dt>
        <dd>{said}</dd>
      </dl>
    );
  }
  return (
    <Field id={id} label={t('who')} error={missing ? t('whoMissing') : undefined}>
      <Select
        value={value}
        onChange={(event) => {
          onChoose(event.currentTarget.value);
        }}
      >
        <option value="" disabled>
          {t('whoChoose')}
        </option>
        {companies.map((c) => (
          <option key={companyValue(c)} value={companyValue(c)}>
            {c.name}
          </option>
        ))}
      </Select>
    </Field>
  );
}

const companyValue = (c: CompanyOption) => (c.id === null ? EVERY_COMPANY : String(c.id));

/** What a new row starts with: the one company there is, else nobody chosen yet. */
export const whoAtFirst = (companies: readonly CompanyOption[]): string =>
  companies.length === 1 && companies[0] !== undefined ? companyValue(companies[0]) : '';

/** The company a choice stands for; null is every company. */
export const companyOf = (value: string): number | null =>
  value === EVERY_COMPANY ? null : Number(value);

/**
 * The first box with something wrong takes the focus, as its sentence shows under it. A box goes
 * by its id, and a choice of radio buttons by their name.
 */
export function goToProblem(problems: Readonly<Record<string, unknown>>): boolean {
  const id = Object.keys(problems).find((key) => problems[key] !== undefined);
  if (id === undefined) return false;
  const box = document.getElementById(id) ?? document.querySelector<HTMLElement>(`[name="${id}"]`);
  box?.focus();
  return true;
}

/**
 * A setting's form as a page of its own: the frame's `FormPage` with Save and Cancel, what is not
 * saved yet, the question before it is left, and what went wrong. It opens at its top with the
 * keyboard in it.
 */
export function SettingForm({
  title,
  description,
  back,
  changes,
  pending,
  submitLabel,
  failure,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: ReactNode;
  back: { href: Route; label: string };
  changes: number;
  pending: boolean;
  submitLabel: string;
  /** What no box of the form shows by itself. */
  failure: CommandFailure | undefined;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const common = useTranslations('common');
  const guard = useLeaveGuard(changes > 0);
  const form = useRef<HTMLFormElement>(null);
  const leave = useEffectEvent(() => {
    if (!pending) guard.ask(onClose);
  });
  useEffect(() => {
    window.scrollTo(0, 0);
    form.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    // The way back does what Cancel does, so that both leave the same history and the same focus.
    // Heard before the guard, which listens once something is changed and asks for links itself.
    const listener = new AbortController();
    window.addEventListener(
      'click',
      (event) => {
        const link =
          event.target instanceof Element &&
          event.target.closest<HTMLAnchorElement>('[data-form-page] a[href]');
        if (!link || link.getAttribute('href') !== back.href) return;
        if (leavesFor(event, link, window.location) === undefined) return;
        event.preventDefault();
        leave();
      },
      { capture: true, signal: listener.signal },
    );
    return () => {
      listener.abort();
    };
  }, [back.href]);
  return (
    <FormPage
      title={title}
      description={description}
      back={back}
      // The other settings of the line are no views of this form.
      tabs={<></>}
      changes={changes}
      cancel={
        <Button
          variant="secondary"
          onClick={() => {
            if (!pending) guard.ask(onClose);
          }}
        >
          {common('cancel')}
        </Button>
      }
      failure={<FailureMessage failure={failure} />}
      save={
        <Button type="submit" form={SETTING_FORM} pending={pending}>
          {submitLabel}
        </Button>
      }
    >
      <form
        ref={form}
        id={SETTING_FORM}
        aria-label={title}
        tabIndex={-1}
        noValidate
        className="flex flex-col gap-5 outline-none!"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) onSubmit();
        }}
      >
        {children}
      </form>
      {guard.question}
    </FormPage>
  );
}

const SETTING_FORM = 'setting-form';

/**
 * A form that is fetched apart from its list: early, once the list is drawn, so that it opens with
 * no signal too. Until it is here its shape stands in its place, and Try again when it could not
 * come.
 */
export function useFetchedForm<P>(load: () => Promise<ComponentType<P>>, wanted: boolean) {
  const [Form, setForm] = useState<ComponentType<P>>();
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const asked = useRef(load);
  const missing = Form === undefined;
  useEffect(() => {
    if (!missing) return undefined;
    let current = true;
    asked.current().then(
      (part) => {
        if (current) setForm(() => part);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
    // Asked again when the form is opened and it did not come before.
  }, [missing, wanted, tries]);
  return {
    Form,
    failed: failed && missing,
    retry: () => {
      setFailed(false);
      setTries((n) => n + 1);
    },
  };
}

/** In the place of a form that is on its way or could not come. */
export function FormComing({
  title,
  back,
  failed,
  onRetry,
}: {
  title: string;
  back: { href: Route; label: string };
  failed: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations('hr.settings');
  const common = useTranslations('common');
  return (
    <PageLayout title={title} back={back} tabs={<></>} width="form">
      {failed ? (
        <FailedState
          title={t('formFailed')}
          detail={common('openFailed')}
          retryLabel={common('tryAgain')}
          onRetry={onRetry}
        />
      ) : (
        <FormSkeleton label={t('formLoading')} />
      )}
    </PageLayout>
  );
}
