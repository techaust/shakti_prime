'use client';

import { CommandPalette, type PaletteGroup, type PaletteItem } from '@shakti/ui';
import {
  BellRing,
  Contact,
  FileText,
  FileUp,
  HardHat,
  KeyRound,
  MailPlus,
  ShoppingCart,
  Store,
  UserPlus,
  UserRound,
} from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { searchPalette, type PaletteAnswer } from '../../actions/search';
import { formatCount } from '../../screens/format';
import {
  foundCount,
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
import { useNoSignal } from '../screens/no-signal';
import { leavePage } from './leave-page';
import { MenuIcon } from './menu-icon';
import type { ShellNavEntry } from './nav-entry';

const ACTION_ICONS: Record<PaletteAction['id'], typeof UserPlus> = {
  'new-lead': UserPlus,
  'new-import': FileUp,
  invite: MailPlus,
};

const OWN_ICONS: Record<OwnScreen['id'], typeof UserPlus> = {
  profile: UserRound,
  'change-password': KeyRound,
  'notification-settings': BellRing,
};

const INPUT_LABELS = {
  customers: 'paletteInput',
  records: 'paletteInputRecords',
  pages: 'paletteInputPages',
} as const satisfies Record<SearchReach, string>;

const FOUND_ICONS = {
  customer: Contact,
  quote: FileText,
  order: ShoppingCart,
  project: HardHat,
  vendor: Store,
  person: UserRound,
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
 * The shell's ⌘K palette (docs/08-design-system.md §6): Go to the screens the caller may open,
 * Search the records they may read once two characters are typed and typing pauses, and the Actions
 * their grants allow, the best match first (`paletteSections()`). The box says what it finds for
 * this person. How many matches were found is read out in words; a search that failed is said on
 * the screen too, above whatever pages match.
 */
export function ShellPalette({
  open,
  onOpenChange,
  nav,
  iconSprite,
  actionIds,
  reach,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The screens the caller may open, from `shellNav()`. */
  nav: readonly ShellNavEntry[];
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
  const noSignal = useNoSignal();
  const [query, setQuery] = useState('');
  const [answer, setAnswer] = useState<Answer | undefined>();

  const text = reach === 'pages' ? undefined : searchText(query);
  useEffect(() => {
    if (text === undefined || !open) return;
    let current = true;
    const timer = setTimeout(() => {
      void searchPalette({ q: text }).then(
        (result) => {
          if (!current) return;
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
  }, [text, open]);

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
  const sections = paletteSections({ query, nav, actions, found, searching, nameOf });
  const headings: Record<PaletteSection['id'], string> = {
    goto: t('paletteGoto'),
    search: t('paletteSearch'),
    actions: t('paletteActions'),
    // The other pages, under their own heading when a named page or a record stands above them.
    more: sections.some((s) => s.id !== 'more' && s.entries.length > 0)
      ? t('paletteMore')
      : t('paletteGoto'),
  };

  function toItem(entry: PaletteEntry<ShellNavEntry>): PaletteItem {
    const item = {
      id: entry.id,
      icon: iconOf(entry, iconSprite),
      onSelect: () => {
        leavePage((stayed) => {
          // A link of the page is held by `NoSignalGuard`; this one goes by itself.
          if (noSignal()) stayed();
          else router.push(entry.href);
        });
      },
    };
    if (entry.kind === 'page' || entry.kind === 'own' || entry.kind === 'action') {
      return { ...item, label: nameOf(entry) };
    }
    return { ...item, label: '', ...words?.[entry.id] };
  }

  const groups: PaletteGroup[] = sections.map((section) => ({
    id: section.id,
    heading: headings[section.id],
    // Matched and put in order here, so the palette neither filters nor sorts them again.
    prefiltered: true,
    items: section.entries.map(toItem),
  }));

  const status = searching
    ? t('paletteSearching')
    : failed
      ? t('paletteSearchFailed')
      : found === undefined
        ? undefined
        : t('paletteFound', { count: foundCount(found), shown: formatCount(foundCount(found)) });

  return (
    <CommandPalette
      open={open}
      onOpenChange={(isOpen) => {
        onOpenChange(isOpen);
        if (!isOpen) {
          setQuery('');
          setAnswer(undefined);
        }
      }}
      groups={groups}
      title={t('paletteTitle')}
      inputLabel={t(INPUT_LABELS[reach])}
      emptyLabel={
        searching
          ? t('paletteSearching')
          : t(reach === 'pages' ? 'paletteEmptyPages' : 'paletteEmpty')
      }
      query={query}
      onQueryChange={setQuery}
      {...(failed ? { notice: t('paletteSearchFailed') } : {})}
      {...(status === undefined ? {} : { status })}
    />
  );
}
