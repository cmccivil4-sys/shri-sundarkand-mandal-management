import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  Clock,
  ExternalLink,
  Instagram,
  Mail,
  MapPin,
  Pencil,
  Phone,
  PhoneCall,
  Plus,
  Save,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { BRAND_TEXT, MandalLogo } from '../components/common/BrandAssets';
import { useLanguage } from '../contexts/LanguageContext';
import { useMandalRole } from '../hooks/useMandalRole';
import { MANDIR_FIXED_ADDRESS } from '../utils/pathBooking';
import { getRolePermissions } from '../utils/rolePermissions';
import { toDevanagariDigits } from '../utils/marathiCalendar';
import {
  MANDIR_MAP_URL,
  MAX_MANDAL_CONTACTS,
  createEmptyContactDraft,
  formatMailtoHref,
  formatTelHref,
  formatWhatsAppHref,
  loadContactsList,
  saveContactsList,
  validateContactList,
  type ContactValidationResult,
  type MandalContactEntry,
} from '../utils/mandalContact';

const INSTAGRAM_URL = 'https://www.instagram.com/sundarkand_mandal_urjanagar/';
const INSTAGRAM_HANDLE = '@sundarkand_mandal_urjanagar';

const ContactUs: React.FC = () => {
  const { language } = useLanguage();
  const { role, loading: roleLoading } = useMandalRole();
  const [contacts, setContacts] = useState<MandalContactEntry[]>(() => loadContactsList());
  const [isEditing, setIsEditing] = useState(false);
  const [drafts, setDrafts] = useState<MandalContactEntry[]>([]);
  const [errorsById, setErrorsById] = useState<Record<string, ContactValidationResult['errors']>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const nameInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const canEdit = !roleLoading && getRolePermissions(role).canEditContactDetails;

  useEffect(() => {
    if (!canEdit && isEditing) {
      setIsEditing(false);
      setErrorsById({});
      setPendingFocusId(null);
    }
  }, [canEdit, isEditing]);

  useEffect(() => {
    if (isEditing && pendingFocusId) {
      const target = nameInputRefs.current[pendingFocusId];
      if (target) {
        target.focus();
      }
      setPendingFocusId(null);
    }
  }, [isEditing, pendingFocusId, drafts]);

  const isEn = language === 'en';
  const isHi = language === 'hi';

  const formatNum = (n: number) => (isEn ? String(n) : toDevanagariDigits(n));

  const t = {
    heading: isEn ? 'Contact Us' : isHi ? 'संपर्क करें' : 'संपर्क करा',
    subtitle: isEn
      ? 'Reach Shri Sundarkand Mandal, Urjanagar for Path bookings, programs, and community inquiries.'
      : isHi
        ? 'पाठ बुकिंग, कार्यक्रमों या किसी भी जानकारी के लिए श्री सुंदरकांड मंडल, ऊर्जानगर से जुड़ें।'
        : 'सुंदरकांड पाठ बुकिंग, मंडळाचे कार्यक्रम किंवा इतर माहितीसाठी श्री सुंदरकांड मंडळ, ऊर्जानगरशी संपर्क साधा.',
    detailsTitle: isEn ? 'Contact Details' : isHi ? 'संपर्क विवरण' : 'संपर्क तपशील',
    detailsSub: isEn
      ? 'Official contact persons, mobile numbers, and emails for Mandal inquiries.'
      : isHi
        ? 'मंडल से संपर्क करने के लिए नाम, मोबाइल नंबर और ईमेल विवरण।'
        : 'मंडळाशी संपर्क साधण्यासाठी नाव, मोबाईल क्रमांक आणि ईमेल तपशील.',
    contactBadge: (idx: number) =>
      isEn ? `Contact ${idx + 1}` : isHi ? `संपर्क ${formatNum(idx + 1)}` : `संपर्क ${formatNum(idx + 1)}`,
    editBtn: isEn ? 'Edit' : isHi ? 'संपादित करें' : 'संपादित करा',
    addContactBtn: isEn ? 'Add Contact' : isHi ? 'संपर्क जोड़ें' : 'संपर्क जोडा',
    addAnotherBtn: isEn ? 'Add Another Contact' : isHi ? 'एक और संपर्क जोड़ें' : 'अजून संपर्क जोडा',
    removeBtn: isEn ? 'Remove' : isHi ? 'हटाएँ' : 'काढा',
    saveBtn: isEn ? 'Save' : isHi ? 'सहेजें' : 'जतन करा',
    cancelBtn: isEn ? 'Cancel' : isHi ? 'रद्द करें' : 'रद्द करा',
    savedMsg: isEn
      ? 'Contact details saved.'
      : isHi
        ? 'संपर्क विवरण सहेजा गया।'
        : 'संपर्क तपशील जतन केले.',
    maxLimitNote: isEn
      ? `You can add up to ${MAX_MANDAL_CONTACTS} contacts.`
      : isHi
        ? `अधिकतम ${formatNum(MAX_MANDAL_CONTACTS)} संपर्क जोड़े जा सकते हैं।`
        : `कमाल ${formatNum(MAX_MANDAL_CONTACTS)} संपर्क जोडता येतात.`,
    nameLabel: isEn ? 'Name' : isHi ? 'नाम' : 'नाव',
    namePlaceholder: isEn ? 'Enter contact name' : isHi ? 'संपर्क व्यक्ति का नाम लिखें' : 'संपर्क व्यक्तीचे नाव लिहा',
    roleLabel: isEn
      ? 'Role / Responsibility (optional)'
      : isHi
        ? 'पद / जिम्मेदारी (वैकल्पिक)'
        : 'पद / जबाबदारी (ऐच्छिक)',
    rolePlaceholder: isEn
      ? 'e.g. President, Secretary, Path Coordinator'
      : isHi
        ? 'उदा. अध्यक्ष, सचिव, पाठ समन्वयक'
        : 'उदा. अध्यक्ष, सचिव, पाठ समन्वयक',
    mobileLabel: isEn ? 'Mobile Number' : isHi ? 'मोबाइल नंबर' : 'मोबाईल क्रमांक',
    mobilePlaceholder: isEn ? 'e.g. +91 98XXXXXXXX' : isHi ? 'उदा. +91 98XXXXXXXX' : 'उदा. +91 98XXXXXXXX',
    emailLabel: isEn ? 'Email' : isHi ? 'ईमेल' : 'ईमेल',
    emailPlaceholder: isEn ? 'e.g. mandal@example.com' : isHi ? 'उदा. mandal@example.com' : 'उदा. mandal@example.com',
    notAdded: isEn ? 'Not added yet' : isHi ? 'अभी जोड़ा नहीं गया' : 'अद्याप जोडलेले नाही',
    emptyHintManager: isEn
      ? 'Tap Add Contact to add one or more names, mobile numbers, and emails.'
      : isHi
        ? 'एक या अधिक नाम, मोबाइल नंबर और ईमेल जोड़ने के लिए संपर्क जोड़ें पर क्लिक करें।'
        : 'एक किंवा अधिक नावे, मोबाईल क्रमांक आणि ईमेल जोडण्यासाठी संपर्क जोडा वर क्लिक करा.',
    emptyDraftMsg: isEn
      ? 'No contacts left. Tap "Add Another Contact" to add one, or Save to clear.'
      : isHi
        ? 'कोई संपर्क नहीं है। जोड़ने के लिए "एक और संपर्क जोड़ें" दबाएँ, या खाली सहेजें।'
        : 'सध्या एकही संपर्क नाही. जोडण्यासाठी "अजून संपर्क जोडा" दाबा किंवा जतन करा.',
    invalidMobile: isEn
      ? 'Please enter a valid mobile number (7–15 digits).'
      : isHi
        ? 'कृपया सही मोबाइल नंबर लिखें (7–15 अंक)।'
        : 'कृपया वैध मोबाईल क्रमांक लिहा (७–१५ अंक).',
    invalidEmail: isEn
      ? 'Please enter a valid email address.'
      : isHi
        ? 'कृपया सही ईमेल पता लिखें।'
        : 'कृपया वैध ईमेल पत्ता लिहा.',
    callBtn: isEn ? 'Call' : isHi ? 'कॉल करें' : 'कॉल करा',
    whatsappBtn: 'WhatsApp',
    emailBtn: isEn ? 'Send Email' : isHi ? 'ईमेल भेजें' : 'ईमेल पाठवा',
    locationTitle: isEn ? 'Temple Location' : isHi ? 'मंदिर पता' : 'मंदिराचे ठिकाण',
    locationDetail: isEn
      ? 'Chandrapur, Maharashtra'
      : isHi
        ? 'चंद्रपुर, महाराष्ट्र'
        : 'चंद्रपूर, महाराष्ट्र',
    openMapBtn: isEn ? 'Open in Google Maps' : isHi ? 'Google Maps पर देखें' : 'Google Maps वर पहा',
    timingTitle: isEn ? 'Weekly Path Schedule' : isHi ? 'साप्ताहिक पाठ समय' : 'साप्ताहिक पाठ वेळ',
    timingValue: isEn
      ? 'Every Saturday (Mandir Path)'
      : isHi
        ? 'हर शनिवार (मंदिर पाठ)'
        : 'दर शनिवार (मंदिरातील सुंदरकांड पाठ)',
    timingSub: isEn
      ? 'Home or other-location paths can be requested on other days via Path Booking.'
      : isHi
        ? 'अन्य दिनों पर घर या अन्य स्थान पर पाठ के लिए पाठ बुकिंग से अनुरोध करें।'
        : 'इतर दिवशी घरी किंवा इतर ठिकाणी पाठासाठी पाठ बुकिंग विभागात नोंदणी करा.',
    socialTitle: isEn ? 'Official Social Channel' : isHi ? 'आधिकारिक सोशल चैनल' : 'अधिकृत Instagram खाते',
    socialNote: isEn
      ? 'Follow updates, event photos, or send a direct message on Instagram.'
      : isHi
        ? 'कार्यक्रम अपडेट और फ़ोटो देखने या संदेश भेजने के लिए Instagram पर जुड़ें।'
        : 'कार्यक्रमांचे अपडेट्स, छायाचित्रे पाहण्यासाठी किंवा थेट संदेशासाठी Instagram वर संपर्क साधा.',
    openInstagram: isEn ? 'Open Instagram' : isHi ? 'Instagram खोलें' : 'Instagram उघडा',
    quickLinksTitle: isEn ? 'Quick Actions' : isHi ? 'त्वरित सुविधाएँ' : 'उपयुक्त दुवे',
    bookPath: isEn ? 'Book Sundarkand Path' : isHi ? 'पाठ बुकिंग करें' : 'पाठ बुकिंग करा',
    viewNotices: isEn ? 'View Notices' : isHi ? 'सूचनाएँ देखें' : 'मंडळाच्या सूचना पहा',
    viewLocation: isEn ? 'Mandir Location Map' : isHi ? 'मंदिर लोकेशन देखें' : 'मंदिराचे लोकेशन पहा',
  };

  const startEditing = () => {
    if (!canEdit) return;
    const initialDrafts =
      contacts.length > 0
        ? contacts.map((item) => ({ ...item, role: item.role ?? '' }))
        : [createEmptyContactDraft()];
    setDrafts(initialDrafts);
    setErrorsById({});
    setSavedNotice(false);
    setIsEditing(true);
    setPendingFocusId(initialDrafts[0]?.id ?? null);
  };

  const startAddingContact = () => {
    if (!canEdit) return;
    if (contacts.length >= MAX_MANDAL_CONTACTS) return;
    const extra = createEmptyContactDraft();
    const existing = contacts.map((item) => ({ ...item, role: item.role ?? '' }));
    setDrafts([...existing, extra]);
    setErrorsById({});
    setSavedNotice(false);
    setIsEditing(true);
    setPendingFocusId(extra.id);
  };

  const addDraftRow = () => {
    if (!canEdit || drafts.length >= MAX_MANDAL_CONTACTS) return;
    const extra = createEmptyContactDraft();
    setDrafts((prev) => [...prev, extra]);
    setPendingFocusId(extra.id);
  };

  const removeDraftRow = (id: string) => {
    setDrafts((prev) => prev.filter((item) => item.id !== id));
    setErrorsById((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const updateDraftField = (
    id: string,
    field: 'name' | 'role' | 'mobileNumber' | 'email',
    value: string,
  ) => {
    setDrafts((prev) => prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)));
    if ((field === 'mobileNumber' || field === 'email') && errorsById[id]?.[field]) {
      setErrorsById((prev) => {
        const entryErr = { ...prev[id] };
        delete entryErr[field];
        const next = { ...prev };
        if (Object.keys(entryErr).length === 0) {
          delete next[id];
        } else {
          next[id] = entryErr;
        }
        return next;
      });
    }
  };

  const cancelEditing = () => {
    setErrorsById({});
    setPendingFocusId(null);
    setIsEditing(false);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const validation = validateContactList(drafts);
    if (!validation.valid) {
      setErrorsById(validation.errorsById);
      return;
    }
    const updated = saveContactsList(drafts);
    setContacts(updated);
    setErrorsById({});
    setIsEditing(false);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5" data-no-translate>
      {/* Top Devotional Banner */}
      <section className="flex flex-col gap-4 rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#6B1D1D] via-[#84241E] to-[#9E3514] p-5 text-[#FFF9EC] shadow-md sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          <MandalLogo size="md" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#FDECC8]">
              {BRAND_TEXT.greeting} · {BRAND_TEXT.motto}
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold tracking-tight sm:text-2xl">
              {t.heading}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#FDECC8]/95 sm:text-sm">
              {t.subtitle}
            </p>
          </div>
        </div>
        <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#F5D37A]/70 bg-white/10 text-[#FFE59A] sm:flex">
          <PhoneCall className="h-6 w-6" aria-hidden="true" />
        </div>
      </section>

      {/* Main Split: Editable Contact Details + Quick Actions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="lg:col-span-2 rounded-2xl border-2 border-[#D7AD52] bg-white p-4 shadow-sm sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5D8BF] pb-3">
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 text-base font-bold text-maroon sm:text-lg">
                <PhoneCall className="h-5 w-5 shrink-0 text-forest" aria-hidden="true" />
                <span>{t.detailsTitle}</span>
                {contacts.length > 1 && (
                  <span className="text-xs font-semibold text-[#7A5B47]">
                    ({formatNum(contacts.length)})
                  </span>
                )}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#6B4E3B]">{t.detailsSub}</p>
            </div>
            {canEdit && !isEditing && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {contacts.length < MAX_MANDAL_CONTACTS && (
                  <button
                    type="button"
                    data-testid="contact-add-btn"
                    onClick={startAddingContact}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.addContactBtn}</span>
                  </button>
                )}
                {contacts.length > 0 && (
                  <button
                    type="button"
                    data-testid="contact-edit-btn"
                    onClick={startEditing}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#D7AD52] bg-[#FFFBF2] px-3 py-1.5 text-xs font-semibold text-[#7A231D] transition hover:bg-amber-100"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t.editBtn}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {savedNotice && (
            <p
              role="status"
              className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900"
            >
              <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t.savedMsg}</span>
            </p>
          )}

          {canEdit && isEditing ? (
            <form onSubmit={handleSave} className="space-y-4" noValidate>
              {drafts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#D7AD52] bg-[#FFFCF5] p-4 text-center text-xs text-[#6B4E3B]">
                  {t.emptyDraftMsg}
                </div>
              ) : (
                <div className="space-y-3.5">
                  {drafts.map((draft, index) => {
                    const rowErrors = errorsById[draft.id];
                    return (
                      <div
                        key={draft.id}
                        data-testid={`contact-draft-row-${index}`}
                        className="rounded-xl border border-[#D7AD52]/90 bg-[#FFFCF5] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-[#E5D8BF] pb-2">
                          <span className="text-xs font-bold text-maroon">
                            {t.contactBadge(index)}
                          </span>
                          <button
                            type="button"
                            data-testid={`contact-remove-btn-${index}`}
                            onClick={() => removeDraftRow(draft.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-50"
                            aria-label={`${t.removeBtn} ${t.contactBadge(index)}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t.removeBtn}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`contact-edit-name-${draft.id}`}
                              className="mb-1 block text-xs font-semibold text-[#5E4431]"
                            >
                              {t.nameLabel}
                            </label>
                            <input
                              ref={(el) => {
                                nameInputRefs.current[draft.id] = el;
                              }}
                              id={`contact-edit-name-${draft.id}`}
                              type="text"
                              value={draft.name}
                              onChange={(e) => updateDraftField(draft.id, 'name', e.target.value)}
                              placeholder={t.namePlaceholder}
                              className="w-full rounded-lg border border-[#C9B99B] bg-white px-3 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`contact-edit-role-${draft.id}`}
                              className="mb-1 block text-xs font-semibold text-[#5E4431]"
                            >
                              {t.roleLabel}
                            </label>
                            <input
                              id={`contact-edit-role-${draft.id}`}
                              type="text"
                              value={draft.role ?? ''}
                              onChange={(e) => updateDraftField(draft.id, 'role', e.target.value)}
                              placeholder={t.rolePlaceholder}
                              className="w-full rounded-lg border border-[#C9B99B] bg-white px-3 py-2 text-sm text-[#2C1810] focus:border-maroon focus:outline-none focus:ring-2 focus:ring-maroon/15"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <div>
                            <label
                              htmlFor={`contact-edit-mobile-${draft.id}`}
                              className="mb-1 block text-xs font-semibold text-[#5E4431]"
                            >
                              {t.mobileLabel}
                            </label>
                            <input
                              id={`contact-edit-mobile-${draft.id}`}
                              type="tel"
                              inputMode="tel"
                              value={draft.mobileNumber}
                              onChange={(e) =>
                                updateDraftField(draft.id, 'mobileNumber', e.target.value)
                              }
                              placeholder={t.mobilePlaceholder}
                              className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#2C1810] focus:outline-none focus:ring-2 ${
                                rowErrors?.mobileNumber
                                  ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
                                  : 'border-[#C9B99B] focus:border-maroon focus:ring-maroon/15'
                              }`}
                            />
                            {rowErrors?.mobileNumber && (
                              <p className="mt-1 text-xs font-medium text-red-700">
                                {t.invalidMobile}
                              </p>
                            )}
                          </div>

                          <div>
                            <label
                              htmlFor={`contact-edit-email-${draft.id}`}
                              className="mb-1 block text-xs font-semibold text-[#5E4431]"
                            >
                              {t.emailLabel}
                            </label>
                            <input
                              id={`contact-edit-email-${draft.id}`}
                              type="email"
                              inputMode="email"
                              value={draft.email}
                              onChange={(e) => updateDraftField(draft.id, 'email', e.target.value)}
                              placeholder={t.emailPlaceholder}
                              className={`w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#2C1810] focus:outline-none focus:ring-2 ${
                                rowErrors?.email
                                  ? 'border-red-400 focus:border-red-500 focus:ring-red-100'
                                  : 'border-[#C9B99B] focus:border-maroon focus:ring-maroon/15'
                              }`}
                            />
                            {rowErrors?.email && (
                              <p className="mt-1 text-xs font-medium text-red-700">
                                {t.invalidEmail}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {drafts.length < MAX_MANDAL_CONTACTS ? (
                <button
                  type="button"
                  data-testid="contact-add-another-btn"
                  onClick={addDraftRow}
                  className="inline-flex w-full min-h-[40px] items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#D7AD52] bg-[#FFFBF2] px-4 py-2 text-xs font-bold text-[#7A231D] transition hover:bg-amber-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t.addAnotherBtn}</span>
                </button>
              ) : (
                <p className="text-xs text-[#7A5B47]">{t.maxLimitNote}</p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  data-testid="contact-save-btn"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-maroon px-4 py-2 text-xs font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{t.saveBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={cancelEditing}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C9B99B] bg-white px-4 py-2 text-xs font-semibold text-[#5E4431] transition hover:bg-[#F7F1E5]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span>{t.cancelBtn}</span>
                </button>
              </div>
            </form>
          ) : contacts.length === 0 ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-maroon">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#9B2C2C]">
                      <User className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold">{t.nameLabel}</span>
                  </div>
                  <p className="text-sm italic text-[#8C7360]">{t.notAdded}</p>
                </div>

                <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-maroon">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#C85A17]">
                      <Phone className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold">{t.mobileLabel}</span>
                  </div>
                  <p className="text-sm italic text-[#8C7360]">{t.notAdded}</p>
                </div>

                <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-maroon">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#7A231D]">
                      <Mail className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-bold">{t.emailLabel}</span>
                  </div>
                  <p className="text-sm italic text-[#8C7360]">{t.notAdded}</p>
                </div>
              </div>
              {canEdit && <p className="text-xs text-[#6B4E3B]">{t.emptyHintManager}</p>}
            </div>
          ) : (
            <div className="space-y-4">
              {contacts.map((contact, index) => {
                const telHref = formatTelHref(contact.mobileNumber);
                const whatsAppHref = formatWhatsAppHref(contact.mobileNumber);
                const mailtoHref = formatMailtoHref(contact.email);
                const showCardHeader = contacts.length > 1 || Boolean(contact.role);

                return (
                  <div
                    key={contact.id}
                    data-testid={`contact-card-${index}`}
                    className={`space-y-3 ${
                      contacts.length > 1
                        ? 'rounded-xl border border-[#E5D8BF] bg-[#FFFDF8] p-3.5'
                        : ''
                    }`}
                  >
                    {showCardHeader && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE4CE] pb-2">
                        <span className="text-xs font-bold text-maroon">
                          {t.contactBadge(index)}
                        </span>
                        {contact.role && (
                          <span className="text-xs font-semibold text-[#7A5B47]">
                            {contact.role}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {/* Name */}
                      <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-1.5">
                        <div className="flex items-center gap-2 text-maroon">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#9B2C2C]">
                            <User className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="text-xs font-bold">{t.nameLabel}</span>
                        </div>
                        <p
                          className={`text-sm font-semibold break-words ${
                            contact.name ? 'text-[#2E2620]' : 'text-[#8C7360] italic font-normal'
                          }`}
                        >
                          {contact.name || t.notAdded}
                        </p>
                      </div>

                      {/* Mobile Number */}
                      <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-maroon">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#C85A17]">
                            <Phone className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="text-xs font-bold">{t.mobileLabel}</span>
                        </div>
                        <p
                          className={`text-sm font-semibold break-words ${
                            contact.mobileNumber
                              ? 'text-[#2E2620]'
                              : 'text-[#8C7360] italic font-normal'
                          }`}
                        >
                          {contact.mobileNumber || t.notAdded}
                        </p>
                        {(telHref || whatsAppHref) && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {telHref && (
                              <a
                                href={telHref}
                                className="inline-flex items-center gap-1 rounded-md bg-maroon px-2.5 py-1 text-[11px] font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
                              >
                                <Phone className="h-3 w-3" aria-hidden="true" />
                                <span>{t.callBtn}</span>
                              </a>
                            )}
                            {whatsAppHref && (
                              <a
                                href={whatsAppHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-emerald-800"
                              >
                                <span>{t.whatsappBtn}</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Email */}
                      <div className="rounded-xl border border-gold-light/80 bg-[#FFFCF5] p-3.5 space-y-2">
                        <div className="flex items-center gap-2 text-maroon">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#7A231D]">
                            <Mail className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="text-xs font-bold">{t.emailLabel}</span>
                        </div>
                        <p
                          className={`text-sm font-semibold break-all ${
                            contact.email ? 'text-[#2E2620]' : 'text-[#8C7360] italic font-normal'
                          }`}
                        >
                          {contact.email || t.notAdded}
                        </p>
                        {mailtoHref && (
                          <div className="pt-0.5">
                            <a
                              href={mailtoHref}
                              className="inline-flex items-center gap-1 rounded-md border border-[#D7AD52] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D] transition hover:bg-amber-50"
                            >
                              <Mail className="h-3 w-3" aria-hidden="true" />
                              <span>{t.emailBtn}</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Quick Links Panel */}
        <aside className="rounded-2xl border border-gold-light bg-[#FFFCF5] p-4 shadow-sm sm:p-5 space-y-3 h-fit">
          <h3 className="text-base font-bold text-maroon">{t.quickLinksTitle}</h3>
          <div className="space-y-2.5">
            <a
              href={MANDIR_MAP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-xl border border-[#D7AD52] bg-[#FFF4D8]/60 px-3.5 py-3 text-xs font-semibold text-[#5E2414] transition hover:bg-[#FFF4D8]"
            >
              <span className="inline-flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#9B2C2C]" aria-hidden="true" />
                {t.viewLocation}
              </span>
              <ExternalLink className="h-4 w-4 shrink-0 text-maroon" aria-hidden="true" />
            </a>

            <Link
              to="/programs#path-booking"
              className="flex items-center justify-between gap-2 rounded-xl border border-gold-light bg-white px-3.5 py-3 text-xs font-semibold text-[#2E2620] transition hover:border-maroon/40 hover:bg-cream"
            >
              <span className="inline-flex items-center gap-2">
                <CalendarClock className="h-4 w-4 shrink-0 text-[#C85A17]" aria-hidden="true" />
                {t.bookPath}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-maroon" aria-hidden="true" />
            </Link>

            <Link
              to="/notifications"
              className="flex items-center justify-between gap-2 rounded-xl border border-gold-light bg-white px-3.5 py-3 text-xs font-semibold text-[#2E2620] transition hover:border-maroon/40 hover:bg-cream"
            >
              <span className="inline-flex items-center gap-2">
                <Bell className="h-4 w-4 shrink-0 text-[#9B2C2C]" aria-hidden="true" />
                {t.viewNotices}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-maroon" aria-hidden="true" />
            </Link>

            <a
              href={INSTAGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 rounded-xl border border-[#E8B7C8] bg-[#FFF4F7] px-3.5 py-3 text-xs font-semibold text-[#87245F] transition hover:bg-[#FDE8F0]"
            >
              <span className="inline-flex items-center gap-2">
                <Instagram className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t.openInstagram}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </a>
          </div>
        </aside>
      </div>

      {/* Contact Info Cards: Temple Location, Weekly Schedule, Instagram */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-gold-light bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex items-center gap-2 text-maroon">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#9B2C2C]">
              <MapPin className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="text-sm font-bold">{t.locationTitle}</h3>
          </div>
          <div>
            <p className="text-sm font-semibold text-[#2E2620]">{MANDIR_FIXED_ADDRESS}</p>
            <p className="text-xs text-[#6B4E3B]">{t.locationDetail}</p>
          </div>
          <a
            href={MANDIR_MAP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-maroon px-3 py-1.5 text-xs font-bold text-[#FFF9EC] shadow-sm transition hover:bg-[#5c1618]"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.openMapBtn}</span>
            <ExternalLink className="h-3 w-3 opacity-85" aria-hidden="true" />
          </a>
        </div>

        <div className="rounded-2xl border border-gold-light bg-white p-4 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-maroon">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FFF4D8] text-[#C85A17]">
              <Clock className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="text-sm font-bold">{t.timingTitle}</h3>
          </div>
          <p className="text-sm font-semibold text-[#2E2620]">{t.timingValue}</p>
          <p className="text-xs leading-relaxed text-[#6B4E3B]">{t.timingSub}</p>
        </div>

        <div className="rounded-2xl border border-gold-light bg-white p-4 shadow-sm space-y-2">
          <div className="flex items-center gap-2 text-[#87245F]">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FFF4F7] text-[#C13584]">
              <Instagram className="h-4 w-4" aria-hidden="true" />
            </span>
            <h3 className="text-sm font-bold">{t.socialTitle}</h3>
          </div>
          <p className="text-xs leading-relaxed text-[#6B4E3B]">{t.socialNote}</p>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:opacity-90"
          >
            <Instagram className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{INSTAGRAM_HANDLE}</span>
          </a>
        </div>
      </div>
    </div>
  );
};

export default ContactUs;
