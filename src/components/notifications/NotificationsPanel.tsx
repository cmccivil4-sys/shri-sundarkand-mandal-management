import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Plus,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { notificationService } from '../../services/notificationService';
import { useLanguage } from '../../contexts/LanguageContext';
import {
  MANDAL_NOTIFICATIONS_CHANGED_EVENT,
  NOTIFICATION_CATEGORIES,
  canManageNotifications,
  filterNotificationsByCategory,
  formatNotificationDate,
  getNotificationCategoryMeta,
  markNotificationsSeen,
  validateNotificationInput,
  type MandalNotification,
  type NotificationCategory,
} from '../../utils/notifications';
import type { AppRole } from '../../utils/rolePermissions';

interface NotificationsPanelProps {
  role: AppRole | null;
  compact?: boolean;
  maxCompactItems?: number;
  onCountChange?: (totalCount: number) => void;
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  role,
  compact = false,
  maxCompactItems = 4,
  onCountChange,
}) => {
  const { language } = useLanguage();
  const canManage = canManageNotifications(role);

  const [items, setItems] = useState<MandalNotification[]>([]);
  const [backendConnected, setBackendConnected] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | 'ALL'>('ALL');
  const [query, setQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MandalNotification | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formCategory, setFormCategory] = useState<NotificationCategory>('GENERAL');
  const [formPinned, setFormPinned] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const t = {
    createBtn:
      language === 'en'
        ? 'New Notification'
        : language === 'hi'
          ? 'नई सूचना'
          : 'नवीन सूचना तयार करा',
    editTitle:
      language === 'en'
        ? 'Edit Notification'
        : language === 'hi'
          ? 'सूचना संपादित करें'
          : 'सूचना संपादित करा',
    createTitle:
      language === 'en'
        ? 'Create Notification'
        : language === 'hi'
          ? 'नई सूचना बनाएं'
          : 'नवीन सूचना तयार करा',
    titleLabel:
      language === 'en' ? 'Title *' : language === 'hi' ? 'शीर्षक *' : 'शीर्षक *',
    titlePlaceholder:
      language === 'en'
        ? 'e.g. Saturday Sundarkand Path Timing'
        : language === 'hi'
          ? 'उदा. शनिवार सुंदरकांड पाठ समय'
          : 'उदा. शनिवार सुंदरकांड पाठ वेळ सूचना',
    messageLabel:
      language === 'en' ? 'Message *' : language === 'hi' ? 'संदेश *' : 'संदेश / तपशील *',
    messagePlaceholder:
      language === 'en'
        ? 'Write clear announcement details for all members and devotees.'
        : language === 'hi'
          ? 'सभी सदस्यों और भक्तों के लिए सूचना का विवरण लिखें।'
          : 'सर्व सभासद व भाविकांसाठी स्पष्ट सूचना तपशील लिहा.',
    categoryLabel:
      language === 'en' ? 'Category' : language === 'hi' ? 'प्रकार' : 'प्रकार',
    pinLabel:
      language === 'en'
        ? 'Pin at top'
        : language === 'hi'
          ? 'ऊपर पिन करें'
          : 'सूचना सर्वात वर पिन करा',
    saveBtn:
      language === 'en' ? 'Save' : language === 'hi' ? 'सहेजें' : 'जतन करा',
    savingBtn:
      language === 'en' ? 'Saving…' : language === 'hi' ? 'सहेजा जा रहा है…' : 'जतन होत आहे…',
    cancelBtn: language === 'en' ? 'Cancel' : language === 'hi' ? 'रद्द करें' : 'रद्द करा',
    allLabel: language === 'en' ? 'All' : language === 'hi' ? 'सभी' : 'सर्व',
    searchPlaceholder:
      language === 'en'
        ? 'Search notifications…'
        : language === 'hi'
          ? 'सूचना खोजें…'
          : 'सूचना शोधा…',
    empty:
      language === 'en'
        ? 'No notifications posted yet.'
        : language === 'hi'
          ? 'अभी कोई सूचना नहीं है।'
          : 'सध्या कोणतीही सूचना नोंदवलेली नाही.',
    viewAll:
      language === 'en'
        ? 'Open Full Notifications Page'
        : language === 'hi'
          ? 'संपूर्ण सूचना पृष्ठ खोलें'
          : 'संपूर्ण सूचना पान उघडा',
    readOnlyTag:
      language === 'en'
        ? 'View Only'
        : language === 'hi'
          ? 'केवल देखने के लिए'
          : 'केवळ पाहण्यासाठी',
    pinnedBadge: language === 'en' ? 'Pinned' : language === 'hi' ? 'पिन' : 'पिन',
    loading:
      language === 'en'
        ? 'Loading notifications…'
        : language === 'hi'
          ? 'सूचनाएं लोड हो रही हैं…'
          : 'सूचना लोड होत आहेत…',
    previewHint:
      language === 'en'
        ? 'Local preview storage is active until the mandal_notifications SQL migration is approved and applied.'
        : language === 'hi'
          ? 'mandal_notifications SQL माइग्रेशन लागू होने तक स्थानीय पूर्वावलोकन स्टोरेज सक्रिय है।'
          : 'mandal_notifications SQL migration मंजुरीनंतर लागू होईपर्यंत स्थानिक preview स्टोरेज सक्रिय आहे.',
    savedOk:
      language === 'en'
        ? 'Notification saved.'
        : language === 'hi'
          ? 'सूचना सहेजी गई।'
          : 'सूचना यशस्वीरीत्या जतन झाली.',
    deletedOk:
      language === 'en'
        ? 'Notification deleted.'
        : language === 'hi'
          ? 'सूचना हटा दी गई।'
          : 'सूचना हटवली गेली.',
    confirmDelete:
      language === 'en'
        ? 'Delete this notification?'
        : language === 'hi'
          ? 'क्या यह सूचना हटाना चाहते हैं?'
          : 'ही सूचना हटवायची आहे का?',
    byPrefix: language === 'en' ? 'Posted by' : language === 'hi' ? 'प्रेषक' : 'सूचनाकर्ता',
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await notificationService.listNotifications();
      setItems(res.items);
      setBackendConnected(res.backendConnected);
      onCountChange?.(res.items.length);
      if (res.items.length > 0) {
        markNotificationsSeen(res.items.map((n) => n.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'सूचना लोड करता आल्या नाहीत.');
    } finally {
      setLoading(false);
    }
  }, [onCountChange]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const handler = () => void load();
    window.addEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_NOTIFICATIONS_CHANGED_EVENT, handler);
  }, [load]);

  const filteredItems = useMemo(
    () => filterNotificationsByCategory(items, categoryFilter, query),
    [items, categoryFilter, query]
  );

  const visibleItems = compact ? filteredItems.slice(0, maxCompactItems) : filteredItems;

  const openCreateModal = () => {
    if (!canManage) return;
    setEditingItem(null);
    setFormTitle('');
    setFormMessage('');
    setFormCategory('GENERAL');
    setFormPinned(false);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (item: MandalNotification) => {
    if (!canManage) return;
    setEditingItem(item);
    setFormTitle(item.title);
    setFormMessage(item.message);
    setFormCategory(item.category);
    setFormPinned(item.pinned);
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const validation = validateNotificationInput({
      title: formTitle,
      message: formMessage,
      category: formCategory,
      pinned: formPinned,
    });
    if (!validation.valid) {
      setFormError(validation.errors[0]);
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      if (editingItem) {
        await notificationService.updateNotification(editingItem.id, {
          title: formTitle,
          message: formMessage,
          category: formCategory,
          pinned: formPinned,
        });
      } else {
        await notificationService.createNotification({
          title: formTitle,
          message: formMessage,
          category: formCategory,
          pinned: formPinned,
        });
      }
      setModalOpen(false);
      setNotice(t.savedOk);
      window.setTimeout(() => setNotice(''), 2500);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'सूचना जतन करता आली नाही.');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async (item: MandalNotification) => {
    if (!canManage) return;
    try {
      await notificationService.updateNotification(item.id, { pinned: !item.pinned });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'पिन बदलता आला नाही.');
    }
  };

  const handleDelete = async (item: MandalNotification) => {
    if (!canManage) return;
    try {
      await notificationService.deleteNotification(item.id);
      setNotice(t.deletedOk);
      window.setTimeout(() => setNotice(''), 2500);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'सूचना हटवता आली नाही.');
    }
  };

  return (
    <div data-no-translate className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {!canManage && (
            <span className="inline-flex items-center gap-1 rounded-md border border-gold-light bg-white/85 px-2 py-0.5 text-[11px] font-semibold text-[#6B4E3B]">
              <Bell className="h-3 w-3 text-forest" aria-hidden="true" />
              {t.readOnlyTag}
            </span>
          )}
          {!compact && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B6239]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="rounded-lg border border-gold-light bg-white py-1.5 pl-8 pr-3 text-xs text-[#2C1810] focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold-light/60 sm:text-sm"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            aria-label="सूचना रिफ्रेश करा"
            className="inline-flex items-center justify-center rounded-lg border border-gold-light bg-white/90 p-1.5 text-[#70430D] transition hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-maroon-dark sm:text-sm"
            >
              <Plus className="h-4 w-4 text-gold-light" aria-hidden="true" />
              <span>{t.createBtn}</span>
            </button>
          )}
          {compact && (
            <Link
              to="/notifications"
              className="inline-flex items-center gap-1 rounded-lg border border-[#D7AD52] bg-white/90 px-2.5 py-1.5 text-xs font-semibold text-[#70430D] transition hover:bg-white"
            >
              <span>{t.viewAll}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      {/* Category filters on full page */}
      {!compact && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
              categoryFilter === 'ALL'
                ? 'bg-maroon text-[#FFF9EC]'
                : 'border border-gold-light bg-white text-[#5C4030] hover:bg-cream'
            }`}
          >
            {t.allLabel} ({items.length})
          </button>
          {NOTIFICATION_CATEGORIES.map((cat) => {
            const meta = getNotificationCategoryMeta(cat, language);
            const count = items.filter((i) => i.category === cat).length;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                  categoryFilter === cat
                    ? 'bg-maroon text-[#FFF9EC]'
                    : 'border border-gold-light bg-white text-[#5C4030] hover:bg-cream'
                }`}
              >
                {meta.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {!backendConnected && canManage && !loading && (
        <p className="rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900">
          {t.previewHint}
        </p>
      )}

      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <p className="py-4 text-sm text-[#6B4E3B]">{t.loading}</p>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-xl border border-gold-light/70 bg-white/85 px-4 py-6 text-center text-sm text-[#6B4E3B]">
          <Bell className="mx-auto mb-2 h-6 w-6 text-gold" aria-hidden="true" />
          <p>{t.empty}</p>
        </div>
      ) : (
        <div className={`grid gap-3 ${compact ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
          {visibleItems.map((item) => {
            const catMeta = getNotificationCategoryMeta(item.category, language);
            return (
              <article
                key={item.id}
                className={`rounded-xl border bg-white/95 p-3.5 shadow-sm transition sm:p-4 ${
                  item.pinned
                    ? 'border-[#C89B3C] ring-1 ring-[#E8CC84]/50'
                    : 'border-[#E5C77E]/80'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.pinned && (
                        <span className="inline-flex items-center gap-1 rounded border border-gold bg-[#F7EED6] px-1.5 py-0.5 text-[10px] font-bold text-maroon">
                          <Pin className="h-3 w-3" aria-hidden="true" />
                          {t.pinnedBadge}
                        </span>
                      )}
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${catMeta.badgeClass}`}
                      >
                        {catMeta.label}
                      </span>
                    </div>
                    <h4 className="break-words text-sm font-bold leading-snug text-[#512D16] sm:text-base">
                      {item.title}
                    </h4>
                  </div>

                  {canManage && (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleTogglePin(item)}
                        aria-label={item.pinned ? 'पिन काढा' : 'सूचना पिन करा'}
                        title={item.pinned ? 'पिन काढा' : 'सूचना पिन करा'}
                        className="rounded-lg border border-stone-200 bg-white p-1.5 text-[#70430D] transition hover:bg-cream"
                      >
                        {item.pinned ? (
                          <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        aria-label="सूचना संपादित करा"
                        title="संपादित करा"
                        className="rounded-lg border border-stone-200 bg-white p-1.5 text-forest transition hover:bg-cream"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(item)}
                        aria-label="सूचना हटवा"
                        title="हटवा"
                        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-700 transition hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                <p className={`mt-2 whitespace-pre-line break-words text-sm leading-relaxed text-[#3D2518] ${compact ? 'line-clamp-3' : ''}`}>
                  {item.message}
                </p>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-2 text-[11px] text-[#7A5638]">
                  <span>
                    {formatNotificationDate(item.createdAt, language)}
                  </span>
                  {item.createdByName && (
                    <span>
                      {t.byPrefix}: <strong className="text-maroon">{item.createdByName}</strong>
                      {item.createdByRole === 'admin'
                        ? ' (Admin)'
                        : item.createdByRole === 'sub_admin'
                          ? ' (Co-Admin)'
                          : ''}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {compact && filteredItems.length > maxCompactItems && (
        <div className="pt-1 text-right">
          <Link
            to="/notifications"
            className="inline-flex items-center gap-1 text-xs font-semibold text-maroon hover:underline"
          >
            <span>
              +{filteredItems.length - maxCompactItems}{' '}
              {language === 'en' ? 'more notifications' : language === 'hi' ? 'और सूचनाएं' : 'अधिक सूचना पहा'}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Create / Edit Modal (strictly rendered only for Admin / Co-Admin) */}
      {canManage && modalOpen && (
        <Modal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          title={editingItem ? t.editTitle : t.createTitle}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            {formError && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {formError}
              </p>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#3D2518]">
                {t.titleLabel}
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                placeholder={t.titlePlaceholder}
                className="w-full rounded-lg border border-gold-light px-3 py-2 text-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold-light/60"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#3D2518]">
                {t.categoryLabel}
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as NotificationCategory)}
                className="w-full rounded-lg border border-gold-light bg-white px-3 py-2 text-sm focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold-light/60"
              >
                {NOTIFICATION_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {getNotificationCategoryMeta(cat, language).label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#3D2518]">
                {t.messageLabel}
              </label>
              <textarea
                required
                rows={4}
                maxLength={2000}
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                placeholder={t.messagePlaceholder}
                className="w-full rounded-lg border border-gold-light px-3 py-2 text-sm leading-relaxed focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold-light/60"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-[#3D2518]">
              <input
                type="checkbox"
                checked={formPinned}
                onChange={(e) => setFormPinned(e.target.checked)}
              />
              <span>{t.pinLabel}</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-sm font-medium text-[#4A2616] hover:bg-cream"
              >
                {t.cancelBtn}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-maroon px-4 py-2 text-sm font-semibold text-[#FFF9EC] transition hover:bg-maroon-dark disabled:opacity-50"
              >
                {saving ? t.savingBtn : t.saveBtn}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
