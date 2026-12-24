import React, { useState } from 'react';
import {
  Bell,
  Calendar,
  Clock,
  Edit2,
  Eye,
  ImagePlus,
  Lock,
  MapPin,
  Plus,
  Repeat,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  importantEventService,
  validateEventBannerFile,
  type ImportantEvent,
  type ImportantEventInput,
  type ImportantEventVisibility,
} from '../../services/importantEventService';
import { formatMarathiDisplayDate } from '../../utils/marathiCalendar';
import {
  PROGRAM_EVENT_CATEGORY_OPTIONS,
  PROGRAM_RECURRENCE_OPTIONS,
  UNIFIED_CATEGORY_META_MAP,
  buildEventShareText,
  formatEventDateRangeMarathi,
  type ProgramEventCategory,
  type ProgramRecurrenceRule,
} from '../../utils/eventCalendarSync';
import { Modal } from '../common/Modal';

interface ImportantEventsManagerProps {
  events: ImportantEvent[];
  canManage: boolean;
  onRefresh: () => Promise<void>;
  embedded?: boolean;
}

const EMPTY_FORM: ImportantEventInput = {
  title: '',
  titleEn: '',
  description: '',
  eventDate: '',
  endDate: '',
  eventTime: '',
  location: '',
  imageUrl: null,
  visibility: 'PUBLIC',
  category: 'MANDAL_PROGRAM',
  recurrenceRule: 'NONE',
  notifyEnabled: false,
};

