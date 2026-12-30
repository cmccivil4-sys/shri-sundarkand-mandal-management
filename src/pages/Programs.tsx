import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  ArrowDownLeft,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowRight,
  ArrowUpNarrowWide,
  ArrowUpRight,
  Bell,
  Calendar,
  CalendarCheck2,
  CalendarDays,
  Clock,
  Edit2,
  ExternalLink,
  Eye,
  FolderClosed,
  LayoutList,
  Lock,
  MapPin,
  MessageCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Share2,
  Trash2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { SectionPageFrame } from '../components/common/SectionPageView';
import { IncomeForm } from '../components/income/IncomeForm';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { ReceiptShareModal } from '../components/ledger/ReceiptShareModal';
import { PathBookingPanel } from '../components/programs/PathBookingPanel';
import { EventCalendar } from '../components/programs/EventCalendar';
import {
  PROGRAM_EVENT_CATEGORY_OPTIONS,
  PROGRAM_RECURRENCE_OPTIONS,
  UNIFIED_CATEGORY_META_MAP,
  buildEventShareText,
  formatEventDateRangeMarathi,
  resolveProgramCategory,
  type ProgramEventCategory,
  type ProgramRecurrenceRule,
  type ProgramVisibility,
  type UnifiedCalendarCategory,
} from '../utils/eventCalendarSync';
import {
  createCloudProgram,
  uploadProgramImage,
  cleanupProgramImageUpload,
  deleteCloudProgram,
  listCloudPrograms,
  updateCloudProgram,
} from '../services/cloudProgramService';
import {
  cancelLedgerTransaction,
  getActiveMandalContext,
  listLedgerTransactions,
  toExpenseTransaction,
  toIncomeTransaction,
  type LedgerRow,
} from '../services/supabaseLedgerService';
import { CLOUD_DEFAULT_SETTINGS, getCloudSettings } from '../services/cloudSettingsService';
import { usePinVerification } from '../contexts/PinVerificationContext';
import type { MandalSettings, Program } from '../types/Transaction';
import { canShareOfficialReceipt } from '../utils/receiptShare';
import {
  ALLOWED_PROGRAM_STATUS_OPTIONS,
  PROGRAM_STATUS_META,
  canRescheduleProgram,
  canTransitionProgramStatus,
  filterProgramTransactionsByTab,
  getAllowedProgramStatusOptions,
  getProgramCounts,
  getProgramTransactions,
  groupProgramsByStatus,
  isProgramCompleted,
  isValidProgramStatus,
  summarizeProgramTransactions,
  validateProgramUpdateGuard,
  type ProgramFinancialSummary,
  type ProgramStatus,
} from '../utils/programs';
import {
  formatProgramPhotoSize,
  validateProgramPhotoFile,
} from '../utils/programPhotos';
import { getRolePermissions } from '../utils/rolePermissions';
import { isSafeExternalUrl } from '../utils/pathBooking';
import { formatShortNoticeDate } from '../utils/notifications';

interface ProgramStatusNoticeBoxProps {
  id: string;
  icon: LucideIcon;
  title: string;
  count: number;
  countAriaLabel: string;
  actionLabel: string;
  onAction: () => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  sortOrder: 'soonest' | 'newest' | 'oldest';
  onSortChange: (val: 'soonest' | 'newest' | 'oldest') => void;
  sortOptions?: ReadonlyArray<{ value: 'soonest' | 'newest' | 'oldest'; label: string }>;
  programs: Program[];
  emptyText: string;
  statusBadgeLabel: string;
  statusBadgeClass: string;
  onOpenDetail: (program: Program) => void;
  onShare: (program: Program) => void;
}

