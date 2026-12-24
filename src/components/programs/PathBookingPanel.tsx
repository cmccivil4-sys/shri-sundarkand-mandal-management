import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  Home,
  Info,
  MapPin,
  MessageCircle,
  Search,
  Send,
  Share2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { pathBookingService } from '../../services/pathBookingService';
import { importantEventService, type ImportantEvent } from '../../services/importantEventService';
import {
  MANDIR_FIXED_ADDRESS,
  PATH_BOOKING_STATUS_CLASSES,
  PATH_BOOKING_STATUS_LABELS,
  PATH_BOOKING_TYPE_LABELS,
  PATH_VENUE_TYPE_LABELS,
  buildBookingReceiptMessage,
  buildWhatsAppBookingReceiptUrl,
  findClientSideSlotConflicts,
  getLocalTodayDateKey,
  validatePathBookingForType,
  type BookingAvailabilitySlot,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingType,
  type PathVenueType,
} from '../../utils/pathBooking';
import { formatMarathiDisplayDate } from '../../utils/marathiCalendar';
import { MANDAL_EVENTS_CHANGED_EVENT } from '../../utils/eventCalendarSync';
import { DevotionalBookingCalendar } from './DevotionalBookingCalendar';
import { ImportantEventsManager } from './ImportantEventsManager';

interface PathBookingPanelProps {
  canManage: boolean;
}

type ListFilter = 'ALL' | PathBookingType;

const createEmptySaturdayForm = (): PathBookingInput => ({
  bookingType: 'SATURDAY_MANDIR',
  venueType: 'MANDIR',
  familyName: '',
  mobile: '',
  preferredDate: '',
  startTime: '18:00',
  endTime: '20:30',
  address: MANDIR_FIXED_ADDRESS,
  participantsCount: 25,
  notes: '',
});

const createEmptyOtherDayForm = (): PathBookingInput => ({
  bookingType: 'OTHER_DAY',
  venueType: 'HOME',
  familyName: '',
  mobile: '',
  preferredDate: '',
  startTime: '18:00',
  endTime: '20:30',
  address: '',
  participantsCount: 25,
  notes: '',
});

