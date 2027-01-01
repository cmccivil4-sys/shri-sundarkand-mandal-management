import React, { useMemo, useState } from 'react';
import { Edit2, Plus, Trash2, Phone, Mail, Search, RefreshCw, FileText } from 'lucide-react';
import type { Member } from '../../types/Transaction';
import {
  createCloudMember,
  deleteCloudMember,
  updateCloudMember,
} from '../../services/cloudDirectoryService';
import { Modal } from '../common/Modal';
import { usePinVerification } from '../../contexts/PinVerificationContext';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

interface MemberDirectoryPanelProps {
  members: Member[];
  loading: boolean;
  error: string;
  canManage: boolean;
  canDelete: boolean;
  onRefresh: () => Promise<void>;
}

const EMPTY_FORM = {
  name: '',
  role: 'सदस्य',
  phone: '',
  email: '',
  address: '',
  joinedDate: '',
  birthDate: '',
  active: true,
  notes: '',
};

export const MemberDirectoryPanel: React.FC<MemberDirectoryPanelProps> = ({
  members,
  loading,
  error,
  canManage,
  canDelete,
  onRefresh,
}) => {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 300);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [modalError, setModalError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [pendingDelete, setPendingDelete] = useState<Member | null>(null);
  const { requirePin } = usePinVerification();

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLocaleLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      [m.name, m.role, m.phone ?? '', m.email ?? '', m.address ?? '']
        .join(' ')
        .toLocaleLowerCase()
        .includes(q)
    );
  }, [members, debouncedQuery]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalError('');
    setNotice(null);
    setModalOpen(true);
  };

  const openEdit = (member: Member) => {
    setEditing(member);
    setForm({
      name: member.name,
      role: member.role ?? 'सदस्य',
      phone: member.phone ?? '',
      email: member.email ?? '',
      address: member.address ?? '',
      joinedDate: member.joinedDate ?? '',
      birthDate: member.birthDate ?? '',
      active: member.active,
      notes: member.notes ?? '',
    });
    setModalError('');
    setNotice(null);
    setModalOpen(true);
  };

  const openDelete = (member: Member) => {
    setDeleteError('');
    setNotice(null);
    setPendingDelete(member);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || busy) return;
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setModalError('कृपया सभासदाचे पूर्ण नाव प्रविष्ट करा.');
      return;
    }
    const trimmedEmail = form.email.trim();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setModalError('कृपया वैध ईमेल पत्ता प्रविष्ट करा किंवा हे फील्ड रिकामे ठेवा.');
      return;
    }
    setBusy(true);
    setModalError('');
    setNotice(null);
    try {
      if (editing) {
        await updateCloudMember(editing.id, { ...form, name: trimmedName, email: trimmedEmail });
        setNotice({ type: 'ok', text: `"${trimmedName}" यांची माहिती अद्यतनित झाली.` });
      } else {
        await createCloudMember({ ...form, name: trimmedName, email: trimmedEmail });
        setNotice({ type: 'ok', text: `"${trimmedName}" यांचा निर्देशिकेत समावेश झाला.` });
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'सभासद माहिती जतन करता आली नाही.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete || !canDelete || busy) return;
    const pinOk = await requirePin({ actionLabel: 'सभासद निर्देशिकेतून हटवा' });
    if (!pinOk) return;
    setBusy(true);
    setDeleteError('');
    setNotice(null);
    try {
      await deleteCloudMember(pendingDelete.id, 'Removed from Member Directory');
      setNotice({ type: 'ok', text: `"${pendingDelete.name}" यांना निर्देशिकेतून हटवले.` });
      setPendingDelete(null);
      await onRefresh();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'सभासद हटवता आला नाही.');
    } finally {
      setBusy(false);
    }
  };

  const handleContributionPdfExport = async () => {
    if (!canManage) return;
    setPdfBusy(true);
    setNotice(null);
    try {
      const [{ loadCloudFinancialSnapshot }, { buildMemberContributionReport }, { exportMemberContributionPdf }] =
        await Promise.all([
          import('../../services/cloudReportingService'),
          import('../../utils/memberContributions'),
          import('../../services/exportService'),
        ]);
      const snapshot = await loadCloudFinancialSnapshot();
      const report = buildMemberContributionReport(snapshot.transactions, members, {
        periodLabel: 'संपूर्ण कालावधी (All-Time)',
      });
      const result = await exportMemberContributionPdf(report, {
        ...snapshot.settings,
        showCancelledInReports: false,
      });
      setNotice(
        result.success
          ? { type: 'ok', text: `योगदान PDF तयार झाला: ${result.fileName}` }
          : { type: 'err', text: result.error || 'योगदान PDF तयार करता आला नाही.' }
      );
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'योगदान PDF तयार करता आला नाही.',
      });
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="नाव, पद किंवा मोबाईल शोधा…"
            aria-label="सभासद निर्देशिका शोधा"
            className="w-full rounded-lg border border-stone-300 bg-white pl-9 pr-3 py-2 text-sm focus:border-maroon focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void onRefresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>रीफ्रेश</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => void handleContributionPdfExport()}
              disabled={pdfBusy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light bg-cream px-3 py-2 text-xs font-medium text-maroon hover:bg-[#f2e8d4] transition disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{pdfBusy ? 'PDF तयार होत आहे…' : 'योगदान PDF'}</span>
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-3.5 py-2 text-xs font-medium text-[#FFF9EC] hover:bg-[#5c1618] transition"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>नवीन सभासद जोडा</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading && members.length === 0 ? (
        <div role="status" aria-label="सभासद निर्देशिका लोड होत आहे" className="space-y-2.5">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} aria-hidden="true" className="flex items-center gap-3 rounded-lg border border-stone-200 bg-white p-3">
              <div className="h-10 w-10 animate-pulse rounded-full bg-stone-200" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-1/3 animate-pulse rounded bg-stone-200" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-stone-100" />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-center text-sm text-stone-500">
          जुळणारा कोणताही सभासद आढळला नाही.
        </p>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="sm:hidden space-y-2.5">
            {filtered.map((m) => (
              <div key={m.id} className="rounded-xl border border-stone-200 bg-white p-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 break-words">{m.name}</p>
                    <p className="text-xs text-gray-600">{m.role}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                      m.active
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-stone-100 text-stone-600 border border-stone-200'
                    }`}
                  >
                    {m.active ? 'सक्रिय' : 'निष्क्रिय'}
                  </span>
                </div>
                {m.phone && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-700 tabular-nums">
                    <Phone className="h-3.5 w-3.5 text-forest" /> {m.phone}
                  </p>
                )}
                {m.email && (
                  <p className="flex items-center gap-1.5 text-xs text-gray-700 break-all">
                    <Mail className="h-3.5 w-3.5 text-forest shrink-0" /> {m.email}
                  </p>
                )}
                {canManage && (
                  <div className="flex items-center gap-2 border-t border-stone-100 pt-2">
                    <button
                      type="button"
                      onClick={() => openEdit(m)}
                      className="inline-flex items-center gap-1 rounded border border-stone-300 px-2.5 py-1 text-xs font-medium text-stone-700"
                    >
                      <Edit2 className="h-3 w-3" /> संपादित
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => openDelete(m)}
                        className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700"
                      >
                        <Trash2 className="h-3 w-3" /> हटवा
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Desktop / Tablet Table */}
          <div className="hidden sm:block overflow-x-auto rounded-lg border border-stone-200">
            <table className="min-w-full text-sm">
              <thead className="bg-cream text-maroon">
                <tr className="border-b text-left">
                  <th className="p-2.5 font-semibold">नाव</th>
                  <th className="p-2.5 font-semibold">पद / जबाबदारी</th>
                  <th className="p-2.5 font-semibold">संपर्क</th>
                  <th className="p-2.5 font-semibold">स्थिती</th>
                  {canManage && <th className="p-2.5 text-right font-semibold">क्रिया</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 bg-white">
                {filtered.map((m) => (
                  <tr key={m.id}>
                    <td className="p-2.5 font-medium text-gray-900">{m.name}</td>
                    <td className="p-2.5 text-gray-700">{m.role}</td>
                    <td className="p-2.5 text-xs text-gray-600 space-y-0.5">
                      {m.phone && <div className="tabular-nums">{m.phone}</div>}
                      {m.email && <div className="break-all">{m.email}</div>}
                      {!m.phone && !m.email && <span>-</span>}
                    </td>
                    <td className="p-2.5 whitespace-nowrap">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-medium ${
                          m.active
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-stone-100 text-stone-600 border border-stone-200'
                        }`}
                      >
                        {m.active ? 'सक्रिय' : 'निष्क्रिय'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="p-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(m)}
                            className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                          >
                            <Edit2 className="h-3.5 w-3.5" /> संपादित
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => openDelete(m)}
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> हटवा
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!busy) {
            setModalOpen(false);
            setModalError('');
          }
        }}
        title={editing ? 'सभासद माहिती संपादित करा' : 'नवीन सभासद जोडा'}
      >
        <form noValidate onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
          {modalError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {modalError}
            </div>
          )}
          <div>
            <label htmlFor="member-dir-name" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">पूर्ण नाव *</label>
            <input
              id="member-dir-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="member-dir-role" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">पद / जबाबदारी</label>
              <input
                id="member-dir-role"
                type="text"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="member-dir-phone" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">मोबाईल क्रमांक</label>
              <input
                id="member-dir-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="member-dir-email" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">ईमेल</label>
              <input
                id="member-dir-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="member-dir-joined" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">सदस्यता दिनांक</label>
              <input
                id="member-dir-joined"
                type="date"
                value={form.joinedDate}
                onChange={(e) => setForm({ ...form, joinedDate: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="member-dir-birth-date" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">जन्मतारीख (ऐच्छिक)</label>
              <input
                id="member-dir-birth-date"
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm({ ...form, birthDate: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
              />
              <p className="mt-1 text-[11px] text-stone-500">ही माहिती फक्त Admin आणि Co-Admin यांना दिसेल.</p>
            </div>
          </div>
          <div>
            <label htmlFor="member-dir-address" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">पत्ता</label>
            <input
              id="member-dir-address"
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="member-dir-notes" className="mb-1 block text-xs sm:text-sm font-medium text-gray-700">नोंद (ऐच्छिक)</label>
            <textarea
              id="member-dir-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            <span>सक्रिय सभासद</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setModalOpen(false);
                setModalError('');
              }}
              className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] disabled:opacity-50"
            >
              {busy ? 'जतन होत आहे…' : 'जतन करा'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Admin-only Delete Confirmation */}
      <Modal
        isOpen={Boolean(pendingDelete)}
        onClose={() => {
          if (!busy) {
            setPendingDelete(null);
            setDeleteError('');
          }
        }}
        title="सभासद निर्देशिकेतून हटवा"
      >
        {pendingDelete && (
          <div className="space-y-4">
            <p className="text-sm text-gray-800">
              &ldquo;<strong>{pendingDelete.name}</strong>&rdquo; यांना सभासद निर्देशिकेतून कायमचे हटवायचे आहे का?
            </p>
            {deleteError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPendingDelete(null);
                  setDeleteError('');
                }}
                className="rounded-lg border border-stone-300 px-4 py-2 text-sm text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {busy ? 'हटवत आहे…' : 'होय, कायमचे हटवा'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