const ProgramStatusNoticeBox: React.FC<ProgramStatusNoticeBoxProps> = ({
  id,
  icon: HeaderIcon,
  title,
  count,
  countAriaLabel,
  actionLabel,
  onAction,
  searchQuery,
  onSearchChange,
  sortOrder,
  onSortChange,
  sortOptions = [
    { value: 'newest', label: 'नवीन आधी' },
    { value: 'oldest', label: 'जुने आधी' },
  ],
  programs,
  emptyText,
  statusBadgeLabel,
  statusBadgeClass,
  onOpenDetail,
  onShare,
}) => {
  const SortIcon = sortOrder === 'newest' ? ArrowDownWideNarrow : ArrowUpNarrowWide;

  return (
    <div
      id={id}
      className="flex h-full flex-col overflow-hidden rounded-2xl border-2 border-[#D7AD52] bg-white shadow-sm"
    >
      {/* Header strip matching reference screenshot */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5D8BF] bg-[#F5F2EC] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <HeaderIcon className="h-5 w-5 shrink-0 text-[#9B2C2C]" aria-hidden="true" />
          <h3 className="truncate text-base font-bold text-[#1F1A17] sm:text-lg">{title}</h3>
          <span
            className="rounded-md bg-[#7A231D] px-2 py-0.5 text-xs font-semibold tabular-nums text-[#FFF9EC]"
            aria-label={countAriaLabel}
          >
            {count}
          </span>
        </div>

        <button
          type="button"
          onClick={onAction}
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#D8C7A6] bg-white px-2.5 text-xs font-semibold text-[#70430D] transition hover:bg-[#FFFBF2]"
        >
          <span>{actionLabel}</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>

      {/* Search + Sort Bar */}
      <div className="border-b border-[#E8E0D2] bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B4E3B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="कीवर्डने कार्यक्रम शोधा..."
              aria-label={`${title} शोधा`}
              className="w-full rounded-lg border border-[#C9B99B] bg-white py-2 pl-9 pr-3 text-xs text-[#2C1810] placeholder:text-[#7B6B58] focus:border-[#9B2C2C] focus:outline-none focus:ring-2 focus:ring-[#9B2C2C]/20 sm:text-sm"
            />
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <SortIcon className="h-4 w-4 shrink-0 text-[#9B2C2C]" aria-hidden="true" />
            <select
              value={sortOrder}
              onChange={(e) => onSortChange(e.target.value as 'soonest' | 'newest' | 'oldest')}
              aria-label={`${title} क्रम`}
              className="rounded-lg border border-[#C9B99B] bg-white px-2.5 py-2 text-xs font-medium text-[#2C1810] focus:border-[#9B2C2C] focus:outline-none focus:ring-2 focus:ring-[#9B2C2C]/20 sm:text-sm"
            >
              {sortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Stacked Program Rows / Empty State */}
      <div className="flex-1">
        {programs.length === 0 ? (
          <div className="px-4 py-8 text-center text-sm text-[#6B4E3B]">
            <HeaderIcon className="mx-auto mb-2 h-6 w-6 text-gold" aria-hidden="true" />
            <p>{searchQuery.trim() ? 'शोधानुसार कोणताही कार्यक्रम आढळला नाही.' : emptyText}</p>
          </div>
        ) : (
          <div className="max-h-[400px] divide-y divide-[#E8E0D2] overflow-y-auto">
            {programs.map((program) => (
              <article
                key={program.id}
                onClick={() => onOpenDetail(program)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenDetail(program);
                  }
                }}
                className="cursor-pointer bg-white px-4 py-3.5 transition hover:bg-[#FFFBF2]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold tabular-nums text-[#9B2C2C]">
                      {formatShortNoticeDate(program.date)}
                    </span>
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadgeClass}`}>
                      {statusBadgeLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onShare(program);
                    }}
                    aria-label={`${program.name} शेअर करा`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E5D3A8] bg-[#FFFBF2] px-2 py-0.5 text-[11px] font-semibold text-[#70430D] hover:bg-amber-100"
                  >
                    <Share2 className="h-3 w-3" aria-hidden="true" />
                    <span>शेअर</span>
                  </button>
                </div>

                <h4 className="mt-1.5 break-words text-sm font-semibold leading-snug text-[#2E2620]">
                  {program.name}
                </h4>

                {(program.eventTime || program.location) && (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#6B4E3B]">
                    {program.eventTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-[#C85A17]" aria-hidden="true" />
                        {program.eventTime}
                      </span>
                    )}
                    {program.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-[#C85A17]" aria-hidden="true" />
                        {program.location}
                      </span>
                    )}
                  </div>
                )}

                {(program.abstract || program.description) && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4F4237]">
                    {program.abstract || program.description}
                  </p>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const formatMoney = (value: number, symbol = '₹'): string =>
  `${symbol}${value.toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;

const STATUS_LABEL_BY_TX: Record<LedgerRow['approval_status'], string> = {
  APPROVED: 'मंजूर',
  PENDING: 'प्रलंबित',
  REJECTED: 'नामंजूर',
};

const PAYMENT_LABEL: Record<LedgerRow['payment_mode'], string> = {
  CASH: 'रोख',
  BANK: 'बँक',
  UPI: 'UPI',
};

type TxTab = 'ALL' | 'INCOME' | 'EXPENSE';
type ProgramSectionView = 'overview' | 'upcoming' | 'running' | 'closed';

const isProgramSectionView = (val: string | null): val is ProgramSectionView =>
  val === 'upcoming' || val === 'running' || val === 'closed';

const RECURRENCE_SHORT_LABELS: Record<ProgramRecurrenceRule, string> = {
  NONE: 'एकदाच',
  WEEKLY: 'साप्ताहिक',
  MONTHLY: 'मासिक',
  YEARLY: 'वार्षिक',
};

interface ProgramCardProps {
  program: Program;
  summary: ProgramFinancialSummary;
  currencySymbol: string;
  isAdmin: boolean;
  busyId: string | null;
  onOpenDetail: (program: Program) => void;
  onShare: (program: Program) => void;
  onStatusChange: (program: Program, nextStatus: ProgramStatus) => void;
  onEdit: (program: Program) => void;
  onRequestDelete: (program: Program) => void;
}

const ProgramCard: React.FC<ProgramCardProps> = ({
  program,
  summary,
  currencySymbol,
  isAdmin,
  busyId,
  onOpenDetail,
  onShare,
  onStatusChange,
  onEdit,
  onRequestDelete,
}) => {
  const meta = PROGRAM_STATUS_META[program.status];
  const categoryMeta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(program)];
  const visibility: ProgramVisibility = program.visibility ?? 'PUBLIC';
  const recurrenceRule: ProgramRecurrenceRule = program.recurrenceRule ?? 'NONE';
  const isBusy = busyId === program.id;
  const isClosed = isProgramCompleted(program.status);
  const statusOptions = getAllowedProgramStatusOptions(program.status);

  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [program.imageUrl]);

  return (
    <article
      className="mandal-motion-card mandal-enter flex flex-col justify-between rounded-xl border border-gold-light/80 bg-white p-4 shadow-sm transition hover:border-amber-400 hover:shadow-md"
      data-testid={`program-card-${program.id}`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="card-title text-maroon break-words">
              {program.name}
            </h4>
            {program.titleEn && (
              <p className="mt-0.5 text-xs font-medium text-[#8B6239] break-words">
                {program.titleEn}
              </p>
            )}
          </div>
          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 badge-text ${meta.badgeClass}`}
          >
            {isClosed ? (
              <Lock className="h-3 w-3" aria-hidden="true" />
            ) : (
              <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
            )}
            <span>{meta.shortLabel}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${categoryMeta.badgeClass}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${categoryMeta.dotClass}`} aria-hidden="true" />
            <span>{categoryMeta.label}</span>
          </span>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
              visibility === 'PUBLIC'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-amber-300 bg-amber-100 text-[#70430D]'
            }`}
          >
            {visibility === 'PUBLIC' ? (
              <Eye className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Lock className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{visibility === 'PUBLIC' ? 'सार्वजनिक' : 'अंतर्गत'}</span>
          </span>
          {recurrenceRule !== 'NONE' && (
            <span className="inline-flex items-center gap-1 rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[11px] font-semibold text-purple-800">
              <Repeat className="h-3 w-3" aria-hidden="true" />
              <span>{RECURRENCE_SHORT_LABELS[recurrenceRule]}</span>
            </span>
          )}
          {program.notifyEnabled && (
            <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-[#70430D]">
              <Bell className="h-3 w-3 text-[#C85A17]" aria-hidden="true" />
              <span>स्मरणपत्र सुरू</span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 meta-text text-stone-600">
          <span className="inline-flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{formatEventDateRangeMarathi(program.date, program.endDate)}</span>
          </span>
          {program.eventTime && (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{program.eventTime}</span>
            </span>
          )}
          {program.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>{program.location}</span>
            </span>
          )}
        </div>

        {program.imageUrl && !imageBroken && (
          <img
            src={program.imageUrl}
            alt={program.name}
            width={1200}
            height={600}
            loading="lazy"
            decoding="async"
            onError={() => setImageBroken(true)}
            className="h-44 sm:h-48 w-full rounded-lg border border-gold-light/50 object-cover"
          />
        )}

        {program.abstract && (
          <p className="body-copy text-stone-600 line-clamp-3">
            <span className="font-semibold text-maroon">संक्षिप्त आढावा: </span>{program.abstract}
          </p>
        )}

        {program.description && (
          <p className="body-copy text-stone-600 line-clamp-2">
            {program.description}
          </p>
        )}

        {isAdmin && (
          <>
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-gold-light/60 bg-cream/70 p-2.5 sm:p-3 text-center">
              <div>
                <p className="text-[11.5px] sm:text-xs font-medium text-stone-600">एकूण जमा</p>
                <p className="mt-0.5 text-[13.5px] sm:text-[14.5px] lg:text-[15px] font-bold text-emerald-700 tabular-nums">
                  {formatMoney(summary.totalIncome, currencySymbol)}
                </p>
              </div>
              <div className="border-x border-gold-light/60 px-1">
                <p className="text-[11.5px] sm:text-xs font-medium text-stone-600">एकूण खर्च</p>
                <p className="mt-0.5 text-[13.5px] sm:text-[14.5px] lg:text-[15px] font-bold text-red-700 tabular-nums">
                  {formatMoney(summary.totalExpense, currencySymbol)}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] sm:text-xs font-medium text-stone-600">शिल्लक</p>
                <p
                  className={`mt-0.5 text-[13.5px] sm:text-[14.5px] lg:text-[15px] font-bold tabular-nums ${
                    summary.balance >= 0 ? 'text-maroon' : 'text-red-700'
                  }`}
                >
                  {formatMoney(summary.balance, currencySymbol)}
                </p>
              </div>
            </div>

            <p className="meta-text text-stone-500 tabular-nums">
              {summary.totalCount === 0
                ? 'अद्याप कोणतेही व्यवहार नोंदवलेले नाहीत.'
                : `एकूण ${summary.totalCount} व्यवहार${
                    summary.pendingCount > 0 ? ` · ${summary.pendingCount} प्रलंबित` : ''
                  }${summary.cancelledCount > 0 ? ` · ${summary.cancelledCount} रद्द` : ''}`}
            </p>
          </>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onOpenDetail(program)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-3 py-1.5 text-xs font-medium text-[#FFF9EC] transition hover:bg-[#5c1618]"
          >
            <Eye className="h-3.5 w-3.5" />
            <span>
              {isAdmin
                ? isClosed
                  ? 'इतिहास व व्यवहार पहा'
                  : 'तपशील व व्यवहार पहा'
                : 'कार्यक्रम तपशील पहा'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onShare(program)}
            aria-label={`${program.name} शेअर करा`}
            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs font-medium text-[#70430D] transition hover:bg-amber-100"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>शेअर करा</span>
          </button>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-1.5">
            {isClosed ? (
              <span
                className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700"
                title="बंद झालेला कार्यक्रम पुन्हा नियोजित करता येत नाही."
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                <span>बंद (अंतिम)</span>
              </span>
            ) : (
              <select
                aria-label={`${program.name} स्थिती बदला`}
                disabled={isBusy}
                value={program.status}
                onChange={(e) => {
                  const next = e.target.value;
                  if (isValidProgramStatus(next)) {
                    onStatusChange(program, next);
                  }
                }}
                className="rounded-lg border border-amber-300 bg-amber-50/70 pl-2.5 pr-6 py-1 text-xs font-medium text-maroon focus:border-maroon focus:outline-none disabled:opacity-50"
              >
                {statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.shortLabel}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => onEdit(program)}
              disabled={isBusy}
              title="कार्यक्रम संपादित करा"
              aria-label={`${program.name} संपादित करा`}
              className="inline-flex items-center justify-center rounded-lg border border-stone-300 bg-white p-1.5 text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onRequestDelete(program)}
              disabled={isBusy}
              title={
                summary.totalCount > 0
                  ? 'व्यवहार नोंदवलेले असल्यामुळे थेट हटवता येत नाही (तपशील पहा)'
                  : 'कार्यक्रम हटवा'
              }
              aria-label={`${program.name} हटवा`}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition disabled:opacity-50 ${
                summary.totalCount > 0
                  ? 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                  : 'border-red-200 bg-red-50/60 text-red-700 hover:bg-red-100'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>हटवा</span>
            </button>
          </div>
        )}
      </div>
    </article>
  );
};

const Programs: React.FC = () => {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [programs, setPrograms] = useState<Program[]>([]);
  const [transactions, setTransactions] = useState<LedgerRow[]>([]);
  const [settings, setSettings] = useState<MandalSettings>(CLOUD_DEFAULT_SETTINGS);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const viewMode: 'list' | 'panchang' | 'booking' = useMemo(() => {
    if (location.hash === '#path-booking') return 'booking';
    const tab = searchParams.get('tab');
    if (tab === 'booking') return 'booking';
    if (tab === 'panchang') return 'panchang';
    return 'list';
  }, [location.hash, searchParams]);

  const sectionView: ProgramSectionView = useMemo(() => {
    if (viewMode !== 'list') return 'overview';
    const raw = searchParams.get('section');
    if (raw === 'important') return 'upcoming';
    return isProgramSectionView(raw) ? raw : 'overview';
  }, [searchParams, viewMode]);

  const [calendarCategory, setCalendarCategory] = useState<UnifiedCalendarCategory | 'ALL'>(() => {
    const raw = searchParams.get('filter') ?? searchParams.get('calendar');
    if (raw === 'SATURDAY_MANDIR' || raw === 'BOOKING_SATURDAY') return 'BOOKING_SATURDAY';
    if (raw === 'OTHER_DAY' || raw === 'BOOKING_OTHER') return 'BOOKING_OTHER';
    if (raw === 'MANDAL_PROGRAM') return 'MANDAL_PROGRAM';
    return 'ALL';
  });

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [upcomingBoxQuery, setUpcomingBoxQuery] = useState('');
  const [upcomingBoxSort, setUpcomingBoxSort] = useState<'soonest' | 'newest' | 'oldest'>('soonest');
  const [runningBoxQuery, setRunningBoxQuery] = useState('');
  const [runningBoxSort, setRunningBoxSort] = useState<'soonest' | 'newest' | 'oldest'>('newest');
  const [closedBoxQuery, setClosedBoxQuery] = useState('');
  const [closedBoxSort, setClosedBoxSort] = useState<'soonest' | 'newest' | 'oldest'>('newest');
  const debouncedUpcomingBoxQuery = useDebouncedValue(upcomingBoxQuery, 300);
  const debouncedRunningBoxQuery = useDebouncedValue(runningBoxQuery, 300);
  const debouncedClosedBoxQuery = useDebouncedValue(closedBoxQuery, 300);

  // Add/Edit modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [form, setForm] = useState<{
    name: string;
    titleEn: string;
    date: string;
    endDate: string;
    eventTime: string;
    location: string;
    category: ProgramEventCategory;
    visibility: ProgramVisibility;
    recurrenceRule: ProgramRecurrenceRule;
    notifyEnabled: boolean;
    description: string;
    abstract: string;
    status: ProgramStatus;
    imageUrl: string;
  }>({
    name: '',
    titleEn: '',
    date: '',
    endDate: '',
    eventTime: '',
    location: '',
    category: 'MANDAL_PROGRAM',
    visibility: 'PUBLIC',
    recurrenceRule: 'NONE',
    notifyEnabled: false,
    description: '',
    abstract: '',
    status: 'PLANNED',
    imageUrl: '',
  });
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [formError, setFormError] = useState('');
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [detailImageBroken, setDetailImageBroken] = useState(false);
  const photoObjectUrlRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const revokePhotoObjectUrl = useCallback(() => {
    if (photoObjectUrlRef.current) {
      URL.revokeObjectURL(photoObjectUrlRef.current);
      photoObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokePhotoObjectUrl();
    };
  }, [revokePhotoObjectUrl]);

  // Delete confirm / blocked info modal state
  const [pendingDeleteProgram, setPendingDeleteProgram] = useState<Program | null>(null);
  const [deleteBlockedInfo, setDeleteBlockedInfo] = useState<{ program: Program; txCount: number } | null>(null);
  // Complete/Close confirmation modal state (prevents accidental irreversible closing)
  const [pendingCloseProgram, setPendingCloseProgram] = useState<Program | null>(null);

  // Detail modal state
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [txTab, setTxTab] = useState<TxTab>('ALL');
  const [entryMode, setEntryMode] = useState<'NONE' | 'INCOME' | 'EXPENSE'>('NONE');
  const [receiptRow, setReceiptRow] = useState<LedgerRow | null>(null);
  const [editingTransaction, setEditingTransaction] = useState<LedgerRow | null>(null);
  const [pendingCancelTransaction, setPendingCancelTransaction] = useState<LedgerRow | null>(null);
  const [transactionCancelReason, setTransactionCancelReason] = useState('');
  const [transactionActionError, setTransactionActionError] = useState('');
  const [transactionActionBusy, setTransactionActionBusy] = useState(false);

  const { requirePin } = usePinVerification();
  const currencySymbol = settings.currencySymbol?.trim() || '₹';

  const loadAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const ctx = await getActiveMandalContext();
      const canManage = getRolePermissions(ctx.role).canManagePrograms;
      setIsAdmin(canManage);

      const [programList, txList, cloudSettings] = await Promise.all([
        listCloudPrograms(),
        canManage ? listLedgerTransactions() : Promise.resolve([] as LedgerRow[]),
        canManage
          ? getCloudSettings().catch(() => CLOUD_DEFAULT_SETTINGS)
          : Promise.resolve(CLOUD_DEFAULT_SETTINGS),
      ]);
      setPrograms(programList);
      setTransactions(txList);
      setSettings(cloudSettings);
    } catch (error) {
      setNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'कार्यक्रम माहिती लोड करता आली नाही.',
      });
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!location.hash) return;
    if (location.hash === '#path-booking') {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('tab', 'booking');
          next.delete('section');
          return next;
        },
        { replace: true }
      );
    }
    const targetId = location.hash.replace(/^#/, '');
    const timer = window.setTimeout(() => {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [location.hash, loading, setSearchParams]);

  // Normalize any legacy booking calendar URL (?calendar=SATURDAY_MANDIR|OTHER_DAY) to the single unified calendar
  useEffect(() => {
    const legacyCalendar = searchParams.get('calendar');
    if (legacyCalendar !== 'SATURDAY_MANDIR' && legacyCalendar !== 'OTHER_DAY') return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', 'panchang');
        next.set(
          'filter',
          legacyCalendar === 'SATURDAY_MANDIR' ? 'BOOKING_SATURDAY' : 'BOOKING_OTHER'
        );
        next.delete('calendar');
        next.delete('section');
        return next;
      },
      { replace: true }
    );
  }, [searchParams, setSearchParams]);

  const grouped = useMemo(() => groupProgramsByStatus(programs), [programs]);
  const counts = useMemo(() => getProgramCounts(programs), [programs]);

  const filterProgramsForBox = useCallback(
    (list: Program[], query: string, sort: 'soonest' | 'newest' | 'oldest') => {
      const q = query.trim().toLocaleLowerCase();
      const matched = q
        ? list.filter(
            (p) =>
              p.name.toLocaleLowerCase().includes(q) ||
              (p.titleEn ?? '').toLocaleLowerCase().includes(q) ||
              (p.location ?? '').toLocaleLowerCase().includes(q) ||
              (p.description ?? '').toLocaleLowerCase().includes(q) ||
              (p.abstract ?? '').toLocaleLowerCase().includes(q)
          )
        : list;
      return [...matched].sort((a, b) =>
        sort === 'newest'
          ? b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'mr')
          : a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'mr')
      );
    },
    []
  );

  const visibleUpcomingBoxItems = useMemo(
    () => filterProgramsForBox(grouped.upcoming, debouncedUpcomingBoxQuery, upcomingBoxSort),
    [grouped.upcoming, debouncedUpcomingBoxQuery, upcomingBoxSort, filterProgramsForBox]
  );

  const visibleRunningBoxItems = useMemo(
    () => filterProgramsForBox(grouped.running, debouncedRunningBoxQuery, runningBoxSort),
    [grouped.running, debouncedRunningBoxQuery, runningBoxSort, filterProgramsForBox]
  );

  const visibleClosedBoxItems = useMemo(
    () => filterProgramsForBox(grouped.closed, debouncedClosedBoxQuery, closedBoxSort),
    [grouped.closed, debouncedClosedBoxQuery, closedBoxSort, filterProgramsForBox]
  );

  const summariesByProgramId = useMemo(() => {
    const map = new Map<string, ProgramFinancialSummary>();
    for (const p of programs) {
      map.set(p.id, summarizeProgramTransactions(transactions, p.id));
    }
    return map;
  }, [programs, transactions]);

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId]
  );

  const selectedProgramRows = useMemo(
    () => (selectedProgram ? getProgramTransactions(transactions, selectedProgram.id) : []),
    [transactions, selectedProgram]
  );

  const selectedProgramSummary = useMemo(
    () =>
      selectedProgram
        ? summarizeProgramTransactions(transactions, selectedProgram.id)
        : summarizeProgramTransactions([], ''),
    [transactions, selectedProgram]
  );

  const visibleDetailRows = useMemo(
    () => filterProgramTransactionsByTab(selectedProgramRows, txTab),
    [selectedProgramRows, txTab]
  );

  const openAddModal = () => {
    revokePhotoObjectUrl();
    if (photoInputRef.current) photoInputRef.current.value = '';
    setEditingProgram(null);
    setForm({
      name: '',
      titleEn: '',
      date: '',
      endDate: '',
      eventTime: '',
      location: '',
      category: 'MANDAL_PROGRAM',
      visibility: 'PUBLIC',
      recurrenceRule: 'NONE',
      notifyEnabled: false,
      description: '',
      abstract: '',
      status: 'PLANNED',
      imageUrl: '',
    });
    setImageFile(null);
    setFormError('');
    setIsFormModalOpen(true);
  };

  const openEditModal = (program: Program) => {
    revokePhotoObjectUrl();
    if (photoInputRef.current) photoInputRef.current.value = '';
    setEditingProgram(program);
    setForm({
      name: program.name,
      titleEn: program.titleEn ?? '',
      date: program.date,
      endDate: program.endDate ?? '',
      eventTime: program.eventTime ?? '',
      location: program.location ?? '',
      category: resolveProgramCategory(program),
      visibility: program.visibility ?? 'PUBLIC',
      recurrenceRule: program.recurrenceRule ?? 'NONE',
      notifyEnabled: Boolean(program.notifyEnabled),
      description: program.description ?? '',
      abstract: program.abstract ?? '',
      status: program.status,
      imageUrl: program.imageUrl ?? '',
    });
    setImageFile(null);
    setFormError('');
    setIsFormModalOpen(true);
  };

  const handleShareProgram = async (program: Program) => {
    const text = buildEventShareText(program);
    try {
      if (navigator.share) {
        await navigator.share({ title: program.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setNotice({ type: 'ok', text: `"${program.name}" कार्यक्रमाचा तपशील क्लिपबोर्डवर कॉपी झाला.` });
      }
    } catch {
      // User cancelled share sheet
    }
  };

  const closeFormModal = () => {
    if (isSavingForm) return;
    revokePhotoObjectUrl();
    if (photoInputRef.current) photoInputRef.current.value = '';
    setImageFile(null);
    setFormError('');
    setIsFormModalOpen(false);
  };

  const openDetailModal = (program: Program) => {
    setDetailImageBroken(false);
    setSelectedProgramId(program.id);
    setTxTab('ALL');
    setEntryMode('NONE');
  };

  const closeDetailModal = () => {
    setSelectedProgramId(null);
    setEntryMode('NONE');
  };

  const executeProgramUpdate = async (
    program: Program,
    patch: Partial<Omit<Program, 'id'>>,
    successText: string
  ) => {
    const guard = validateProgramUpdateGuard(program, patch);
    if (!guard.allowed) {
      setNotice({ type: 'err', text: guard.error ?? 'हा बदल करता येत नाही.' });
      return;
    }

    const pinOk = await requirePin({
      actionLabel:
        patch.status === 'COMPLETED'
          ? 'कार्यक्रम पूर्ण / बंद करा'
          : 'कार्यक्रम माहिती / स्थिती अद्यतनित करा',
    });
    if (!pinOk) return;

    setBusyId(program.id);
    setNotice(null);
    try {
      await updateCloudProgram(program.id, patch);
      setNotice({ type: 'ok', text: successText });
      await loadAll(true);
      if (patch.status === 'COMPLETED' && selectedProgramId === program.id) {
        setEntryMode('NONE');
      }
    } catch (error) {
      setNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'कार्यक्रम अद्यतनित करता आला नाही.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.date) {
      setFormError('कार्यक्रमाचे नाव आणि सुरुवात तारीख आवश्यक आहे.');
      return;
    }

    const effectiveDate =
      editingProgram && isProgramCompleted(editingProgram.status) ? editingProgram.date : form.date;
    if (form.endDate && form.endDate < effectiveDate) {
      setFormError('समाप्ती तारीख सुरुवात तारखेपूर्वी असू शकत नाही.');
      return;
    }

    if (editingProgram) {
      const guard = validateProgramUpdateGuard(editingProgram, {
        date: form.date,
        status: form.status,
      });
      if (!guard.allowed) {
        setFormError(guard.error ?? 'बंद झालेला कार्यक्रम पुन्हा नियोजित करता येत नाही.');
        return;
      }

      const pinOk = await requirePin({ actionLabel: 'कार्यक्रम माहिती अद्यतनित करा' });
      if (!pinOk) return;

      setIsSavingForm(true);
      let uploadedImageUrl: string | undefined;
      try {
        const imageUrl = imageFile ? await uploadProgramImage(imageFile) : form.imageUrl;
        if (imageFile) uploadedImageUrl = imageUrl;
        await updateCloudProgram(editingProgram.id, {
          name: form.name,
          titleEn: form.titleEn,
          date: effectiveDate,
          endDate: form.endDate,
          eventTime: form.eventTime,
          location: form.location,
          category: form.category,
          visibility: form.visibility,
          recurrenceRule: form.recurrenceRule,
          notifyEnabled: form.notifyEnabled,
          description: form.description,
          abstract: form.abstract,
          status: isProgramCompleted(editingProgram.status) ? 'COMPLETED' : form.status,
          imageUrl,
        });
        revokePhotoObjectUrl();
        if (photoInputRef.current) photoInputRef.current.value = '';
        setImageFile(null);
        setNotice({
          type: 'ok',
          text: `"${form.name.trim()}" कार्यक्रम यशस्वीरीत्या अद्यतनित केला व दिनदर्शिकेशी समक्रमित झाला.`,
        });
        setIsFormModalOpen(false);
        setFormError('');
        await loadAll(true);
      } catch (error) {
        await cleanupProgramImageUpload(uploadedImageUrl);
        setFormError(error instanceof Error ? error.message : 'कार्यक्रम जतन करता आला नाही.');
      } finally {
        setIsSavingForm(false);
      }
      return;
    }

    const pinOk = await requirePin({ actionLabel: 'नवीन कार्यक्रम जोडा' });
    if (!pinOk) return;

    setIsSavingForm(true);
    let uploadedImageUrl: string | undefined;
    try {
      // New programs ALWAYS start in आगामी कार्यक्रम (PLANNED)
      const imageUrl = imageFile ? await uploadProgramImage(imageFile) : undefined;
      uploadedImageUrl = imageUrl;
      await createCloudProgram({
        name: form.name,
        titleEn: form.titleEn,
        date: form.date,
        endDate: form.endDate,
        eventTime: form.eventTime,
        location: form.location,
        category: form.category,
        visibility: form.visibility,
        recurrenceRule: form.recurrenceRule,
        notifyEnabled: form.notifyEnabled,
        description: form.description,
        abstract: form.abstract,
        status: 'PLANNED',
        imageUrl,
      });
      revokePhotoObjectUrl();
      if (photoInputRef.current) photoInputRef.current.value = '';
      setImageFile(null);
      setNotice({
        type: 'ok',
        text: `"${form.name.trim()}" हा कार्यक्रम "आगामी कार्यक्रम" विभागात जोडला गेला व दिनदर्शिकेशी आपोआप समक्रमित झाला.`,
      });
      setIsFormModalOpen(false);
      setFormError('');
      await loadAll(true);
    } catch (error) {
      await cleanupProgramImageUpload(uploadedImageUrl);
      setFormError(error instanceof Error ? error.message : 'कार्यक्रम जतन करता आला नाही.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleStatusChange = async (program: Program, nextStatus: ProgramStatus) => {
    if (nextStatus === program.status) return;
    if (!canTransitionProgramStatus(program.status, nextStatus)) {
      setNotice({
        type: 'err',
        text: 'बंद झालेला कार्यक्रम पुन्हा आगामी किंवा सुरू करता येत नाही.',
      });
      return;
    }

    // Closing a program is final (no reschedule/reopen), so ask for explicit confirmation
    if (nextStatus === 'COMPLETED') {
      setPendingCloseProgram(program);
      return;
    }

    await executeProgramUpdate(
      program,
      { status: nextStatus },
      `"${program.name}" आता "${PROGRAM_STATUS_META[nextStatus].sectionTitle}" विभागात हलवला आहे.`
    );
  };

  const handleConfirmCloseProgram = async () => {
    if (!pendingCloseProgram) return;
    const target = pendingCloseProgram;
    setPendingCloseProgram(null);
    await executeProgramUpdate(
      target,
      { status: 'COMPLETED' },
      `"${target.name}" कार्यक्रम पूर्ण म्हणून बंद करण्यात आला आहे. तो आता पुन्हा नियोजित किंवा सुरू करता येणार नाही.`
    );
  };

  const handleRequestDelete = (program: Program) => {
    const summary = summariesByProgramId.get(program.id);
    if (summary && summary.totalCount > 0) {
      setDeleteBlockedInfo({ program, txCount: summary.totalCount });
      return;
    }
    setNotice(null);
    setPendingDeleteProgram(program);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteProgram) return;
    const target = pendingDeleteProgram;
    const pinOk = await requirePin({ actionLabel: 'कार्यक्रम हटवा' });
    if (!pinOk) return;

    setBusyId(target.id);
    try {
      await deleteCloudProgram(target.id);
      if (selectedProgramId === target.id) {
        closeDetailModal();
      }
      setNotice({
        type: 'ok',
        text: `"${target.name}" कार्यक्रम यशस्वीरीत्या हटवला.`,
      });
      setPendingDeleteProgram(null);
      await loadAll(true);
    } catch (error) {
      setNotice({
        type: 'err',
        text: error instanceof Error ? error.message : 'कार्यक्रम हटवता आला नाही.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelProgramTransaction = async () => {
    if (!pendingCancelTransaction) return;
    if (!transactionCancelReason.trim()) {
      setTransactionActionError('व्यवहार हटवण्यासाठी / रद्द करण्यासाठी कारण आवश्यक आहे.');
      return;
    }
    const pinOk = await requirePin({ actionLabel: 'कार्यक्रमातील व्यवहार हटवा / रद्द करा' });
    if (!pinOk) return;

    setTransactionActionBusy(true);
    setTransactionActionError('');
    try {
      await cancelLedgerTransaction(pendingCancelTransaction.id, transactionCancelReason.trim());
      setPendingCancelTransaction(null);
      setTransactionCancelReason('');
      setNotice({ type: 'ok', text: 'कार्यक्रमातील व्यवहार यशस्वीरीत्या रद्द केला.' });
      await loadAll(true);
    } catch (error) {
      setTransactionActionError(
        error instanceof Error ? error.message : 'कार्यक्रमातील व्यवहार रद्द करता आला नाही.'
      );
    } finally {
      setTransactionActionBusy(false);
    }
  };

  const switchToTab = (tab: 'list' | 'panchang' | 'booking') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('section');
      next.delete('calendar');
      next.delete('filter');
      if (tab === 'booking') {
        next.set('tab', 'booking');
        next.delete('ym');
      } else if (tab === 'panchang') {
        next.set('tab', 'panchang');
      } else {
        next.delete('tab');
        next.delete('ym');
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openSectionPage = (section: ProgramSectionView) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('tab');
      if (section === 'overview') {
        next.delete('section');
      } else {
        next.set('section', section);
      }
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSectionMeta =
    sectionView === 'upcoming'
      ? {
          status: 'PLANNED' as const,
          items: grouped.upcoming,
          sectionId: 'programs-upcoming-page',
          dotClass: 'bg-amber-500',
          borderClass: 'border-amber-200/90',
          bgClass: 'bg-[#FFFDF7]',
          countClass: 'text-amber-800',
          subtitle: PROGRAM_STATUS_META.PLANNED.subtitle,
          emptyText: PROGRAM_STATUS_META.PLANNED.emptyText,
        }
      : sectionView === 'running'
      ? {
          status: 'ONGOING' as const,
          items: grouped.running,
          sectionId: 'programs-running-page',
          dotClass: 'bg-emerald-600',
          borderClass: 'border-emerald-200/90',
          bgClass: 'bg-[#F8FCF9]',
          countClass: 'text-emerald-800',
          subtitle: PROGRAM_STATUS_META.ONGOING.subtitle,
          emptyText: PROGRAM_STATUS_META.ONGOING.emptyText,
        }
      : sectionView === 'closed'
      ? {
          status: 'COMPLETED' as const,
          items: grouped.closed,
          sectionId: 'programs-closed-page',
          dotClass: 'bg-stone-500',
          borderClass: 'border-stone-300',
          bgClass: 'bg-stone-50',
          countClass: 'text-stone-700',
          subtitle: isAdmin
            ? PROGRAM_STATUS_META.COMPLETED.subtitle
            : 'पूर्ण झालेले किंवा बंद केलेले कार्यक्रम.',
          emptyText: PROGRAM_STATUS_META.COMPLETED.emptyText,
        }
      : null;

  const emptySummary = summarizeProgramTransactions([], '');

  return (
    <div className="mandal-enter mx-auto max-w-7xl space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-gold-light bg-cream px-4 py-4 lg:flex-row lg:items-center lg:px-6">
        <div className="min-w-0">
          <h2 className="page-title text-maroon">कार्यक्रम व्यवस्थापन</h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">
            {isAdmin
              ? 'आगामी, सुरू असलेले आणि बंद झालेले कार्यक्रम, दिनदर्शिका व पाठ बुकिंग व्यवस्थापित करा. प्रत्येक कार्यक्रमाचा जमा-खर्च त्याच्या स्वतःच्या आयडीशी जोडलेला राहतो.'
              : 'आगामी व सुरू असलेले कार्यक्रम, कार्यक्रम दिनदर्शिका पहा आणि आपल्या घरी सुंदरकांड पाठासाठी बुकिंग विनंती सादर करा.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex flex-wrap rounded-lg border border-gold-light bg-white p-0.5" role="tablist" aria-label="कार्यक्रम व दिनदर्शिका विभाग">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => switchToTab('list')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                viewMode === 'list' ? 'bg-maroon text-[#FFF9EC]' : 'text-maroon hover:bg-cream-deep'
              }`}
            >
              <LayoutList className="h-3.5 w-3.5" />
              <span>कार्यक्रम यादी</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'panchang'}
              onClick={() => switchToTab('panchang')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                viewMode === 'panchang' ? 'bg-[#133C75] text-[#FFE59A]' : 'text-maroon hover:bg-cream-deep'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>दिनदर्शिका</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            title="माहिती रिफ्रेश करा"
            className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light bg-white px-3 py-2 text-sm font-medium text-maroon transition hover:bg-cream-deep disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>रिफ्रेश</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
            >
              <Plus className="h-4 w-4" />
              <span>नवीन कार्यक्रम जोडा</span>
            </button>
          )}
        </div>
      </div>

      {/* Notice */}
      {notice && (
        <div
          role="status"
          className={`rounded-lg border px-4 py-2.5 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Notice placeholder (confirmation now renders in dedicated Modal above overlays) */}

      {viewMode === 'booking' ? (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D8C39A] bg-[#FBF8F1] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchToTab('list')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#6D1F1B] transition hover:bg-[#F3EBDC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>कार्यक्रम यादीवर परत जा</span>
            </button>
            <button
              type="button"
              onClick={() => switchToTab('panchang')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#133C75]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#133C75] transition hover:bg-[#EEF4FC]"
            >
              <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>दिनदर्शिका</span>
            </button>
          </div>
          <span className="text-xs font-medium text-[#6B4F39]">
            कार्यक्रम व्यवस्थापन / पाठ बुकिंग
          </span>
        </div>
        <PathBookingPanel canManage={isAdmin} />
      </div>
      ) : viewMode === 'panchang' ? (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D8C39A] bg-[#FBF8F1] px-4 py-2.5">
          <button
            type="button"
            onClick={() => switchToTab('list')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#6D1F1B] transition hover:bg-[#F3EBDC]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>कार्यक्रम यादीवर परत जा</span>
          </button>
          <span className="text-xs font-medium text-[#6B4F39]">
            दिनदर्शिका, कार्यक्रम व पाठ बुकिंग — एकच एकत्रित दिनदर्शिका
          </span>
        </div>
        {/* Single merged Path Booking banner above the unified calendar */}
        <section
          id="calendar-path-booking-footer"
          role="note"
          className="flex flex-col gap-3 rounded-xl border-2 border-[#D45E14]/80 bg-gradient-to-r from-[#FFF3DF] via-[#FFF9EC] to-[#FFF3DF] px-4 py-3.5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#D45E14] text-white shadow-sm">
              <CalendarCheck2 className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <p className="text-xs font-extrabold text-[#6D1F1B] sm:text-sm">
                टीप: पाठ बुकिंग करण्यासाठी खालच्या दिनदर्शिकेतील उपलब्ध तारखेवर किंवा आपल्याला हव्या असलेल्या तारखेवर क्लिक करा.
              </p>
              <p className="text-[11px] font-medium text-[#7A3F14] sm:text-xs">
                {calendarCategory === 'BOOKING_SATURDAY'
                  ? 'शनिवार · मंदिर पाठ दिवस'
                  : calendarCategory === 'BOOKING_OTHER'
                  ? 'रविवार ते शुक्रवार · घरी / इतर ठिकाण पाठ'
                  : 'शनिवारसाठी मंदिर सुंदरकांड बुकिंग आणि इतर दिवसांसाठी घरी किंवा इतर ठिकाणचे पाठ बुकिंग थेट दिनदर्शिकेतून करता येईल.'}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => switchToTab('booking')}
              className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-xs font-semibold whitespace-nowrap text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618] sm:text-sm"
            >
              <CalendarDays className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>पाठ बुकिंग</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </section>

        <EventCalendar
          programs={programs}
          onSelectProgram={openDetailModal}
          activeCategory={calendarCategory}
          onActiveCategoryChange={setCalendarCategory}
        />
      </div>
      ) : loading ? (
        <div className="rounded-xl border border-gold-light bg-white p-8 text-center text-sm text-stone-500">
          {isAdmin ? 'कार्यक्रम व व्यवहार लोड होत आहेत…' : 'कार्यक्रम माहिती लोड होत आहे…'}
        </div>
      ) : activeSectionMeta ? (
        /* Dedicated full-page sub-view for आगामी (+ महत्त्वाचे) / सुरू असलेले / बंद झालेले कार्यक्रम */
        <SectionPageFrame
          id={activeSectionMeta.sectionId}
          parentLabel="कार्यक्रम व्यवस्थापन"
          activeKey={sectionView as 'upcoming' | 'running' | 'closed'}
          activeLabel={PROGRAM_STATUS_META[activeSectionMeta.status].sectionTitle}
          activeSubtitle={
            sectionView === 'upcoming'
              ? 'येथे जोडलेले / संपादित केलेले कार्यक्रम Dashboard आगामी कार्यक्रम, मुख्य मराठी दिनदर्शिका आणि दोन्ही बुकिंग कॅलेंडरमध्ये आपोआप समक्रमित होतात.'
              : activeSectionMeta.subtitle
          }
          activeCount={activeSectionMeta.items.length}
          activeIcon={
            activeSectionMeta.status === 'COMPLETED' ? (
              <FolderClosed className="h-5 w-5 shrink-0 text-stone-600" aria-hidden="true" />
            ) : (
              <span className={`h-3 w-3 shrink-0 rounded-full ${activeSectionMeta.dotClass}`} aria-hidden="true" />
            )
          }
          tabs={[
            { key: 'upcoming', label: 'आगामी', count: counts.upcoming },
            { key: 'running', label: 'सुरू', count: counts.running },
            { key: 'closed', label: 'बंद', count: counts.closed },
          ]}
          onBack={() => openSectionPage('overview')}
          onSelectTab={(key) => openSectionPage(key)}
          borderClassName={activeSectionMeta.borderClass}
          bgClassName={activeSectionMeta.bgClass}
          countClassName={activeSectionMeta.countClass}
        >
          {activeSectionMeta.items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-300 bg-white px-4 py-10 text-center text-sm text-stone-500">
              {activeSectionMeta.emptyText}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {activeSectionMeta.items.map((program) => (
                <ProgramCard
                  key={program.id}
                  program={program}
                  summary={summariesByProgramId.get(program.id) ?? emptySummary}
                  currencySymbol={currencySymbol}
                  isAdmin={isAdmin}
                  busyId={busyId}
                  onOpenDetail={openDetailModal}
                  onShare={(p) => void handleShareProgram(p)}
                  onStatusChange={(p, status) => void handleStatusChange(p, status)}
                  onEdit={openEditModal}
                  onRequestDelete={handleRequestDelete}
                />
              ))}
            </div>
          )}
        </SectionPageFrame>
      ) : (
        <div className="space-y-4">
          {/* Uncollapsed Upcoming Programs notice-board box */}
          <ProgramStatusNoticeBox
            id="programs-upcoming"
            icon={CalendarDays}
            title={PROGRAM_STATUS_META.PLANNED.sectionTitle}
            count={grouped.upcoming.length}
            countAriaLabel={`एकूण ${grouped.upcoming.length} आगामी कार्यक्रम`}
            actionLabel={isAdmin ? 'व्यवस्थापित करा' : 'सर्व पहा'}
            onAction={() => openSectionPage('upcoming')}
            searchQuery={upcomingBoxQuery}
            onSearchChange={setUpcomingBoxQuery}
            sortOrder={upcomingBoxSort}
            onSortChange={setUpcomingBoxSort}
            sortOptions={[
              { value: 'soonest', label: 'लवकरच येणारे' },
              { value: 'newest', label: 'नवीन आधी' },
            ]}
            programs={visibleUpcomingBoxItems}
            emptyText={PROGRAM_STATUS_META.PLANNED.emptyText}
            statusBadgeLabel="आगामी"
            statusBadgeClass="border-amber-300 bg-amber-50 text-amber-900"
            onOpenDetail={openDetailModal}
            onShare={(p) => void handleShareProgram(p)}
          />

          {/* Two side-by-side notice-board boxes: सुरू असलेले कार्यक्रम | बंद झालेले कार्यक्रम */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch">
            <ProgramStatusNoticeBox
              id="programs-running"
              icon={PlayCircle}
              title={PROGRAM_STATUS_META.ONGOING.sectionTitle}
              count={grouped.running.length}
              countAriaLabel={`एकूण ${grouped.running.length} सुरू असलेले कार्यक्रम`}
              actionLabel={isAdmin ? 'व्यवस्थापित करा' : 'सर्व पहा'}
              onAction={() => openSectionPage('running')}
              searchQuery={runningBoxQuery}
              onSearchChange={setRunningBoxQuery}
              sortOrder={runningBoxSort}
              onSortChange={setRunningBoxSort}
              programs={visibleRunningBoxItems}
              emptyText={PROGRAM_STATUS_META.ONGOING.emptyText}
              statusBadgeLabel="सध्या सुरू"
              statusBadgeClass="border-emerald-300 bg-emerald-50 text-emerald-900"
              onOpenDetail={openDetailModal}
              onShare={(p) => void handleShareProgram(p)}
            />

            <ProgramStatusNoticeBox
              id="programs-closed-folder"
              icon={FolderClosed}
              title={PROGRAM_STATUS_META.COMPLETED.sectionTitle}
              count={grouped.closed.length}
              countAriaLabel={`एकूण ${grouped.closed.length} बंद झालेले कार्यक्रम`}
              actionLabel={isAdmin ? 'व्यवस्थापित करा' : 'सर्व पहा'}
              onAction={() => openSectionPage('closed')}
              searchQuery={closedBoxQuery}
              onSearchChange={setClosedBoxQuery}
              sortOrder={closedBoxSort}
              onSortChange={setClosedBoxSort}
              programs={visibleClosedBoxItems}
              emptyText={PROGRAM_STATUS_META.COMPLETED.emptyText}
              statusBadgeLabel="बंद झालेला"
              statusBadgeClass="border-stone-300 bg-stone-100 text-stone-800"
              onOpenDetail={openDetailModal}
              onShare={(p) => void handleShareProgram(p)}
            />
          </div>
        </div>
      )}

      {/* Add / Edit Program Modal */}
      {isAdmin && (
        <Modal
          isOpen={isFormModalOpen}
          onClose={closeFormModal}
          title={editingProgram ? 'कार्यक्रम संपादित करा' : 'नवीन कार्यक्रम जोडा'}
        >
          <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-4">
            {formError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="program-name" className="mb-1 block text-sm font-medium text-stone-700">
                  कार्यक्रमाचे नाव (मराठी) *
                </label>
                <input
                  id="program-name"
                  type="text"
                  required
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="उदा. श्री हनुमान जयंती महोत्सव"
                />
              </div>

              <div>
                <label htmlFor="program-title-en" className="mb-1 block text-sm font-medium text-stone-700">
                  Title (English, ऐच्छिक)
                </label>
                <input
                  id="program-title-en"
                  type="text"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                  value={form.titleEn}
                  onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                  placeholder="e.g. Hanuman Jayanti Utsav"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="program-date" className="mb-1 block text-sm font-medium text-stone-700">
                  सुरुवात तारीख *
                </label>
                <input
                  id="program-date"
                  type="date"
                  required
                  disabled={Boolean(editingProgram && !canRescheduleProgram(editingProgram.status))}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-600"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                />
              </div>

              <div>
                <label htmlFor="program-end-date" className="mb-1 block text-sm font-medium text-stone-700">
                  समाप्ती तारीख (बहुदिवसीय असल्यास)
                </label>
                <input
                  id="program-end-date"
                  type="date"
                  min={form.date || undefined}
                  disabled={Boolean(editingProgram && !canRescheduleProgram(editingProgram.status))}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-600"
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                />
              </div>
            </div>
            {editingProgram && !canRescheduleProgram(editingProgram.status) && (
              <p className="-mt-2 flex items-center gap-1 text-xs text-stone-600">
                <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>बंद झालेल्या कार्यक्रमाची तारीख बदलून तो पुन्हा नियोजित करता येत नाही.</span>
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="program-time" className="mb-1 block text-sm font-medium text-stone-700">
                  वेळ (ऐच्छिक)
                </label>
                <input
                  id="program-time"
                  type="text"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                  value={form.eventTime}
                  onChange={(e) => setForm({ ...form, eventTime: e.target.value })}
                  placeholder="उदा. संध्याकाळी 6:00 वाजता"
                />
              </div>

              <div>
                <label htmlFor="program-location" className="mb-1 block text-sm font-medium text-stone-700">
                  ठिकाण (ऐच्छिक)
                </label>
                <input
                  id="program-location"
                  type="text"
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="program-category" className="mb-1 block text-sm font-medium text-stone-700">
                  प्रकार (Category)
                </label>
                <select
                  id="program-category"
                  value={form.category}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as ProgramEventCategory })
                  }
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-800 focus:border-maroon focus:outline-none"
                >
                  {PROGRAM_EVENT_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="program-recurrence" className="mb-1 block text-sm font-medium text-stone-700">
                  पुनरावृत्ती
                </label>
                <select
                  id="program-recurrence"
                  value={form.recurrenceRule}
                  onChange={(e) =>
                    setForm({ ...form, recurrenceRule: e.target.value as ProgramRecurrenceRule })
                  }
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-800 focus:border-maroon focus:outline-none"
                >
                  {PROGRAM_RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="program-visibility" className="mb-1 block text-sm font-medium text-stone-700">
                  दृश्यमानता
                </label>
                <select
                  id="program-visibility"
                  value={form.visibility}
                  onChange={(e) =>
                    setForm({ ...form, visibility: e.target.value as ProgramVisibility })
                  }
                  className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs font-medium text-stone-800 focus:border-maroon focus:outline-none"
                >
                  <option value="PUBLIC">सार्वजनिक (Public)</option>
                  <option value="INTERNAL">अंतर्गत (Internal)</option>
                </select>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-[#7A231D]">
              <input
                type="checkbox"
                checked={form.notifyEnabled}
                onChange={(e) => setForm({ ...form, notifyEnabled: e.target.checked })}
                className="h-4 w-4 rounded border-amber-400 text-[#C85A17]"
              />
              <Bell className="h-3.5 w-3.5 text-[#C85A17]" aria-hidden="true" />
              <span>स्मरणपत्र व बदलांच्या सूचना सक्षम करा</span>
            </label>

            <div>
              <label htmlFor="program-description" className="mb-1 block text-sm font-medium text-stone-700">
                तपशील / वर्णन (ऐच्छिक)
              </label>
              <textarea
                id="program-description"
                rows={3}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="कार्यक्रमाबद्दल संक्षिप्त माहिती"
              />
            </div>

            <div>
              <label htmlFor="program-abstract" className="mb-1 block text-sm font-medium text-stone-700">
                कार्यक्रमाचा संक्षिप्त आढावा (Abstract) (ऐच्छिक)
              </label>
              <textarea
                id="program-abstract"
                rows={4}
                maxLength={1200}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                value={form.abstract}
                onChange={(e) => setForm({ ...form, abstract: e.target.value })}
                placeholder="कार्यक्रमाचा उद्देश, प्रमुख उपक्रम आणि अपेक्षित माहिती थोडक्यात लिहा."
              />
              <p className="mt-1 text-xs text-stone-500">{form.abstract.length}/1200 अक्षरे</p>
            </div>

            <div className="space-y-2">
              <label htmlFor="program-photo" className="block text-sm font-medium text-stone-700">
                कार्यक्रमाचा फोटो (ऐच्छिक)
              </label>
              <input
                ref={photoInputRef}
                id="program-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={isSavingForm}
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  if (!file) {
                    revokePhotoObjectUrl();
                    setImageFile(null);
                    setForm((current) => ({
                      ...current,
                      imageUrl: editingProgram?.imageUrl ?? '',
                    }));
                    return;
                  }
                  const validation = validateProgramPhotoFile(file);
                  if (!validation.valid) {
                    setFormError(validation.error);
                    e.currentTarget.value = '';
                    return;
                  }
                  revokePhotoObjectUrl();
                  const nextPreviewUrl = URL.createObjectURL(file);
                  photoObjectUrlRef.current = nextPreviewUrl;
                  setFormError('');
                  setImageFile(file);
                  setForm((current) => ({ ...current, imageUrl: nextPreviewUrl }));
                }}
                className="block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm disabled:opacity-50"
              />
              <p className="text-xs text-stone-500">
                JPG / PNG / WEBP · कमाल 5 MB · Admin आणि Co-Admin अपलोड करू शकतात.
              </p>
              {form.imageUrl && (
                <div className="space-y-2 rounded-lg border border-gold-light/80 bg-cream/40 p-2.5">
                  <img
                    src={form.imageUrl}
                    alt="कार्यक्रम फोटो Preview"
                    className="h-36 sm:h-40 w-full rounded-lg border border-gold-light bg-[#FAF3E0] object-cover"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-stone-600 truncate">
                      {imageFile
                        ? `${imageFile.name} (${formatProgramPhotoSize(imageFile.size)})`
                        : 'सध्याचा जतन केलेला फोटो'}
                    </span>
                    <button
                      type="button"
                      disabled={isSavingForm}
                      onClick={() => {
                        revokePhotoObjectUrl();
                        if (photoInputRef.current) photoInputRef.current.value = '';
                        setImageFile(null);
                        setForm((current) => ({ ...current, imageUrl: '' }));
                      }}
                      className="font-medium text-red-700 hover:underline disabled:opacity-50"
                    >
                      फोटो काढा
                    </button>
                  </div>
                </div>
              )}
            </div>

            {editingProgram ? (
              isProgramCompleted(editingProgram.status) ? (
                <div className="rounded-lg border border-stone-300 bg-stone-100 px-3 py-2.5 text-xs text-stone-700">
                  <p className="flex items-center gap-1.5 font-semibold text-stone-800">
                    <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>स्थिती: बंद झालेले कार्यक्रम (अंतिम)</span>
                  </p>
                  <p className="mt-1">
                    हा कार्यक्रम पूर्ण/बंद झालेला असल्यामुळे तो पुन्हा आगामी किंवा सुरू करता येत नाही.
                  </p>
                </div>
              ) : (
                <div>
                  <label htmlFor="program-status" className="mb-1 block text-sm font-medium text-stone-700">
                    कार्यक्रमाची स्थिती
                  </label>
                  <select
                    id="program-status"
                    className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                    value={form.status}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (isValidProgramStatus(next)) {
                        setForm({ ...form, status: next });
                      }
                    }}
                  >
                    {ALLOWED_PROGRAM_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {form.status === 'COMPLETED' && (
                    <p className="mt-1 text-xs text-amber-800">
                      टीप: कार्यक्रम एकदा बंद केल्यानंतर त्याची तारीख बदलता किंवा पुन्हा नियोजित/सुरू करता येणार नाही.
                    </p>
                  )}
                </div>
              )
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                नवीन कार्यक्रम सुरुवातीला <strong>आगामी कार्यक्रम</strong> विभागात जतन केला जाईल. त्यानंतर प्रशासक त्याची स्थिती बदलू शकतात.
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={isSavingForm}
                onClick={closeFormModal}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={isSavingForm}
                className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
              >
                {isSavingForm
                  ? 'जतन होत आहे…'
                  : editingProgram
                  ? 'अपडेट करा'
                  : 'कार्यक्रम जोडा'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Program Detail & Separate Transactions Modal */}
      <Modal
        isOpen={Boolean(selectedProgram)}
        onClose={closeDetailModal}
        title={
          selectedProgram
            ? isAdmin
              ? `${selectedProgram.name} — स्वतंत्र हिशोब`
              : `${selectedProgram.name} — कार्यक्रम तपशील`
            : 'कार्यक्रम तपशील'
        }
        maxWidthClass="max-w-5xl"
      >
        {selectedProgram && (
          <div className="space-y-5">
            {/* Program Metadata & Status Control */}
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream p-4 sm:flex-row sm:items-start">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${
                      PROGRAM_STATUS_META[selectedProgram.status].badgeClass
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        PROGRAM_STATUS_META[selectedProgram.status].dotClass
                      }`}
                      aria-hidden="true"
                    />
                    <span>{PROGRAM_STATUS_META[selectedProgram.status].sectionTitle}</span>
                  </span>
                  {(() => {
                    const catMeta = UNIFIED_CATEGORY_META_MAP[resolveProgramCategory(selectedProgram)];
                    return (
                      <span className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${catMeta.badgeClass}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${catMeta.dotClass}`} aria-hidden="true" />
                        <span>{catMeta.label}</span>
                      </span>
                    );
                  })()}
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-semibold ${
                      (selectedProgram.visibility ?? 'PUBLIC') === 'PUBLIC'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'border-amber-300 bg-amber-100 text-[#70430D]'
                    }`}
                  >
                    {(selectedProgram.visibility ?? 'PUBLIC') === 'PUBLIC' ? (
                      <Eye className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Lock className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{(selectedProgram.visibility ?? 'PUBLIC') === 'PUBLIC' ? 'सार्वजनिक' : 'अंतर्गत'}</span>
                  </span>
                </div>
                {selectedProgram.titleEn && (
                  <p className="text-xs font-medium text-[#8B6239]">{selectedProgram.titleEn}</p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-700">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Calendar className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    <span>{formatEventDateRangeMarathi(selectedProgram.date, selectedProgram.endDate)}</span>
                  </span>
                  {selectedProgram.eventTime && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                      <span>{selectedProgram.eventTime}</span>
                    </span>
                  )}
                  {selectedProgram.location && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                      <span>{selectedProgram.location}</span>
                    </span>
                  )}
                  {(selectedProgram.recurrenceRule ?? 'NONE') !== 'NONE' && (
                    <span className="inline-flex items-center gap-1 font-medium text-purple-800">
                      <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{RECURRENCE_SHORT_LABELS[selectedProgram.recurrenceRule ?? 'NONE']}</span>
                    </span>
                  )}
                  {selectedProgram.notifyEnabled && (
                    <span className="inline-flex items-center gap-1 font-medium text-[#70430D]">
                      <Bell className="h-3.5 w-3.5 text-[#C85A17]" aria-hidden="true" />
                      <span>स्मरणपत्र सुरू</span>
                    </span>
                  )}
                </div>
                {selectedProgram.description && (
                  <p className="text-sm text-stone-700 leading-relaxed">{selectedProgram.description}</p>
                )}
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {isProgramCompleted(selectedProgram.status) ? (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-stone-100 px-3 py-1.5 text-xs font-medium text-stone-700">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>बंद (अंतिम) — पुनर्नियोजन बंद</span>
                    </span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <label htmlFor="detail-status-select" className="text-xs font-medium text-stone-700">
                        स्थिती बदला:
                      </label>
                      <select
                        id="detail-status-select"
                        disabled={busyId === selectedProgram.id}
                        value={selectedProgram.status}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (isValidProgramStatus(next)) {
                            void handleStatusChange(selectedProgram, next);
                          }
                        }}
                        className="rounded-lg border border-amber-300 bg-white pl-3 pr-7 py-1.5 text-xs font-medium text-maroon focus:border-maroon focus:outline-none disabled:opacity-50"
                      >
                        {ALLOWED_PROGRAM_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleRequestDelete(selectedProgram)}
                    disabled={busyId === selectedProgram.id}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                      selectedProgramSummary.totalCount > 0
                        ? 'border-stone-300 bg-stone-50 text-stone-600 hover:bg-stone-100'
                        : 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>कार्यक्रम हटवा</span>
                  </button>
                </div>
              )}
            </div>

            {selectedProgram.imageUrl && !detailImageBroken && (
              <div className="overflow-hidden rounded-xl border border-gold-light/70 bg-white">
                <img
                  src={selectedProgram.imageUrl}
                  alt={selectedProgram.name}
                  width={1200}
                  height={800}
                  loading="lazy"
                  decoding="async"
                  onError={() => setDetailImageBroken(true)}
                  className="max-h-64 w-full object-cover"
                />
              </div>
            )}

            {selectedProgram.abstract && (
              <div className="rounded-xl border border-gold-light/70 bg-cream/50 p-3.5 text-sm text-stone-700 leading-relaxed">
                <p className="font-semibold text-maroon mb-1">कार्यक्रमाचा संक्षिप्त आढावा (Abstract)</p>
                <p>{selectedProgram.abstract}</p>
              </div>
            )}

            {selectedProgram.relatedLinks &&
              selectedProgram.relatedLinks.filter((l) => isSafeExternalUrl(l.url)).length > 0 && (
                <div className="rounded-xl border border-gold-light/70 bg-white p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-maroon">संबंधित दुवे</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedProgram.relatedLinks
                      .filter((l) => isSafeExternalUrl(l.url))
                      .map((link, idx) => (
                        <a
                          key={idx}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light bg-cream px-3 py-1.5 text-xs font-medium text-maroon hover:bg-cream-deep transition"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{link.label}</span>
                        </a>
                      ))}
                  </div>
                </div>
              )}

            {selectedProgram.status === 'COMPLETED' && (
              <div className="flex items-start gap-2 rounded-lg border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-xs text-stone-700">
                <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-600" aria-hidden="true" />
                <span>
                  {isAdmin
                    ? 'हा कार्यक्रम बंद झालेला आहे. त्याचा संपूर्ण ऐतिहासिक जमा-खर्च आणि पावत्या येथे सुरक्षित आहेत. बंद झालेला कार्यक्रम पुन्हा नियोजित किंवा सुरू करता येत नाही.'
                    : 'हा कार्यक्रम यशस्वीरीत्या पूर्ण झाला आहे.'}
                </span>
              </div>
            )}

            {isAdmin && (
            <>
            {/* Program-Specific Totals */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-200 bg-white p-3.5 sm:p-4">
                <div className="flex items-center justify-between text-xs sm:text-[13px] font-medium text-stone-600">
                  <span>एकूण जमा (मंजूर)</span>
                  <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-1.5 kpi-value text-emerald-700">
                  {formatMoney(selectedProgramSummary.totalIncome, currencySymbol)}
                </p>
                <p className="mt-0.5 text-[11.5px] sm:text-xs text-stone-500 tabular-nums">
                  {selectedProgramSummary.incomeCount} मंजूर जमा नोंदी
                </p>
              </div>

              <div className="rounded-xl border border-red-200 bg-white p-3.5 sm:p-4">
                <div className="flex items-center justify-between text-xs sm:text-[13px] font-medium text-stone-600">
                  <span>एकूण खर्च (मंजूर)</span>
                  <ArrowUpRight className="h-4 w-4 text-red-600" />
                </div>
                <p className="mt-1.5 kpi-value text-red-700">
                  {formatMoney(selectedProgramSummary.totalExpense, currencySymbol)}
                </p>
                <p className="mt-0.5 text-[11.5px] sm:text-xs text-stone-500 tabular-nums">
                  {selectedProgramSummary.expenseCount} मंजूर खर्च नोंदी
                </p>
              </div>

              <div className="rounded-xl border border-gold-light bg-white p-3.5 sm:p-4">
                <div className="flex items-center justify-between text-xs sm:text-[13px] font-medium text-stone-600">
                  <span>शिल्लक रक्कम</span>
                  <Wallet className="h-4 w-4 text-maroon" />
                </div>
                <p
                  className={`mt-1.5 kpi-value ${
                    selectedProgramSummary.balance >= 0 ? 'text-maroon' : 'text-red-700'
                  }`}
                >
                  {formatMoney(selectedProgramSummary.balance, currencySymbol)}
                </p>
                <p className="mt-0.5 text-[11.5px] sm:text-xs text-stone-500 tabular-nums">
                  एकूण {selectedProgramSummary.totalCount} नोंदी
                  {selectedProgramSummary.pendingCount > 0
                    ? ` · ${selectedProgramSummary.pendingCount} प्रलंबित`
                    : ''}
                  {selectedProgramSummary.rejectedCount > 0
                    ? ` · ${selectedProgramSummary.rejectedCount} नामंजूर`
                    : ''}
                  {selectedProgramSummary.cancelledCount > 0
                    ? ` · ${selectedProgramSummary.cancelledCount} रद्द`
                    : ''}
                </p>
              </div>
            </div>

            {/* Add Income / Expense locked strictly to selectedProgram.id */}
            {selectedProgram.status !== 'COMPLETED' && (
              <div className="flex flex-wrap items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setEntryMode((m) => (m === 'INCOME' ? 'NONE' : 'INCOME'))}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                      entryMode === 'INCOME'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{entryMode === 'INCOME' ? 'जमा फॉर्म बंद करा' : 'या कार्यक्रमात जमा नोंदवा'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEntryMode((m) => (m === 'EXPENSE' ? 'NONE' : 'EXPENSE'))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                    entryMode === 'EXPENSE'
                      ? 'bg-red-700 text-white'
                      : 'border border-red-300 bg-red-50 text-red-900 hover:bg-red-100'
                  }`}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{entryMode === 'EXPENSE' ? 'खर्च फॉर्म बंद करा' : 'या कार्यक्रमात खर्च नोंदवा'}</span>
                </button>
              </div>
            )}

            {entryMode === 'INCOME' && isAdmin && selectedProgram.status !== 'COMPLETED' && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <h4 className="mb-2 text-sm font-semibold text-emerald-900">
                  नवीन जमा नोंद — {selectedProgram.name}
                </h4>
                <IncomeForm
                  fixedProgramId={selectedProgram.id}
                  fixedProgramName={selectedProgram.name}
                  defaultDate={new Date().toISOString().slice(0, 10)}
                  onSuccess={() => {
                    void loadAll(true);
                  }}
                />
              </div>
            )}

            {entryMode === 'EXPENSE' && selectedProgram.status !== 'COMPLETED' && (
              <div className="rounded-xl border border-red-200 bg-red-50/40 p-3">
                <h4 className="mb-2 text-sm font-semibold text-red-900">
                  नवीन खर्च नोंद — {selectedProgram.name}
                </h4>
                <ExpenseForm
                  fixedProgramId={selectedProgram.id}
                  fixedProgramName={selectedProgram.name}
                  defaultDate={new Date().toISOString().slice(0, 10)}
                  onSuccess={() => {
                    void loadAll(true);
                  }}
                />
              </div>
            )}

            {/* Tabs */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 pb-2">
                <button
                  type="button"
                  onClick={() => setTxTab('ALL')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    txTab === 'ALL'
                      ? 'bg-maroon text-[#FFF9EC]'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  सर्व व्यवहार ({selectedProgramRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTxTab('INCOME')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    txTab === 'INCOME'
                      ? 'bg-emerald-700 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  जमा ({selectedProgramRows.filter((r) => r.tx_type === 'INCOME').length})
                </button>
                <button
                  type="button"
                  onClick={() => setTxTab('EXPENSE')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    txTab === 'EXPENSE'
                      ? 'bg-red-700 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                  }`}
                >
                  खर्च ({selectedProgramRows.filter((r) => r.tx_type === 'EXPENSE').length})
                </button>
              </div>

              {visibleDetailRows.length === 0 ? (
                <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-center text-sm text-stone-500">
                  या विभागामध्ये सध्या कोणतेही व्यवहार उपलब्ध नाहीत.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-stone-200">
                  <table className="min-w-full divide-y divide-stone-200 table-responsive-text">
                    <thead className="bg-cream text-maroon">
                      <tr>
                        <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">तारीख</th>
                        <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">प्रकार</th>
                        <th className="px-3 py-2 text-left font-semibold">वर्ग / वर्णन</th>
                        <th className="px-3 py-2 text-left font-semibold">दाते / विक्रेता</th>
                        <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">पावती / व्हाउचर</th>
                        <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">मोड</th>
                        <th className="px-3 py-2 text-left font-semibold whitespace-nowrap">स्थिती</th>
                        <th className="px-3 py-2 text-right font-semibold whitespace-nowrap">रक्कम</th>
                        <th className="px-3 py-2 text-center font-semibold whitespace-nowrap">पावती</th>
                        {isAdmin && <th className="px-3 py-2 text-center font-semibold whitespace-nowrap">क्रिया</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 bg-white">
                      {visibleDetailRows.map((row) => {
                        const isIncome = row.tx_type === 'INCOME';
                        const statusLabel = row.cancelled
                          ? 'रद्द'
                          : STATUS_LABEL_BY_TX[row.approval_status];
                        const statusClass = row.cancelled
                          ? 'bg-stone-200 text-stone-700'
                          : row.approval_status === 'APPROVED'
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : row.approval_status === 'PENDING'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-red-50 text-red-800 border border-red-200';
                        const docNo = isIncome ? row.receipt_number : row.voucher_number;
                        const person = isIncome ? row.payer : row.vendor;

                        return (
                          <tr key={row.id} className={row.cancelled ? 'opacity-65 bg-stone-50/70' : ''}>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {row.date}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-medium">
                              <span className={isIncome ? 'text-emerald-700' : 'text-red-700'}>
                                {isIncome ? 'जमा' : 'खर्च'}
                              </span>
                            </td>
                            <td className="px-3 py-2 min-w-[160px]">
                              <p className="font-medium text-stone-800">{row.category}</p>
                              <p className="text-xs text-stone-600">{row.description}</p>
                            </td>
                            <td className="px-3 py-2 text-stone-700">{person || '-'}</td>
                            <td className="px-3 py-2 whitespace-nowrap text-stone-600 tabular-nums">
                              {docNo || '-'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap text-stone-700">
                              {PAYMENT_LABEL[row.payment_mode] || row.payment_mode}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className={`inline-block rounded px-2 py-0.5 badge-text ${statusClass}`}>
                                {statusLabel}
                              </span>
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums ${
                                row.cancelled
                                  ? 'line-through text-stone-500'
                                  : isIncome
                                  ? 'text-emerald-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {formatMoney(Number(row.amount), currencySymbol)}
                            </td>
                            <td className="px-3 py-2 text-center whitespace-nowrap">
                              {canShareOfficialReceipt(row) ? (
                                <button
                                  type="button"
                                  onClick={() => setReceiptRow(row)}
                                  className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11.5px] sm:text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  <span>पावती</span>
                                </button>
                              ) : (
                                <span className="text-xs text-stone-400">-</span>
                              )}
                            </td>
                            {isAdmin && (
                              <td className="px-3 py-2 text-center whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  {!row.cancelled && row.approval_status === 'APPROVED' && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingTransaction(row)}
                                      className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                                      aria-label="व्यवहार संपादित करा"
                                    >
                                      <Edit2 className="h-3.5 w-3.5" />
                                      <span>संपादित</span>
                                    </button>
                                  )}
                                  {!row.cancelled && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setPendingCancelTransaction(row);
                                        setTransactionCancelReason('');
                                        setTransactionActionError('');
                                      }}
                                      className="inline-flex items-center gap-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-xs font-medium text-red-800 hover:bg-red-100"
                                      aria-label="व्यवहार हटवा किंवा रद्द करा"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                      <span>हटवा</span>
                                    </button>
                                  )}
                                </div>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="text-xs text-stone-500">
                फक्त मंजूर व रद्द न केलेले व्यवहार वरील आर्थिक एकूण रकमेत धरले जातात. बंद झालेल्या कार्यक्रमांचा संपूर्ण इतिहास कायम सुरक्षित ठेवला जातो.
              </p>
            </div>
            </>
            )}
          </div>
        )}
      </Modal>

      {/* Edit a transaction from its program detail */}
      <Modal
        isOpen={Boolean(editingTransaction)}
        onClose={() => setEditingTransaction(null)}
        title={editingTransaction?.tx_type === 'INCOME' ? 'कार्यक्रम जमा व्यवहार संपादित करा' : 'कार्यक्रम खर्च व्यवहार संपादित करा'}
        maxWidthClass="max-w-3xl"
      >
        {editingTransaction && selectedProgram && (
          editingTransaction.tx_type === 'INCOME' ? (
            <IncomeForm
              editTransaction={toIncomeTransaction(editingTransaction)}
              fixedProgramId={selectedProgram.id}
              fixedProgramName={selectedProgram.name}
              onCancelEdit={() => setEditingTransaction(null)}
              onSuccess={() => {
                setEditingTransaction(null);
                void loadAll(true);
              }}
            />
          ) : (
            <ExpenseForm
              editTransaction={toExpenseTransaction(editingTransaction)}
              fixedProgramId={selectedProgram.id}
              fixedProgramName={selectedProgram.name}
              onCancelEdit={() => setEditingTransaction(null)}
              onSuccess={() => {
                setEditingTransaction(null);
                void loadAll(true);
              }}
            />
          )
        )}
      </Modal>

      {/* Cancel / remove a program transaction with audit-safe reason */}
      <Modal
        isOpen={Boolean(pendingCancelTransaction)}
        onClose={() => {
          if (transactionActionBusy) return;
          setPendingCancelTransaction(null);
          setTransactionCancelReason('');
          setTransactionActionError('');
        }}
        title="कार्यक्रमातील व्यवहार हटवा / रद्द करा"
      >
        {pendingCancelTransaction && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-semibold">
                {pendingCancelTransaction.tx_type === 'INCOME' ? 'जमा' : 'खर्च'} · {pendingCancelTransaction.category}
              </p>
              <p className="mt-1">{pendingCancelTransaction.description}</p>
              <p className="mt-1 font-semibold">
                {formatMoney(Number(pendingCancelTransaction.amount), currencySymbol)}
              </p>
            </div>
            <p className="text-sm text-stone-700">
              हा व्यवहार रद्द म्हणून नोंदवला जाईल. त्याचा audit history सुरक्षित राहील आणि आर्थिक एकूण रकमेत तो धरला जाणार नाही.
            </p>
            <label className="block text-sm font-medium text-stone-700">
              रद्द करण्याचे कारण *
              <textarea
                value={transactionCancelReason}
                onChange={(e) => setTransactionCancelReason(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-maroon focus:outline-none"
                placeholder="व्यवहार का रद्द करत आहात ते लिहा"
              />
            </label>
            {transactionActionError && (
              <p role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-sm text-red-700">
                {transactionActionError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={transactionActionBusy}
                onClick={() => {
                  setPendingCancelTransaction(null);
                  setTransactionCancelReason('');
                  setTransactionActionError('');
                }}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700 disabled:opacity-50"
              >
                मागे
              </button>
              <button
                type="button"
                disabled={transactionActionBusy || !transactionCancelReason.trim()}
                onClick={() => void handleCancelProgramTransaction()}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {transactionActionBusy ? 'प्रक्रिया सुरू…' : 'व्यवहार हटवा / रद्द करा'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Close/Complete Program Modal */}
      <Modal
        isOpen={Boolean(pendingCloseProgram)}
        onClose={() => setPendingCloseProgram(null)}
        title="कार्यक्रम पूर्ण / बंद करा"
      >
        {pendingCloseProgram && (
          <div className="space-y-4">
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-semibold">
                &ldquo;{pendingCloseProgram.name}&rdquo; हा कार्यक्रम बंद करायचा आहे का?
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-amber-900">
                लक्षात ठेवा: एकदा कार्यक्रम <strong>बंद झालेले कार्यक्रम</strong> विभागात गेल्यानंतर त्याची तारीख बदलता येणार नाही आणि तो पुन्हा आगामी किंवा सुरू करता येणार नाही. त्याचे सर्व जुने व्यवहार आणि पावत्या इतिहासात सुरक्षित राहतील.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingCloseProgram(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                रद्द करा
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmCloseProgram()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>होय, कार्यक्रम बंद करा</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Delete Program Modal */}
      <Modal
        isOpen={Boolean(pendingDeleteProgram)}
        onClose={() => setPendingDeleteProgram(null)}
        title="कार्यक्रम हटवा"
      >
        {pendingDeleteProgram && (
          <div className="space-y-4">
            <p className="text-sm text-stone-800">
              &ldquo;<strong>{pendingDeleteProgram.name}</strong>&rdquo; हा कार्यक्रम कायमचा हटवायचा आहे का? ही कृती परत करता येणार नाही.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteProgram(null)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                रद्द करा
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>होय, कायमचा हटवा</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Blocked Explanation Modal (program has transactions) */}
      <Modal
        isOpen={Boolean(deleteBlockedInfo)}
        onClose={() => setDeleteBlockedInfo(null)}
        title="हा कार्यक्रम थेट हटवता येत नाही"
      >
        {deleteBlockedInfo && (
          <div className="space-y-4">
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              <p className="font-semibold">
                &ldquo;{deleteBlockedInfo.program.name}&rdquo; मध्ये एकूण {deleteBlockedInfo.txCount} व्यवहार नोंदवलेले आहेत.
              </p>
              <p className="mt-1.5 text-xs leading-relaxed">
                आर्थिक हिशोब सुरक्षित ठेवण्यासाठी डेटाबेस नियमानुसार व्यवहार असलेला कार्यक्रम थेट हटवता येत नाही. कृपया आधी संबंधित व्यवहार काढा किंवा हा कार्यक्रम फक्त <strong>बंद झालेले कार्यक्रम</strong> मध्ये सुरक्षित ठेवा.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDeleteBlockedInfo(null)}
                className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618]"
              >
                समजले
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Receipt Share Modal */}
      <ReceiptShareModal
        isOpen={Boolean(receiptRow)}
        onClose={() => setReceiptRow(null)}
        row={receiptRow}
        settings={settings}
        programs={programs}
      />
    </div>
  );
};

export default Programs;