export const PathBookingPanel: React.FC<PathBookingPanelProps> = ({ canManage }) => {
  const todayKey = useMemo(() => getLocalTodayDateKey(), []);

  // Option 1 (SATURDAY_MANDIR) independent state
  const [satCalendarOpen, setSatCalendarOpen] = useState(false);
  const [satFormOpen, setSatFormOpen] = useState(false);
  const [satForm, setSatForm] = useState<PathBookingInput>(createEmptySaturdayForm);
  const [satError, setSatError] = useState('');
  const [satSubmitting, setSatSubmitting] = useState(false);

  // Option 2 (OTHER_DAY) independent state
  const [otherCalendarOpen, setOtherCalendarOpen] = useState(false);
  const [otherFormOpen, setOtherFormOpen] = useState(false);
  const [otherForm, setOtherForm] = useState<PathBookingInput>(createEmptyOtherDayForm);
  const [otherError, setOtherError] = useState('');
  const [otherSubmitting, setOtherSubmitting] = useState(false);

  // Shared booking & synced Mandal events data
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [availability, setAvailability] = useState<BookingAvailabilitySlot[]>([]);
  const [importantEvents, setImportantEvents] = useState<ImportantEvent[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [latestReceiptBooking, setLatestReceiptBooking] = useState<PathBookingRequest | null>(null);
  const [bookingSearch, setBookingSearch] = useState('');
  const [listFilter, setListFilter] = useState<ListFilter>('ALL');

  // Admin/Co-Admin reschedule state
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [rescheduleEnd, setRescheduleEnd] = useState('');
  const [adminNote, setAdminNote] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bookingRes, eventsRes] = await Promise.all([
        pathBookingService.listBookings(),
        importantEventService.listEvents(),
      ]);
      setBookings(bookingRes.items);
      setAvailability(bookingRes.availability);
      setBackendConnected(bookingRes.backendConnected);
      setImportantEvents(eventsRes.items);
    } catch (e) {
      setNotice({
        type: 'err',
        text: e instanceof Error ? e.message : 'पाठ बुकिंग माहिती लोड करता आली नाही.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Automatically re-sync calendar markers whenever an Upcoming Event is created/edited/deleted
  useEffect(() => {
    const handler = () => void loadAll();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
  }, [loadAll]);

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (listFilter !== 'ALL' && b.bookingType !== listFilter) return false;
      if (!q) return true;
      return (
        b.familyName.toLowerCase().includes(q) ||
        b.mobile.includes(q) ||
        b.preferredDate.includes(q) ||
        b.address.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
      );
    });
  }, [bookings, listFilter, bookingSearch]);

  const handleCopyReceipt = async (booking: PathBookingRequest) => {
    const text = buildBookingReceiptMessage(booking);
    try {
      if (navigator.share) {
        await navigator.share({ title: `पाठ बुकिंग पावती - ${booking.familyName}`, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setNotice({ type: 'ok', text: 'बुकिंग पावती क्लिपबोर्डवर कॉपी झाली!' });
      }
    } catch {
      // User cancelled share dialog
    }
  };

  const satConflicts =
    satForm.preferredDate && satForm.startTime && satForm.endTime && satForm.endTime > satForm.startTime
      ? findClientSideSlotConflicts(satForm, bookings)
      : [];

  const otherConflicts =
    otherForm.preferredDate &&
    otherForm.startTime &&
    otherForm.endTime &&
    otherForm.endTime > otherForm.startTime
      ? findClientSideSlotConflicts(otherForm, bookings)
      : [];

  const handleSelectSaturdayDate = (dateKey: string) => {
    setSatForm((prev) => ({
      ...prev,
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      preferredDate: dateKey,
      address: MANDIR_FIXED_ADDRESS,
    }));
    setSatFormOpen(true);
    setSatError('');
    setNotice(null);
  };

  const handleSelectOtherDayDate = (dateKey: string) => {
    setOtherForm((prev) => ({
      ...prev,
      bookingType: 'OTHER_DAY',
      preferredDate: dateKey,
    }));
    setOtherFormOpen(true);
    setOtherError('');
    setNotice(null);
  };

  const handleSubmitSaturday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSatError('');
    setNotice(null);
    const payload: PathBookingInput = {
      ...satForm,
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      address: MANDIR_FIXED_ADDRESS,
      participantsCount: Number(satForm.participantsCount ?? 1),
    };
    const check = validatePathBookingForType(payload, 'SATURDAY_MANDIR', { todayKey });
    if (!check.valid) {
      setSatError(check.errors.join(' '));
      return;
    }

    setSatSubmitting(true);
    try {
      const created = await pathBookingService.createBooking(payload);
      setSatForm(createEmptySaturdayForm());
      setSatFormOpen(false);
      setLatestReceiptBooking(created);
      setNotice({
        type: 'ok',
        text: `${created.familyName} यांची "शनिवारचा पाठ – मंदिरात" बुकिंग विनंती नोंदवली गेली (स्थिती: प्रलंबित). मंजुरी मिळाल्यानंतरच स्लॉट राखीव होईल.`,
      });
      await loadAll();
    } catch (err) {
      setSatError(err instanceof Error ? err.message : 'शनिवार मंदिर पाठ विनंती पाठवता आली नाही.');
    } finally {
      setSatSubmitting(false);
    }
  };

  const handleSubmitOtherDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtherError('');
    setNotice(null);
    const venue: PathVenueType =
      otherForm.venueType === 'OTHER_LOCATION' ? 'OTHER_LOCATION' : 'HOME';
    const payload: PathBookingInput = {
      ...otherForm,
      bookingType: 'OTHER_DAY',
      venueType: venue,
      participantsCount: Number(otherForm.participantsCount ?? 1),
    };
    const check = validatePathBookingForType(payload, 'OTHER_DAY', { todayKey });
    if (!check.valid) {
      setOtherError(check.errors.join(' '));
      return;
    }

    setOtherSubmitting(true);
    try {
      const created = await pathBookingService.createBooking(payload);
      setOtherForm(createEmptyOtherDayForm());
      setOtherFormOpen(false);
      setLatestReceiptBooking(created);
      setNotice({
        type: 'ok',
        text: `${created.familyName} यांची "इतर दिवशी पाठ – ${PATH_VENUE_TYPE_LABELS[venue]}" बुकिंग विनंती नोंदवली गेली (स्थिती: प्रलंबित).`,
      });
      await loadAll();
    } catch (err) {
      setOtherError(err instanceof Error ? err.message : 'इतर दिवशी पाठ विनंती पाठवता आली नाही.');
    } finally {
      setOtherSubmitting(false);
    }
  };

  const handleStatusAction = async (
    id: string,
    status: 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'RESCHEDULED',
    patch?: { preferredDate?: string; startTime?: string; endTime?: string; adminNote?: string }
  ) => {
    if (!canManage) return;
    setNotice(null);
    try {
      await pathBookingService.updateBookingStatus(id, status, patch);
      setReschedulingId(null);
      setAdminNote('');
      setNotice({
        type: 'ok',
        text: `बुकिंग स्थिती "${PATH_BOOKING_STATUS_LABELS[status]}" अशी अद्यतनित केली.`,
      });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'बुकिंग स्थिती बदलता आली नाही.',
      });
    }
  };

  const openReschedule = (booking: PathBookingRequest) => {
    setReschedulingId(booking.id);
    setRescheduleDate(booking.preferredDate);
    setRescheduleStart(booking.startTime);
    setRescheduleEnd(booking.endTime);
    setAdminNote(booking.adminNote ?? '');
  };

  return (
    <section
      id="path-booking"
      aria-labelledby="path-booking-heading"
      className="space-y-5 rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-b from-[#FFFDF7] to-[#FFF6E5] p-4 shadow-sm sm:p-5"
    >
      {/* Single Main Tab Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-300/70 pb-3">
        <div>
          <h3
            id="path-booking-heading"
            className="section-title flex items-center gap-2 text-[#7A231D]"
          >
            <CalendarClock className="h-5 w-5 shrink-0 text-[#C85A17]" aria-hidden="true" />
            <span>पाठ बुकिंग (Path Booking)</span>
          </h3>
          <p className="mt-0.5 meta-text text-[#6B4E3B]">
            कृपया खालील दोन पर्यायांपैकी योग्य पर्याय निवडा आणि उपलब्ध तारीख तपासा. प्रलंबित विनंत्या तारीख ब्लॉक करत नाहीत — फक्त मंजूर बुकिंग स्लॉट राखीव ठेवतात.
          </p>
        </div>
      </div>

      {!backendConnected && !loading && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Preview मोड:</strong> नवीन <code>path_bookings</code> SQL मायग्रेशन Supabase वर लागू झाल्यानंतर सर्व बुकिंग विनंत्या कायमस्वरूपी जतन होतील.
          </p>
        </div>
      )}

      {notice && (
        <div
          role={notice.type === 'err' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="सूचना बंद करा"
            className="shrink-0 opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {latestReceiptBooking && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-emerald-400 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-950 shadow-sm">
          <div>
            <p className="font-bold">
              WhatsApp बुकिंग पावती तयार आहे — संदर्भ क्र. {latestReceiptBooking.id.slice(0, 8).toUpperCase()}
            </p>
            <p className="opacity-90">
              {latestReceiptBooking.familyName} · {formatMarathiDisplayDate(latestReceiptBooking.preferredDate)} · {latestReceiptBooking.startTime}–{latestReceiptBooking.endTime}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildWhatsAppBookingReceiptUrl(latestReceiptBooking)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#15803D]"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp पावती पाठवा
            </a>
            <button
              type="button"
              onClick={() => void handleCopyReceipt(latestReceiptBooking)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <Share2 className="h-3.5 w-3.5" /> शेअर / कॉपी
            </button>
            <button
              type="button"
              onClick={() => setLatestReceiptBooking(null)}
              aria-label="पावती पट्टी बंद करा"
              className="rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* EXACTLY TWO SEPARATE BOOKING OPTIONS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* OPTION 1: शनिवारचा पाठ – मंदिरात */}
        <article
          className={`flex flex-col justify-between gap-4 rounded-xl border-2 bg-white p-4 shadow-sm transition ${
            satCalendarOpen ? 'border-emerald-600 ring-2 ring-emerald-200' : 'border-emerald-300'
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800">
                  <Building2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h4 className="text-base font-bold text-emerald-950">शनिवारचा पाठ – मंदिरात</h4>
                  <p className="text-xs text-emerald-800">केवळ शनिवारसाठी · ठिकाण निश्चित: मंदिर</p>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                पर्याय १
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#6B4E3B]">
              श्री सुंदरकांड मंडळ मंदिरात दर शनिवारी होणाऱ्या साप्ताहिक सुंदरकांड पाठासाठी उपलब्ध शनिवार निवडा आणि बुकिंग विनंती सादर करा.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !satCalendarOpen;
              setSatCalendarOpen(next);
              if (next) {
                setOtherCalendarOpen(false);
                setOtherFormOpen(false);
              } else {
                setSatFormOpen(false);
              }
              setSatError('');
            }}
            aria-expanded={satCalendarOpen}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{satCalendarOpen ? 'शनिवार कॅलेंडर बंद करा' : 'पाठाची उपलब्धता तपासा'}</span>
          </button>
        </article>

        {/* OPTION 2: इतर दिवशी पाठ – घरी किंवा इतर ठिकाणी */}
        <article
          className={`flex flex-col justify-between gap-4 rounded-xl border-2 bg-white p-4 shadow-sm transition ${
            otherCalendarOpen ? 'border-[#C85A17] ring-2 ring-amber-200' : 'border-[#D7AD52]'
          }`}
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-[#C85A17]">
                  <Home className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h4 className="text-base font-bold text-[#7A231D]">
                    इतर दिवशी पाठ – घरी किंवा इतर ठिकाणी
                  </h4>
                  <p className="text-xs text-[#8B6239]">रविवार ते शुक्रवार · शनिवार बंद</p>
                </div>
              </div>
              <span className="shrink-0 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-[#70430D]">
                पर्याय २
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#6B4E3B]">
              शनिवार सोडून इतर कोणत्याही दिवशी आपल्या घरी किंवा इतर ठिकाणी सुंदरकांड पाठाचे आयोजन करण्यासाठी तारीख निवडा.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !otherCalendarOpen;
              setOtherCalendarOpen(next);
              if (next) {
                setSatCalendarOpen(false);
                setSatFormOpen(false);
              } else {
                setOtherFormOpen(false);
              }
              setOtherError('');
            }}
            aria-expanded={otherCalendarOpen}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg bg-[#C85A17] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#A6480E]"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{otherCalendarOpen ? 'इतर दिवस कॅलेंडर बंद करा' : 'तारीख उपलब्धता तपासा'}</span>
          </button>
        </article>
      </div>

      {/* FULL-WIDTH EXPANDED CALENDAR & FORM — OPTION 1: SATURDAY MANDIR */}
      {satCalendarOpen && (
        <div className="space-y-4 rounded-xl border-2 border-emerald-400 bg-white p-3.5 shadow-sm sm:p-4">
          <DevotionalBookingCalendar
            mode="SATURDAY_MANDIR"
            todayKey={todayKey}
            selectedDate={satForm.preferredDate}
            bookings={bookings}
            availability={availability}
            importantEvents={importantEvents}
            onSelectAvailableDate={handleSelectSaturdayDate}
          />

          {satFormOpen && satForm.preferredDate && (
            <form
              noValidate
              onSubmit={(e) => void handleSubmitSaturday(e)}
              className="space-y-3 rounded-xl border-2 border-emerald-400 bg-emerald-50/40 p-3.5 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-emerald-200 pb-2">
                <h5 className="text-sm font-bold text-emerald-950">
                  शनिवार मंदिर पाठ बुकिंग अर्ज
                </h5>
                <button
                  type="button"
                  onClick={() => setSatFormOpen(false)}
                  aria-label="शनिवार अर्ज बंद करा"
                  className="rounded border border-emerald-200 bg-white p-1 text-emerald-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900">
                <MapPin className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>ठिकाण (निश्चित / बदलता येत नाही): {MANDIR_FIXED_ADDRESS}</span>
              </div>

              {satError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {satError}
                </p>
              )}

              {satConflicts.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>या वेळेत आधीच मंजूर बुकिंग आहे. कृपया वेगळी वेळ निवडा.</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="sat-applicant" className="mb-1 block text-xs font-semibold text-stone-700">
                    अर्जदार / कुटुंबाचे नाव *
                  </label>
                  <input
                    id="sat-applicant"
                    type="text"
                    required
                    value={satForm.familyName}
                    onChange={(e) => setSatForm({ ...satForm, familyName: e.target.value })}
                    placeholder="उदा. श्री. पाटील कुटुंब"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sat-mobile" className="mb-1 block text-xs font-semibold text-stone-700">
                    मोबाईल क्रमांक *
                  </label>
                  <input
                    id="sat-mobile"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={satForm.mobile}
                    onChange={(e) => setSatForm({ ...satForm, mobile: e.target.value })}
                    placeholder="9876543210"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sat-selected-date" className="mb-1 block text-xs font-semibold text-stone-700">
                    निवडलेली शनिवारची तारीख
                  </label>
                  <input
                    id="sat-selected-date"
                    type="text"
                    readOnly
                    value={`${formatMarathiDisplayDate(satForm.preferredDate)} (${satForm.preferredDate})`}
                    className="w-full cursor-not-allowed rounded-lg border border-emerald-200 bg-emerald-100/70 px-3 py-2 text-xs font-semibold text-emerald-950"
                  />
                </div>

                <div>
                  <label htmlFor="sat-start-time" className="mb-1 block text-xs font-semibold text-stone-700">
                    सुरुवात वेळ *
                  </label>
                  <input
                    id="sat-start-time"
                    type="time"
                    required
                    value={satForm.startTime}
                    onChange={(e) => setSatForm({ ...satForm, startTime: e.target.value })}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sat-end-time" className="mb-1 block text-xs font-semibold text-stone-700">
                    समाप्ती वेळ *
                  </label>
                  <input
                    id="sat-end-time"
                    type="time"
                    required
                    value={satForm.endTime}
                    onChange={(e) => setSatForm({ ...satForm, endTime: e.target.value })}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="sat-participants" className="mb-1 block text-xs font-semibold text-stone-700">
                    सहभागींची संख्या *
                  </label>
                  <input
                    id="sat-participants"
                    type="number"
                    min={1}
                    max={2000}
                    required
                    value={satForm.participantsCount ?? 25}
                    onChange={(e) =>
                      setSatForm({ ...satForm, participantsCount: Number(e.target.value || 1) })
                    }
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="sat-notes" className="mb-1 block text-xs font-semibold text-stone-700">
                    अतिरिक्त माहिती (ऐच्छिक)
                  </label>
                  <textarea
                    id="sat-notes"
                    rows={2}
                    value={satForm.notes ?? ''}
                    onChange={(e) => setSatForm({ ...satForm, notes: e.target.value })}
                    placeholder="महाप्रसाद, पूजा साहित्य किंवा इतर सूचना"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSatFormOpen(false)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700"
                >
                  रद्द करा
                </button>
                <button
                  type="submit"
                  disabled={satSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{satSubmitting ? 'पाठवत आहे…' : 'शनिवार पाठ विनंती पाठवा'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* FULL-WIDTH EXPANDED CALENDAR & FORM — OPTION 2: OTHER DAY */}
      {otherCalendarOpen && (
        <div className="space-y-4 rounded-xl border-2 border-[#C85A17]/70 bg-white p-3.5 shadow-sm sm:p-4">
          <DevotionalBookingCalendar
            mode="OTHER_DAY"
            todayKey={todayKey}
            selectedDate={otherForm.preferredDate}
            bookings={bookings}
            availability={availability}
            importantEvents={importantEvents}
            onSelectAvailableDate={handleSelectOtherDayDate}
          />

          {otherFormOpen && otherForm.preferredDate && (
            <form
              noValidate
              onSubmit={(e) => void handleSubmitOtherDay(e)}
              className="space-y-3 rounded-xl border-2 border-[#C85A17]/60 bg-amber-50/40 p-3.5 sm:p-4"
            >
              <div className="flex items-center justify-between gap-2 border-b border-amber-200 pb-2">
                <h5 className="text-sm font-bold text-[#7A231D]">
                  इतर दिवशी पाठ बुकिंग अर्ज (शनिवार सोडून)
                </h5>
                <button
                  type="button"
                  onClick={() => setOtherFormOpen(false)}
                  aria-label="इतर दिवस अर्ज बंद करा"
                  className="rounded border border-amber-200 bg-white p-1 text-[#7A231D]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {otherError && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {otherError}
                </p>
              )}

              {otherConflicts.length > 0 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>या वेळेत आधीच मंजूर बुकिंग आहे. कृपया वेगळी वेळ निवडा.</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label htmlFor="other-applicant" className="mb-1 block text-xs font-semibold text-stone-700">
                    अर्जदार / कुटुंबाचे नाव *
                  </label>
                  <input
                    id="other-applicant"
                    type="text"
                    required
                    value={otherForm.familyName}
                    onChange={(e) => setOtherForm({ ...otherForm, familyName: e.target.value })}
                    placeholder="उदा. श्री. देशमुख कुटुंब"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="other-mobile" className="mb-1 block text-xs font-semibold text-stone-700">
                    मोबाईल क्रमांक *
                  </label>
                  <input
                    id="other-mobile"
                    type="tel"
                    inputMode="numeric"
                    required
                    value={otherForm.mobile}
                    onChange={(e) => setOtherForm({ ...otherForm, mobile: e.target.value })}
                    placeholder="9876543210"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="other-selected-date" className="mb-1 block text-xs font-semibold text-stone-700">
                    निवडलेली तारीख
                  </label>
                  <input
                    id="other-selected-date"
                    type="text"
                    readOnly
                    value={`${formatMarathiDisplayDate(otherForm.preferredDate)} (${otherForm.preferredDate})`}
                    className="w-full cursor-not-allowed rounded-lg border border-amber-300 bg-amber-100/70 px-3 py-2 text-xs font-semibold text-[#7A231D]"
                  />
                </div>

                <div>
                  <label htmlFor="other-venue-type" className="mb-1 block text-xs font-semibold text-stone-700">
                    ठिकाण प्रकार *
                  </label>
                  <select
                    id="other-venue-type"
                    value={otherForm.venueType ?? 'HOME'}
                    onChange={(e) =>
                      setOtherForm({ ...otherForm, venueType: e.target.value as PathVenueType })
                    }
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  >
                    <option value="HOME">घरी (Home)</option>
                    <option value="OTHER_LOCATION">इतर ठिकाण (Other Location)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="other-start-time" className="mb-1 block text-xs font-semibold text-stone-700">
                    सुरुवात वेळ *
                  </label>
                  <input
                    id="other-start-time"
                    type="time"
                    required
                    value={otherForm.startTime}
                    onChange={(e) => setOtherForm({ ...otherForm, startTime: e.target.value })}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="other-end-time" className="mb-1 block text-xs font-semibold text-stone-700">
                    समाप्ती वेळ *
                  </label>
                  <input
                    id="other-end-time"
                    type="time"
                    required
                    value={otherForm.endTime}
                    onChange={(e) => setOtherForm({ ...otherForm, endTime: e.target.value })}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="other-address" className="mb-1 block text-xs font-semibold text-stone-700">
                    संपूर्ण पत्ता *
                  </label>
                  <input
                    id="other-address"
                    type="text"
                    required
                    value={otherForm.address}
                    onChange={(e) => setOtherForm({ ...otherForm, address: e.target.value })}
                    placeholder="घर क्रमांक, कॉलनी, ऊर्जानगर, चंद्रपूर"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div>
                  <label htmlFor="other-participants" className="mb-1 block text-xs font-semibold text-stone-700">
                    सहभागींची संख्या *
                  </label>
                  <input
                    id="other-participants"
                    type="number"
                    min={1}
                    max={2000}
                    required
                    value={otherForm.participantsCount ?? 25}
                    onChange={(e) =>
                      setOtherForm({ ...otherForm, participantsCount: Number(e.target.value || 1) })
                    }
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-3">
                  <label htmlFor="other-notes" className="mb-1 block text-xs font-semibold text-stone-700">
                    अतिरिक्त माहिती (ऐच्छिक)
                  </label>
                  <input
                    id="other-notes"
                    type="text"
                    value={otherForm.notes ?? ''}
                    onChange={(e) => setOtherForm({ ...otherForm, notes: e.target.value })}
                    placeholder="विशेष सूचना किंवा व्यवस्था"
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm focus:border-[#C85A17] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOtherFormOpen(false)}
                  className="rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700"
                >
                  रद्द करा
                </button>
                <button
                  type="submit"
                  disabled={otherSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#C85A17] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A6480E] disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{otherSubmitting ? 'पाठवत आहे…' : 'इतर दिवस पाठ विनंती पाठवा'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Bookings List (Manager & Own Requests) */}
      <div className="space-y-3 rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h4 className="text-sm font-bold text-[#7A231D]">
            {canManage ? 'सर्व पाठ बुकिंग विनंत्या' : 'माझ्या पाठ बुकिंग विनंत्या'}
          </h4>
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B6239]" />
            <input
              type="search"
              value={bookingSearch}
              onChange={(e) => setBookingSearch(e.target.value)}
              placeholder="नाव, मोबाईल किंवा तारीख शोधा…"
              className="w-full rounded-lg border border-amber-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-[#C85A17] focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            { key: 'ALL', label: `सर्व (${bookings.length})` },
            {
              key: 'SATURDAY_MANDIR',
              label: `शनिवार मंदिर (${bookings.filter((b) => b.bookingType === 'SATURDAY_MANDIR').length})`,
            },
            {
              key: 'OTHER_DAY',
              label: `इतर दिवस (${bookings.filter((b) => b.bookingType === 'OTHER_DAY').length})`,
            },
          ] as const).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setListFilter(tab.key)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                listFilter === tab.key
                  ? 'border-[#7A231D] bg-[#7A231D] text-white'
                  : 'border-amber-200 bg-amber-50/50 text-[#7A231D] hover:bg-amber-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p className="py-4 text-center text-xs text-stone-500">माहिती लोड होत आहे…</p>
        ) : filteredBookings.length === 0 ? (
          <p className="rounded-lg border border-dashed border-amber-200 bg-amber-50/30 px-4 py-5 text-center text-xs text-[#6B4E3B]">
            अद्याप कोणत्याही पाठ बुकिंग विनंत्या नाहीत.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filteredBookings.map((b) => (
              <div
                key={b.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-amber-200 bg-[#FFFDF8] p-3.5 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#7A231D]">{b.familyName}</p>
                      <p className="text-[11px] font-semibold text-[#8B6239]">
                        {PATH_BOOKING_TYPE_LABELS[b.bookingType]} · {PATH_VENUE_TYPE_LABELS[b.venueType]}
                      </p>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${PATH_BOOKING_STATUS_CLASSES[b.status]}`}
                    >
                      {PATH_BOOKING_STATUS_LABELS[b.status]}
                    </span>
                  </div>
                  <p className="font-medium text-stone-800">
                    {formatMarathiDisplayDate(b.preferredDate)} · {b.startTime} – {b.endTime}
                  </p>
                  <p className="text-stone-600">{b.address}</p>
                  <p className="inline-flex items-center gap-3 text-stone-600">
                    <span>मो.: {b.mobile}</span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {b.participantsCount} सहभागी
                    </span>
                  </p>
                  {b.notes && <p className="italic text-stone-600">टीप: {b.notes}</p>}
                  {b.adminNote && (
                    <p className="rounded border border-blue-200 bg-blue-50 px-2 py-1 text-blue-900">
                      प्रशासक टीप: {b.adminNote}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <a
                      href={buildWhatsAppBookingReceiptUrl(b)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 py-1 font-semibold text-white hover:bg-[#15803D]"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> WhatsApp पावती
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyReceipt(b)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-[#7A231D] hover:bg-amber-50"
                    >
                      <Share2 className="h-3 w-3" /> शेअर / कॉपी
                    </button>
                  </div>
                </div>

                {canManage && reschedulingId !== b.id && (
                  <div className="flex flex-wrap items-center gap-1.5 border-t border-amber-200/70 pt-2">
                    {b.status !== 'APPROVED' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusAction(b.id, 'APPROVED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-900 hover:bg-emerald-100"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> मंजूर करा
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openReschedule(b)}
                      className="rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 font-semibold text-blue-900 hover:bg-blue-100"
                    >
                      वेळ बदला
                    </button>
                    {b.status !== 'REJECTED' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusAction(b.id, 'REJECTED')}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-800 hover:bg-red-100"
                      >
                        <XCircle className="h-3.5 w-3.5" /> नाकारा
                      </button>
                    )}
                    {b.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusAction(b.id, 'CANCELLED')}
                        className="rounded-lg border border-stone-300 bg-stone-100 px-2.5 py-1 font-semibold text-stone-700 hover:bg-stone-200"
                      >
                        रद्द करा
                      </button>
                    )}
                  </div>
                )}

                {canManage && reschedulingId === b.id && (
                  <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2.5">
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <input
                        type="date"
                        value={rescheduleDate}
                        onChange={(e) => setRescheduleDate(e.target.value)}
                        className="rounded border border-blue-200 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="time"
                        value={rescheduleStart}
                        onChange={(e) => setRescheduleStart(e.target.value)}
                        className="rounded border border-blue-200 bg-white px-2 py-1 text-xs"
                      />
                      <input
                        type="time"
                        value={rescheduleEnd}
                        onChange={(e) => setRescheduleEnd(e.target.value)}
                        className="rounded border border-blue-200 bg-white px-2 py-1 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      value={adminNote}
                      onChange={(e) => setAdminNote(e.target.value)}
                      placeholder="प्रशासक टीप (ऐच्छिक)"
                      className="w-full rounded border border-blue-200 bg-white px-2 py-1 text-xs"
                    />
                    <div className="flex justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setReschedulingId(null)}
                        className="rounded border border-stone-300 bg-white px-2 py-1 font-semibold text-stone-700"
                      >
                        रद्द
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleStatusAction(b.id, 'RESCHEDULED', {
                            preferredDate: rescheduleDate,
                            startTime: rescheduleStart,
                            endTime: rescheduleEnd,
                            adminNote,
                          })
                        }
                        className="rounded bg-blue-700 px-2.5 py-1 font-semibold text-white hover:bg-blue-800"
                      >
                        जतन करा
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Synchronized Important Events Manager (reads/writes public.programs — single source of truth) */}
      <ImportantEventsManager
        events={importantEvents}
        canManage={canManage}
        onRefresh={loadAll}
      />
    </section>
  );
};
