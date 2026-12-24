import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CalendarDays,
  ChevronRight,
  Edit2,
  ExternalLink,
  Eye,
  FolderClosed,
  LayoutList,
  Lock,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { IncomeForm } from '../components/income/IncomeForm';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { ReceiptShareModal } from '../components/ledger/ReceiptShareModal';
import { PathBookingPanel } from '../components/programs/PathBookingPanel';
import {
  createCloudProgram,
  uploadProgramImage,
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
  formatProgramDateMarathi,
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

interface ProgramCardProps {
  program: Program;
  summary: ProgramFinancialSummary;
  currencySymbol: string;
  isAdmin: boolean;
  busyId: string | null;
  onOpenDetail: (program: Program) => void;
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
  onStatusChange,
  onEdit,
  onRequestDelete,
}) => {
  const meta = PROGRAM_STATUS_META[program.status];
  const isBusy = busyId === program.id;
  const isClosed = isProgramCompleted(program.status);
  const statusOptions = getAllowedProgramStatusOptions(program.status);

  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [program.imageUrl]);

  return (
    <article
      className="flex flex-col justify-between rounded-xl border border-gold-light/80 bg-white p-4 shadow-sm transition hover:border-amber-400 hover:shadow-md"
      data-testid={`program-card-${program.id}`}
    >
      <div className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h4 className="card-title text-maroon break-words">
              {program.name}
            </h4>
            <p className="mt-1 flex items-center gap-1.5 meta-text text-stone-600">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <span>{formatProgramDateMarathi(program.date)}</span>
            </p>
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

        {program.imageUrl && !imageBroken && (
          <img
            src={program.imageUrl}
            alt={program.name}
            loading="lazy"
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

  const viewMode: 'list' | 'booking' = useMemo(() => {
    if (location.hash === '#path-booking') return 'booking';
    return searchParams.get('tab') === 'booking' ? 'booking' : 'list';
  }, [location.hash, searchParams]);

  const sectionView: ProgramSectionView = useMemo(() => {
    if (viewMode !== 'list') return 'overview';
    const raw = searchParams.get('section');
    return isProgramSectionView(raw) ? raw : 'overview';
  }, [searchParams, viewMode]);

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add/Edit modal state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [form, setForm] = useState<{
    name: string;
    date: string;
    description: string;
    abstract: string;
    status: ProgramStatus;
    imageUrl: string;
  }>({ name: '', date: '', description: '', abstract: '', status: 'PLANNED', imageUrl: '' });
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

  const grouped = useMemo(() => groupProgramsByStatus(programs), [programs]);
  const counts = useMemo(() => getProgramCounts(programs), [programs]);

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
    setForm({ name: '', date: '', description: '', abstract: '', status: 'PLANNED', imageUrl: '' });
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
      date: program.date,
      description: program.description ?? '',
      abstract: program.abstract ?? '',
      status: program.status,
      imageUrl: program.imageUrl ?? '',
    });
    setImageFile(null);
    setFormError('');
    setIsFormModalOpen(true);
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
      setFormError('कार्यक्रमाचे नाव आणि तारीख आवश्यक आहे.');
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
      try {
        const imageUrl = imageFile ? await uploadProgramImage(imageFile) : form.imageUrl;
        await updateCloudProgram(editingProgram.id, {
          name: form.name,
          date: isProgramCompleted(editingProgram.status) ? editingProgram.date : form.date,
          description: form.description,
          abstract: form.abstract,
          status: isProgramCompleted(editingProgram.status) ? 'COMPLETED' : form.status,
          imageUrl,
        });
        revokePhotoObjectUrl();
        if (photoInputRef.current) photoInputRef.current.value = '';
        setImageFile(null);
        setNotice({ type: 'ok', text: `"${form.name.trim()}" कार्यक्रम यशस्वीरीत्या अद्यतनित केला.` });
        setIsFormModalOpen(false);
        setFormError('');
        await loadAll(true);
      } catch (error) {
        setFormError(error instanceof Error ? error.message : 'कार्यक्रम जतन करता आला नाही.');
      } finally {
        setIsSavingForm(false);
      }
      return;
    }

    const pinOk = await requirePin({ actionLabel: 'नवीन कार्यक्रम जोडा' });
    if (!pinOk) return;

    setIsSavingForm(true);
    try {
      // New programs ALWAYS start in आगामी कार्यक्रम (PLANNED)
      const imageUrl = imageFile ? await uploadProgramImage(imageFile) : undefined;
      await createCloudProgram({
        name: form.name,
        date: form.date,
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
        text: `"${form.name.trim()}" हा कार्यक्रम "आगामी कार्यक्रम" विभागात जोडला गेला.`,
      });
      setIsFormModalOpen(false);
      setFormError('');
      await loadAll(true);
    } catch (error) {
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

  const switchToTab = (tab: 'list' | 'booking') => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (tab === 'booking') {
        next.set('tab', 'booking');
        next.delete('section');
      } else {
        next.delete('tab');
        next.delete('section');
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
    <div className="mx-auto max-w-7xl space-y-6">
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
          <div className="inline-flex rounded-lg border border-gold-light bg-white p-0.5" role="tablist" aria-label="कार्यक्रम व पाठ बुकिंग विभाग">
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
              aria-selected={viewMode === 'booking'}
              onClick={() => switchToTab('booking')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition ${
                viewMode === 'booking' ? 'bg-maroon text-[#FFF9EC]' : 'text-maroon hover:bg-cream-deep'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span>पाठ बुकिंग</span>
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

      {/* Summary Counts (shown on कार्यक्रम यादी overview; each opens like its own page) */}
      {viewMode === 'list' && sectionView === 'overview' && (
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <button
          type="button"
          onClick={() => openSectionPage('upcoming')}
          className="group flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white p-3.5 sm:p-4 text-left shadow-sm transition hover:border-amber-400 hover:shadow-md"
        >
          <div className="min-w-0">
            <p className="text-[13px] sm:text-[13.5px] lg:text-sm font-medium leading-snug text-stone-600">आगामी कार्यक्रम</p>
            <p className="mt-1 kpi-value text-amber-800">{counts.upcoming}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="h-3 w-3 rounded-full bg-amber-500" aria-hidden="true" />
            <ChevronRight className="h-4 w-4 text-amber-700 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => openSectionPage('running')}
          className="group flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white p-3.5 sm:p-4 text-left shadow-sm transition hover:border-emerald-400 hover:shadow-md"
        >
          <div className="min-w-0">
            <p className="text-[13px] sm:text-[13.5px] lg:text-sm font-medium leading-snug text-stone-600">सुरू असलेले कार्यक्रम</p>
            <p className="mt-1 kpi-value text-emerald-800">{counts.running}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="h-3 w-3 rounded-full bg-emerald-600" aria-hidden="true" />
            <ChevronRight className="h-4 w-4 text-emerald-700 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => openSectionPage('closed')}
          className="group flex items-center justify-between gap-2 rounded-xl border border-stone-300 bg-white p-3.5 sm:p-4 text-left shadow-sm transition hover:border-stone-500 hover:shadow-md"
        >
          <div className="min-w-0">
            <p className="text-[13px] sm:text-[13.5px] lg:text-sm font-medium leading-snug text-stone-600">बंद झालेले कार्यक्रम</p>
            <p className="mt-1 kpi-value text-stone-700">{counts.closed}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <FolderClosed className="h-5 w-5 text-stone-500" aria-hidden="true" />
            <ChevronRight className="h-4 w-4 text-stone-600 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </div>
        </button>
      </div>
      )}

      {viewMode === 'booking' ? (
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
            कार्यक्रम व्यवस्थापन / पाठ बुकिंग
          </span>
        </div>
        <PathBookingPanel canManage={isAdmin} />
      </div>
      ) : loading ? (
        <div className="rounded-xl border border-gold-light bg-white p-8 text-center text-sm text-stone-500">
          {isAdmin ? 'कार्यक्रम व व्यवहार लोड होत आहेत…' : 'कार्यक्रम माहिती लोड होत आहे…'}
        </div>
      ) : activeSectionMeta ? (
        /* Dedicated full-page sub-view for आगामी / सुरू असलेले / बंद झालेले कार्यक्रम */
        <section
          id={activeSectionMeta.sectionId}
          aria-labelledby="heading-section-page"
          className={`space-y-5 rounded-xl border ${activeSectionMeta.borderClass} ${activeSectionMeta.bgClass} p-4 sm:p-6 shadow-sm`}
        >
          <div className="flex flex-col gap-3 border-b border-stone-200/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => openSectionPage('overview')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>मागे जा</span>
              </button>
              <span className="text-xs text-stone-500">
                कार्यक्रम व्यवस्थापन / {PROGRAM_STATUS_META[activeSectionMeta.status].sectionTitle}
              </span>
            </div>

            <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-gold-light bg-white p-0.5">
              {([
                { key: 'upcoming', label: `आगामी (${counts.upcoming})` },
                { key: 'running', label: `सुरू (${counts.running})` },
                { key: 'closed', label: `बंद (${counts.closed})` },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => openSectionPage(tab.key)}
                  aria-current={sectionView === tab.key ? 'page' : undefined}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition ${
                    sectionView === tab.key
                      ? 'bg-maroon text-[#FFF9EC]'
                      : 'text-stone-700 hover:bg-cream-deep'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h3 id="heading-section-page" className="flex items-center gap-2 page-title text-maroon">
              {activeSectionMeta.status === 'COMPLETED' ? (
                <FolderClosed className="h-5 w-5 shrink-0 text-stone-600" aria-hidden="true" />
              ) : (
                <span className={`h-3 w-3 shrink-0 rounded-full ${activeSectionMeta.dotClass}`} aria-hidden="true" />
              )}
              <span>{PROGRAM_STATUS_META[activeSectionMeta.status].sectionTitle}</span>
              <span className={`text-base font-semibold tabular-nums ${activeSectionMeta.countClass}`}>
                ({activeSectionMeta.items.length})
              </span>
            </h3>
            <p className="mt-1 body-copy text-stone-600">{activeSectionMeta.subtitle}</p>
          </div>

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
                  onStatusChange={(p, status) => void handleStatusChange(p, status)}
                  onEdit={openEditModal}
                  onRequestDelete={handleRequestDelete}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className="space-y-6">
          {/* Section 1: आगामी कार्यक्रम */}
          <section
            id="programs-upcoming"
            aria-labelledby="heading-upcoming"
            className="space-y-4 rounded-xl border border-amber-200/80 bg-[#FFFDF7] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-3">
              <div>
                <h3 id="heading-upcoming" className="flex items-center gap-2 section-title text-maroon">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                  <span>{PROGRAM_STATUS_META.PLANNED.sectionTitle}</span>
                  <span className="text-[13.5px] sm:text-sm font-semibold text-amber-800 tabular-nums">
                    ({grouped.upcoming.length})
                  </span>
                </h3>
                <p className="mt-0.5 meta-text text-stone-600">
                  {PROGRAM_STATUS_META.PLANNED.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSectionPage('upcoming')}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-50"
              >
                <span>स्वतंत्र पानावर उघडा</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {grouped.upcoming.length === 0 ? (
              <p className="rounded-lg border border-dashed border-amber-200 bg-white px-4 py-6 text-center text-sm text-stone-500">
                {PROGRAM_STATUS_META.PLANNED.emptyText}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {grouped.upcoming.map((program) => (
                  <ProgramCard
                    key={program.id}
                    program={program}
                    summary={summariesByProgramId.get(program.id) ?? emptySummary}
                    currencySymbol={currencySymbol}
                    isAdmin={isAdmin}
                    busyId={busyId}
                    onOpenDetail={openDetailModal}
                    onStatusChange={(p, status) => void handleStatusChange(p, status)}
                    onEdit={openEditModal}
                    onRequestDelete={handleRequestDelete}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Section 2: सुरू असलेले कार्यक्रम */}
          <section
            id="programs-running"
            aria-labelledby="heading-running"
            className="space-y-4 rounded-xl border border-emerald-200/80 bg-[#F8FCF9] p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 pb-3">
              <div>
                <h3 id="heading-running" className="flex items-center gap-2 section-title text-maroon">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  <span>{PROGRAM_STATUS_META.ONGOING.sectionTitle}</span>
                  <span className="text-[13.5px] sm:text-sm font-semibold text-emerald-800 tabular-nums">
                    ({grouped.running.length})
                  </span>
                </h3>
                <p className="mt-0.5 meta-text text-stone-600">
                  {PROGRAM_STATUS_META.ONGOING.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSectionPage('running')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 transition hover:bg-emerald-50"
              >
                <span>स्वतंत्र पानावर उघडा</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {grouped.running.length === 0 ? (
              <p className="rounded-lg border border-dashed border-emerald-200 bg-white px-4 py-6 text-center text-sm text-stone-500">
                {PROGRAM_STATUS_META.ONGOING.emptyText}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {grouped.running.map((program) => (
                  <ProgramCard
                    key={program.id}
                    program={program}
                    summary={summariesByProgramId.get(program.id) ?? emptySummary}
                    currencySymbol={currencySymbol}
                    isAdmin={isAdmin}
                    busyId={busyId}
                    onOpenDetail={openDetailModal}
                    onStatusChange={(p, status) => void handleStatusChange(p, status)}
                    onEdit={openEditModal}
                    onRequestDelete={handleRequestDelete}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Section 3: बंद झालेले कार्यक्रम (Opens as a dedicated new page view) */}
          <section
            id="programs-closed-folder"
            aria-labelledby="heading-closed"
            className="overflow-hidden rounded-xl border border-stone-300 bg-stone-50 shadow-sm"
          >
            <button
              type="button"
              onClick={() => openSectionPage('closed')}
              className="group flex w-full items-center justify-between gap-3 px-4 py-4 text-left transition hover:bg-stone-100 sm:px-5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-stone-300 bg-white text-stone-700">
                  <FolderClosed className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h3 id="heading-closed" className="section-title text-stone-800">
                    {PROGRAM_STATUS_META.COMPLETED.sectionTitle}{' '}
                    <span className="text-[13.5px] sm:text-sm font-semibold text-stone-600 tabular-nums">
                      ({grouped.closed.length})
                    </span>
                  </h3>
                  <p className="meta-text text-stone-600">
                    {isAdmin
                      ? PROGRAM_STATUS_META.COMPLETED.subtitle
                      : 'पूर्ण झालेले किंवा बंद केलेले कार्यक्रम.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 text-xs font-semibold text-stone-700">
                <span className="hidden sm:inline">स्वतंत्र पानावर उघडा</span>
                <ChevronRight className="h-5 w-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </div>
            </button>
          </section>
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

            <div>
              <label htmlFor="program-name" className="mb-1 block text-sm font-medium text-stone-700">
                कार्यक्रमाचे नाव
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
              <label htmlFor="program-date" className="mb-1 block text-sm font-medium text-stone-700">
                तारीख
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
              {editingProgram && !canRescheduleProgram(editingProgram.status) && (
                <p className="mt-1 flex items-center gap-1 text-xs text-stone-600">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>बंद झालेल्या कार्यक्रमाची तारीख बदलून तो पुन्हा नियोजित करता येत नाही.</span>
                </p>
              )}
            </div>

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
              <div className="space-y-1">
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
                  <span className="text-xs text-stone-600">
                    {formatProgramDateMarathi(selectedProgram.date)}
                  </span>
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
                  loading="lazy"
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
