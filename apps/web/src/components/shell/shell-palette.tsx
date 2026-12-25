'use client';

import {
  Button,
  CommandPalette,
  EmptyState,
  type PaletteGroup,
  type PaletteItem,
} from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import {
  BellRing,
  CircleQuestionMark,
  Contact,
  FileText,
  FileUp,
  HardHat,
  KeyRound,
  MailPlus,
  ShoppingCart,
  Store,
  UserCheck,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { searchPalette, type PaletteAnswer } from '../../actions/search';
import { dialledPhone, handOverPhone } from '../../calls/new-lead-phone';
import { SEARCH_MAX_CHARS, SEARCH_MIN_CHARS } from '../../screens/contract-values';
import { formatCount } from '../../screens/format';
import {
  actionEntries,
  listedCount,
  PALETTE_ACTIONS,
  PALETTE_DEBOUNCE_MS,
  paletteSections,
  searchText,
  type OwnScreen,
  type PageEntry,
  type PaletteAction,
  type PaletteEntry,
  type PaletteSection,
  type SearchReach,
} from '../../screens/palette';
import { noSignal } from '../screens/leaving';
import { openHelp } from '../help/open-help';
import { leaveIfSignedOut } from '../screens/use-command';
import { useBackCloses } from './back-closes';
import { leavePage } from './leave-page';
import { entryIconId, MenuIcon } from './menu-icon';
import type { ShellNavEntry } from './nav-entry';
import type { StaffMenuEntry } from './staff-menu';

const ACTION_ICONS: Record<PaletteAction['id'], typeof UserPlus> = {
  'new-lead': UserPlus,
  'walk-in': UserCheck,
  'new-import': FileUp,
  invite: MailPlus,
};

const OWN_ICONS: Record<OwnScreen['id'], typeof UserPlus> = {
  help: CircleQuestionMark,
  profile: KeyRound,
  'notification-settings': BellRing,
};

const INPUT_LABELS = {
  customers: 'paletteInput',
  records: 'paletteInputRecords',
  pages: 'paletteInputPages',
} as const satisfies Record<SearchReach, string>;

/** What to try when nothing matches, by what the box can find for this person. */
const HINT_LABELS = {
  customers: 'paletteHint',
  records: 'paletteHintRecords',
  pages: 'paletteHintPages',
} as const satisfies Record<SearchReach, string>;

/** The screens a person works in every day that the empty box offers: their pins, or as many. */
const WORK_LINES = 4;

const FOUND_ICONS = {
  customer: Contact,
  quote: FileText,
  order: ShoppingCart,
  project: HardHat,
  vendor: Store,
  person: UserRound,
  staff: UserRound,
} as const;

/** The menu screens whose own icon stands for a record of theirs. */
const FOUND_MENU_ICONS = {
  dispatch: 'inventory-dispatch',
  purchaseOrder: 'procurement',
  // H4: a serial by its last characters, drawn with the stock screen's own menu icon.
  serial: 'inventory-stock',
} as const;

function iconOf(entry: PaletteEntry<ShellNavEntry>, sprite: string) {
  switch (entry.kind) {
    case 'page':
      return <MenuIcon sprite={sprite} id={entry.item.id} />;
    case 'dispatch':
    case 'purchaseOrder':
    case 'serial':
      return <MenuIcon sprite={sprite} id={FOUND_MENU_ICONS[entry.kind]} />;
    default: {
      const Icon =
        entry.kind === 'own'
          ? OWN_ICONS[entry.screen.id]
          : entry.kind === 'action'
            ? ACTION_ICONS[entry.action.id]
            : FOUND_ICONS[entry.kind];
      return <Icon aria-hidden />;
    }
  }
}

/** One search's answer, kept with the text it answers so a late reply never shows for newer text. */
type Answer = { q: string; answer: PaletteAnswer } | { q: string; failed: true };

/**
 * The shell's ⌘K palette (docs/08-design-system.md §6). An empty box offers the screens the person
 * works in and what they can start. Typing finds people and dealers, orders, quotes and projects
 * once two characters are there and typing pauses, and the screens and actions named by the text,
 * the best match first (`paletteSections()`). The box says what it finds for this person. How many
 * matches were found is read out in words; a search that failed is said above the screens that
 * match, with Try again, and one that finds the sign-in ended goes to sign-in, as the bell does;
 * nothing found offers to add a lead to whoever may, with the phone number that was typed.
 */
export function ShellPalette({
  open,
  onOpenChange,
  nav,
  work,
  iconSprite,
  actionIds,
  reach,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The screens the caller may open, from `shellNav()`. */
  nav: readonly ShellNavEntry[];
  /** The lines of the person's menu under Home, their pins first, from `staffMenu()`. */
  work: readonly StaffMenuEntry[];
  /** The versioned address of the menu's icon sprite, from `menuIconsHref()`. */
  iconSprite: string;
  /** The ids of the actions the caller's grants allow, from `visibleActions()`. */
  actionIds: readonly string[];
  /** What the caller finds besides pages, from `searchReach()`. */
  reach: SearchReach;
}) {
  const t = useTranslations('shell');
  const navLabel = useTranslations('nav');
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<Answer | undefined>();
  const [tries, setTries] = useState(0);

  function change(isOpen: boolean) {
    onOpenChange(isOpen);
    if (!isOpen) {
      setQuery('');
      setAnswer(undefined);
    }
  }
  useBackCloses(open, () => {
    change(false);
  });

  const typed = query.trim();
  const text = reach === 'pages' ? undefined : searchText(query);
  useEffect(() => {
    if (text === undefined || !open) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchPalette({ q: text }).then(
        (result) => {
          if (!current) return;
          if (!result.ok) leaveIfSignedOut(result.error);
          setAnswer(result.ok ? { q: text, answer: result.data } : { q: text, failed: true });
        },
        () => {
          if (current) setAnswer({ q: text, failed: true });
        },
      );
    }, PALETTE_DEBOUNCE_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [text, open, tries]);

  // Only an answer to the text in the box counts; anything else is still being looked up.
  const settled = text !== undefined && answer?.q === text ? answer : undefined;
  const { found, words } =
    settled !== undefined && 'answer' in settled
      ? settled.answer
      : { found: undefined, words: undefined };
  const failed = settled !== undefined && 'failed' in settled;
  const searching = text !== undefined && settled === undefined;

  const actions = PALETTE_ACTIONS.filter((a) => actionIds.includes(a.id));
  const nameOf = (entry: PageEntry<ShellNavEntry>): string => {
    switch (entry.kind) {
      case 'page':
        return navLabel(entry.item.label);
      case 'own':
        return t(entry.screen.label);
      case 'action':
        return t(`actions.${entry.action.label}`);
    }
  };
  const goTo = (href: Route) => () => {
    leavePage((stayed) => {
      // A link of the page is held by `NoSignalGuard`; this one goes by itself.
      if (noSignal()) stayed();
      else router.push(href);
    });
  };
  /** The help of the page the box stands over, once the box has closed and given the focus back. */
  const showHelp = () => {
    // Radix gives it back in a timer of its own, so this takes one more (`leavePage()`).
    setTimeout(() => {
      setTimeout(() => {
        openHelp(document.activeElement instanceof HTMLElement ? document.activeElement : null);
      });
    });
  };
  /** The form for a new lead; a phone number typed goes with it, and never in the address. */
  const addLead = (href: Route) => () => {
    const phone = dialledPhone(typed);
    if (phone === undefined) {
      goTo(href)();
      return;
    }
    leavePage((stayed) => {
      if (noSignal()) {
        stayed();
        return;
      }
      handOverPhone(phone);
      // A form of its own, as for a call: a form already open keeps what was typed in it otherwise.
      router.push(`${href}?call=${crypto.randomUUID()}` as Route);
    });
  };
  function toItem(entry: PaletteEntry<ShellNavEntry>): PaletteItem {
    const { href } = entry;
    const item = {
      id: entry.id,
      icon: iconOf(entry, iconSprite),
      onSelect: href === undefined ? showHelp : goTo(href),
    };
    if (entry.kind === 'page' || entry.kind === 'own' || entry.kind === 'action') {
      return { ...item, label: nameOf(entry) };
    }
    const said = words?.[entry.id];
    return said === undefined
      ? { ...item, label: '' }
      : { ...item, label: said.label, detail: said.hint };
  }

  const sections = paletteSections({ query, nav, actions, found, searching, nameOf });
  const named = sections.some((s) => s.id === 'goto' && s.entries.length > 0);
  const headings: Record<PaletteSection['id'], string> = {
    goto: t('paletteScreens'),
    actions: t('paletteStart'),
    people: t('palettePeople'),
    records: t('paletteRecords'),
    // The screens that only touch on the text, when a named one stands above them.
    more: t(named ? 'paletteMore' : 'paletteScreens'),
    moreActions: t('paletteStart'),
  };
  const groups: PaletteGroup[] =
    typed === ''
      ? [
          {
            id: 'work',
            heading: t('paletteWork'),
            prefiltered: true,
            items: work.slice(0, WORK_LINES).map((entry) => ({
              id: entry.key,
              label: t(`menu.${entry.key}`),
              icon: <MenuIcon sprite={iconSprite} id={entryIconId(entry.key)} />,
              onSelect: goTo(entry.href),
            })),
          },
          {
            id: 'start',
            heading: t('paletteStart'),
            prefiltered: true,
            items: actionEntries(actions).map(toItem),
          },
        ]
      : sections.map((section) => ({
          id: section.id,
          heading: headings[section.id],
          // Matched and put in order here, so the palette neither filters nor sorts them again.
          prefiltered: true,
          items: section.entries.map(toItem),
        }));

  const lead = actions.find((action) => action.id === 'new-lead');
  const nothing =
    searching || typed === '' ? (
      <EmptyMessage>{searching ? t('paletteSearching') : t('paletteEmptyBox')}</EmptyMessage>
    ) : reach !== 'pages' && text === undefined ? (
      <EmptyMessage>{t('filters.tooShort', { least: SEARCH_MIN_CHARS })}</EmptyMessage>
    ) : (
      <EmptyState
        title={t('paletteEmpty', { text: typed.slice(0, SEARCH_MAX_CHARS) })}
        message={t(HINT_LABELS[reach])}
        className="wrap-anywhere"
        action={
          lead === undefined ? undefined : (
            <Button
              onClick={() => {
                onOpenChange(false);
                addLead(lead.href)();
              }}
            >
              {t('paletteAddLead')}
            </Button>
          )
        }
      />
    );

  // What is listed is counted, screens among it, and not the records alone.
  const listed = listedCount(sections);
  const status = searching
    ? t('paletteSearching')
    : found === undefined
      ? undefined
      : t('paletteFound', { count: listed, shown: formatCount(listed) });

  return (
    <CommandPalette
      open={open}
      onOpenChange={change}
      groups={groups}
      title={t('paletteTitle')}
      inputLabel={t(INPUT_LABELS[reach])}
      closeLabel={t('paletteClose')}
      openLabel={t('paletteOpen')}
      keys={t.rich('paletteKeys', { key: (name) => <Key>{name}</Key> })}
      empty={nothing}
      query={query}
      onQueryChange={setQuery}
      {...(failed
        ? {
            notice: (
              <NoticeBand
                tone="failed"
                title={t('paletteSearchFailed')}
                detail={t(
                  sections.some((s) => s.entries.length > 0)
                    ? 'paletteSearchFailedScreens'
                    : 'paletteSearchFailedNothing',
                )}
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={(event) => {
                      // The button goes with the message: the box takes the keyboard's place back.
                      event.currentTarget
                        .closest('[role="dialog"]')
                        ?.querySelector<HTMLElement>('[role="combobox"]')
                        ?.focus();
                      setAnswer(undefined);
                      setTries((n) => n + 1);
                    }}
                  >
                    {t('partRetry')}
                  </Button>
                }
              />
            ),
          }
        : {})}
      {...(status === undefined ? {} : { status })}
    />
  );
}

/** One line in place of the list: it is looking, or waits for more letters. */
function EmptyMessage({ children }: { children: ReactNode }) {
  return <p className="text-text-muted px-4 py-8 text-center">{children}</p>;
}

/** The name of a key, as the line under the list shows it. */
function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="border-border text-text-muted rounded-sm border px-1.5 font-sans">
      {children}
    </kbd>
  );
}
