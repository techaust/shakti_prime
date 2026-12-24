/**
 * The one table of icons (docs/08-design-system.md §6, Icons): one drawing for each screen, action
 * and state, so that a drawing means one thing everywhere. The parts read it by the names
 * below, never lucide's own, and the menu (`apps/web/src/nav.ts`) will when the shell is rebuilt; a
 * page loads only the icons it draws.
 *
 * An icon stands beside its word. Only eight may stand alone, each with a name for a screen
 * reader: Search, Agent Inbox, Notifications, Talk to Shakti, Help, More, Close and Calendar.
 */

/** The two sizes: 18 px in the menu and the top row, 16 px in a button, a row or a sentence. */
export const ICON_SIZE = { menu: 'size-4.5', inline: 'size-4' } as const;

// The menu's screens, area by area. An area may share the icon of its main screen.
export {
  House as HomeIcon,
  Handshake as SalesIcon,
  ListTodo as LeadsIcon,
  PhoneCall as CallingIcon,
  Handshake as ConvertingIcon,
  MessageSquareText as MessagesIcon,
  Contact as CustomersIcon,
  FileText as QuotesIcon,
  ShoppingCart as OrdersIcon,
  Tag as PricesIcon,
  Target as TargetsIcon,
  Boxes as StockIcon,
  Truck as DispatchIcon,
  Undo2 as ReturnsIcon,
  ClipboardCheck as StockCountsIcon,
  ShieldCheck as WarrantyIcon,
  ReceiptText as PurchasingIcon,
  Store as VendorsIcon,
  HardHat as ProjectsIcon,
  CalendarRange as VisitScheduleIcon,
  FileCheck as PapersIcon,
  IndianRupee as MoneyIcon,
  HandCoins as DealerCreditIcon,
  Wallet as ExpensesIcon,
  Link2 as TallyIcon,
  PiggyBank as JobCostsIcon,
  UsersRound as PeopleIcon,
  UserRoundCheck as AttendanceIcon,
  TreePalm as LeaveIcon,
  Star as IncentivesIcon,
  FileSpreadsheet as SalarySheetsIcon,
  Library as KnowledgeIcon,
  MessageCircleQuestion as AskIcon,
  BookCheck as PlaybookIcon,
  ChartColumn as ReportsIcon,
  Settings as SettingsIcon,
  Building2 as CompanyIcon,
  Menu as MenuIcon,
} from 'lucide-react';

// A thing on a screen: an item, what an assistant wrote or does, a PIN code and its place.
export { Package as ItemIcon, Bot as AssistantIcon, MapPin as PinCodeIcon } from 'lucide-react';

// What a button does.
export {
  Plus as AddIcon,
  Pencil as ChangeIcon,
  Phone as CallIcon,
  Send as SendIcon,
  Camera as PhotoIcon,
  Signature as SignIcon,
  Printer as PrintIcon,
  Download as DownloadIcon,
  Eye as LookIcon,
  Navigation as DirectionsIcon,
  RefreshCw as TryAgainIcon,
  RotateCcw as UndoIcon,
  SlidersHorizontal as FiltersIcon,
  LogOut as SignOutIcon,
  Minus as LessIcon,
} from 'lucide-react';

// What a state says, always beside its words.
export {
  CircleAlert as NeedsYouIcon,
  Clock as WaitsIcon,
  Check as DoneIcon,
  TriangleAlert as WentWrongIcon,
  Info as GoodToKnowIcon,
  LockKeyhole as NotYoursIcon,
  TrendingUp as MoreThanBeforeIcon,
  TrendingDown as LessThanBeforeIcon,
} from 'lucide-react';

// The eight that may stand without a word, each named for a screen reader.
export {
  Search as SearchIcon,
  Inbox as InboxIcon,
  Bell as NotificationsIcon,
  Mic as TalkIcon,
  CircleQuestionMark as HelpIcon,
  Ellipsis as MoreIcon,
  X as CloseIcon,
  CalendarClock as DateIcon,
} from 'lucide-react';

// Which way a thing opens or a list goes.
export {
  ChevronDown as OpenDownIcon,
  ChevronRight as OpenIcon,
  ChevronLeft as BackIcon,
  ChevronUp as RisingIcon,
  ChevronsUpDown as SortableIcon,
} from 'lucide-react';