export const ImportantEventsManager: React.FC<ImportantEventsManagerProps> = ({
  events,
  canManage,
  onRefresh,
  embedded = false,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ImportantEventInput>(EMPTY_FORM);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [viewingEvent, setViewingEvent] = useState<ImportantEvent | null>(null);

  const openAdd = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError('');
    setModalOpen(true);
  };

  const openEdit = (ev: ImportantEvent) => {
    setEditingId(ev.id);
    setForm({
      title: ev.title,
      titleEn: ev.titleEn ?? '',
      description: ev.description ?? '',
      eventDate: ev.eventDate,
      endDate: ev.endDate ?? '',
      eventTime: ev.eventTime ?? '',
      location: ev.location ?? '',
      imageUrl: ev.imageUrl ?? null,
      visibility: ev.visibility,
      category: ev.category ?? 'MANDAL_PROGRAM',
      recurrenceRule: ev.recurrenceRule ?? 'NONE',
      notifyEnabled: Boolean(ev.notifyEnabled),
    });
    setError('');
    setModalOpen(true);
  };

  const handleBannerChange = async (file: File | null) => {
    if (!file) return;
    const check = validateEventBannerFile(file);
    if (!check.valid) {
      setError(check.error || 'अवैध फोटो.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const url = await importantEventService.uploadBanner(file);
      setForm((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'बॅनर अपलोड करता आला नाही.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      if (editingId) {
        await importantEventService.updateEvent(editingId, form);
      } else {
        await importantEventService.createEvent(form);
      }
      setModalOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'कार्यक्रम जतन करता आला नाही.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ev: ImportantEvent) => {
    try {
      await importantEventService.deleteEvent(ev.id);
      if (viewingEvent?.id === ev.id) setViewingEvent(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'कार्यक्रम हटवता आला नाही.');
    }
  };

  const handleShare = async (ev: ImportantEvent) => {
    const text = buildEventShareText({
      name: ev.title,
      titleEn: ev.titleEn,
      date: ev.eventDate,
      endDate: ev.endDate,
      eventTime: ev.eventTime,
      location: ev.location,
      description: ev.description,
    });
    try {
      if (navigator.share) {
        await navigator.share({ title: ev.title, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setShareNote('तपशील क्लिपबोर्डवर कॉपी झाले!');
        window.setTimeout(() => setShareNote(''), 2500);
      }
    } catch {
      // User cancelled share sheet
    }
  };

  return (
    <div className={embedded ? 'space-y-3' : 'space-y-3 rounded-xl border border-[#DFB967] bg-white p-4 shadow-sm'}>
      {embedded ? (
        canManage ? (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C85A17] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A6480E]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>नवीन कार्यक्रम जोडा</span>
            </button>
          </div>
        ) : null
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-100 pb-2.5">
          <div>
            <h4 className="text-sm font-bold text-[#7A231D] sm:text-base">
              महत्त्वाचे व आगामी कार्यक्रम (Single Source of Truth)
            </h4>
            <p className="text-xs text-[#6B4E3B]">
              येथे जोडलेले / संपादित केलेले कार्यक्रम <strong>Dashboard आगामी कार्यक्रम</strong>, <strong>मुख्य मराठी पंचांग दिनदर्शिका</strong> आणि <strong>दोन्ही बुकिंग कॅलेंडर</strong>मध्ये आपोआप समक्रमित होतात.
            </p>
          </div>

          {canManage && (
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#C85A17] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#A6480E]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>नवीन कार्यक्रम जोडा</span>
            </button>
          )}
        </div>
      )}

      {shareNote && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900">
          {shareNote}
        </p>
      )}

      {error && !modalOpen && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      )}

      {events.length === 0 ? (
        <p className="rounded-lg border border-dashed border-amber-200 bg-amber-50/40 px-4 py-5 text-center text-xs text-[#6B4E3B]">
          अद्याप कोणतेही कार्यक्रम नोंदवलेले नाहीत.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {events.map((ev) => {
            const catMeta = UNIFIED_CATEGORY_META_MAP[ev.category] ?? UNIFIED_CATEGORY_META_MAP.MANDAL_PROGRAM;
            return (
              <article
                key={ev.id}
                className="flex flex-col justify-between space-y-2.5 rounded-xl border border-amber-200 bg-[#FFFBF2] p-3.5"
              >
                <div className="space-y-2">
                  {ev.imageUrl && (
                    <img
                      src={ev.imageUrl}
                      alt={ev.title}
                      className="h-32 w-full rounded-lg border border-amber-200 object-cover"
                    />
                  )}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h5 className="font-bold text-[#7A231D] break-words">{ev.title}</h5>
                      {ev.titleEn && (
                        <p className="text-[11px] font-medium text-[#8B6239]">{ev.titleEn}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}>
                        {catMeta.label}
                      </span>
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          ev.visibility === 'PUBLIC'
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                            : 'border-amber-300 bg-amber-100 text-[#70430D]'
                        }`}
                      >
                        {ev.visibility === 'PUBLIC' ? <Eye className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        <span>{ev.visibility === 'PUBLIC' ? 'सार्वजनिक' : 'अंतर्गत'}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#6B4E3B]">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-[#C85A17]" />
                      {formatEventDateRangeMarathi(ev.eventDate, ev.endDate)}
                    </span>
                    {ev.eventTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-[#C85A17]" />
                        {ev.eventTime}
                      </span>
                    )}
                    {ev.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-[#C85A17]" />
                        {ev.location}
                      </span>
                    )}
                    {ev.recurrenceRule !== 'NONE' && (
                      <span className="inline-flex items-center gap-1 text-purple-800">
                        <Repeat className="h-3 w-3" /> {ev.recurrenceRule}
                      </span>
                    )}
                  </div>

                  {ev.description && (
                    <p className="line-clamp-2 text-xs text-stone-700">{ev.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-amber-200/70 pt-2">
                  <button
                    type="button"
                    onClick={() => setViewingEvent(ev)}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D] hover:bg-amber-50"
                  >
                    तपशील पहा
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShare(ev)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#70430D] hover:bg-amber-50"
                  >
                    <Share2 className="h-3 w-3" /> शेअर करा
                  </button>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        <Edit2 className="h-3 w-3" /> संपादित करा
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(ev)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3 w-3" /> हटवा
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <Modal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editingId ? 'कार्यक्रम संपादित करा' : 'नवीन कार्यक्रम जोडा'}
        >
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
            {error && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </p>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ie-title" className="mb-1 block text-xs font-semibold text-stone-700">
                  शीर्षक (मराठी) *
                </label>
                <input
                  id="ie-title"
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ie-title-en" className="mb-1 block text-xs font-semibold text-stone-700">
                  Title (English, ऐच्छिक)
                </label>
                <input
                  id="ie-title-en"
                  type="text"
                  value={form.titleEn ?? ''}
                  onChange={(e) => setForm({ ...form, titleEn: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ie-date" className="mb-1 block text-xs font-semibold text-stone-700">
                  सुरुवात तारीख *
                </label>
                <input
                  id="ie-date"
                  type="date"
                  required
                  value={form.eventDate}
                  onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ie-end-date" className="mb-1 block text-xs font-semibold text-stone-700">
                  समाप्ती तारीख (बहुदिवसीय असल्यास)
                </label>
                <input
                  id="ie-end-date"
                  type="date"
                  value={form.endDate ?? ''}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ie-time" className="mb-1 block text-xs font-semibold text-stone-700">
                  वेळ
                </label>
                <input
                  id="ie-time"
                  type="text"
                  placeholder="उदा. संध्याकाळी 6:00 वाजता"
                  value={form.eventTime ?? ''}
                  onChange={(e) => setForm({ ...form, eventTime: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="ie-location" className="mb-1 block text-xs font-semibold text-stone-700">
                  ठिकाण
                </label>
                <input
                  id="ie-location"
                  type="text"
                  placeholder="श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर"
                  value={form.location ?? ''}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="ie-cat" className="mb-1 block text-xs font-semibold text-stone-700">
                  प्रकार (Category)
                </label>
                <select
                  id="ie-cat"
                  value={form.category ?? 'MANDAL_PROGRAM'}
                  onChange={(e) =>
                    setForm({ ...form, category: e.target.value as ProgramEventCategory })
                  }
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs focus:border-[#C85A17] focus:outline-none"
                >
                  {PROGRAM_EVENT_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ie-rec" className="mb-1 block text-xs font-semibold text-stone-700">
                  पुनरावृत्ती
                </label>
                <select
                  id="ie-rec"
                  value={form.recurrenceRule ?? 'NONE'}
                  onChange={(e) =>
                    setForm({ ...form, recurrenceRule: e.target.value as ProgramRecurrenceRule })
                  }
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs focus:border-[#C85A17] focus:outline-none"
                >
                  {PROGRAM_RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ie-vis" className="mb-1 block text-xs font-semibold text-stone-700">
                  दृश्यमानता
                </label>
                <select
                  id="ie-vis"
                  value={form.visibility}
                  onChange={(e) =>
                    setForm({ ...form, visibility: e.target.value as ImportantEventVisibility })
                  }
                  className="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs focus:border-[#C85A17] focus:outline-none"
                >
                  <option value="PUBLIC">सार्वजनिक (Public)</option>
                  <option value="INTERNAL">अंतर्गत (Internal)</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="ie-desc" className="mb-1 block text-xs font-semibold text-stone-700">
                तपशील / माहिती
              </label>
              <textarea
                id="ie-desc"
                rows={3}
                value={form.description ?? ''}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#7A231D]">
                <input
                  type="checkbox"
                  checked={Boolean(form.notifyEnabled)}
                  onChange={(e) => setForm({ ...form, notifyEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-amber-400 text-[#C85A17]"
                />
                <Bell className="h-3.5 w-3.5 text-[#C85A17]" />
                <span>स्मरणपत्र व बदलांच्या सूचना सक्षम करा</span>
              </label>

              <div>
                <label
                  htmlFor="ie-banner"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-[#7A231D] hover:bg-amber-100"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploading ? 'अपलोड होत आहे…' : form.imageUrl ? 'बॅनर बदला' : 'बॅनर निवडा'}</span>
                </label>
                <input
                  id="ie-banner"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => void handleBannerChange(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            {form.imageUrl && (
              <img
                src={form.imageUrl}
                alt="बॅनर प्रीव्ह्यू"
                className="h-28 w-full rounded-lg border border-amber-200 object-cover"
              />
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700"
              >
                रद्द करा
              </button>
              <button
                type="submit"
                disabled={saving || uploading}
                className="rounded-lg bg-[#C85A17] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A6480E] disabled:opacity-50"
              >
                {saving ? 'जतन होत आहे…' : 'कार्यक्रम जतन करा'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Event Details Viewer Modal */}
      {viewingEvent && (
        <Modal
          isOpen={Boolean(viewingEvent)}
          onClose={() => setViewingEvent(null)}
          title={viewingEvent.title}
        >
          <div className="space-y-3 text-sm text-stone-700">
            {viewingEvent.imageUrl && (
              <img
                src={viewingEvent.imageUrl}
                alt={viewingEvent.title}
                className="max-h-56 w-full rounded-lg border border-amber-200 object-cover"
              />
            )}
            <p className="font-semibold text-[#7A231D]">
              {formatEventDateRangeMarathi(viewingEvent.eventDate, viewingEvent.endDate)}
              {viewingEvent.eventTime ? ` · ${viewingEvent.eventTime}` : ''}
            </p>
            {viewingEvent.location && (
              <p className="inline-flex items-center gap-1.5 text-xs text-stone-600">
                <MapPin className="h-4 w-4 text-[#C85A17]" /> {viewingEvent.location}
              </p>
            )}
            {viewingEvent.description && <p className="leading-relaxed">{viewingEvent.description}</p>}
            <p className="text-[11px] text-stone-500">
              स्रोत तारीख: {formatMarathiDisplayDate(viewingEvent.eventDate)}
            </p>
          </div>
        </Modal>
      )}
    </div>
  );
};
