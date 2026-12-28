import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Home,
  Info,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { pathBookingService } from '../../services/pathBookingService';
import { listCloudPrograms } from '../../services/cloudProgramService';
import type { Program } from '../../types/Transaction';
import {
  MANDIR_FIXED_ADDRESS,
  PATH_BOOKING_STATUS_CLASSES,
  PATH_BOOKING_STATUS_LABELS,
  PATH_BOOKING_TYPE_LABELS,
  PATH_VENUE_TYPE_LABELS,
  buildBookingReceiptMessage,
  buildWhatsAppBookingReceiptUrl,
  findClientSideSlotConflicts,
  getBookedPathDateParts,
  getLocalTodayDateKey,
  isSaturdayDateKey,
  selectBookedPaths,
  validatePathBookingForType,
  type BookingAvailabilitySlot,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingType,
  type PathVenueType,
} from '../../utils/pathBooking';
import { formatMarathiDisplayDate, toDevanagariDigits } from '../../utils/marathiCalendar';
import {
  MANDAL_EVENTS_CHANGED_EVENT,
  buildEventShareText,
  formatEventDateRangeMarathi,
  selectUpcomingActiveEvents,
} from '../../utils/eventCalendarSync';
import { PROGRAM_STATUS_META } from '../../utils/programs';
import { DevotionalBookingCalendar } from './DevotionalBookingCalendar';

interface PathBookingPanelProps {
  canManage: boolean;
}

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

const parseCalendarMode = (val: string | null): PathBookingType | null => {
  if (val === 'SATURDAY_MANDIR' || val === 'OTHER_DAY') return val;
  return null;
};

export const PathBookingPanel: React.FC<PathBookingPanelProps> = ({ canManage }) => {
  const todayKey = useMemo(() => getLocalTodayDateKey(), []);
  const [searchParams, setSearchParams] = useSearchParams();

  // Separate calendar page synced to URL (?tab=booking&calendar=SATURDAY_MANDIR|OTHER_DAY)
  const calendarMode = parseCalendarMode(searchParams.get('calendar'));

  // Form states (opened only when user picks an available date from the calendar popup)
  const [activeFormMode, setActiveFormMode] = useState<PathBookingType | null>(null);
  const [satForm, setSatForm] = useState<PathBookingInput>(createEmptySaturdayForm);
  const [satError, setSatError] = useState('');
  const [satSubmitting, setSatSubmitting] = useState(false);

  const [otherForm, setOtherForm] = useState<PathBookingInput>(createEmptyOtherDayForm);
  const [otherError, setOtherError] = useState('');
  const [otherSubmitting, setOtherSubmitting] = useState(false);

  // Shared booking & synchronized public.programs data (single source of truth)
  const [bookings, setBookings] = useState<PathBookingRequest[]>([]);
  const [availability, setAvailability] = useState<BookingAvailabilitySlot[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [backendConnected, setBackendConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [latestReceiptBooking, setLatestReceiptBooking] = useState<PathBookingRequest | null>(null);

  // Collapsible existing booking lists inside their respective main sections
  const [showSatList, setShowSatList] = useState(canManage);
  const [showOtherList, setShowOtherList] = useState(canManage);
  const [satSearch, setSatSearch] = useState('');
  const [otherSearch, setOtherSearch] = useState('');
  const [selectedBookedPath, setSelectedBookedPath] = useState<PathBookingRequest | null>(null);

  // Admin/Co-Admin reschedule state
  const [reschedulingId, setReschedulingId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleStart, setRescheduleStart] = useState('');
  const [rescheduleEnd, setRescheduleEnd] = useState('');
  const [adminNote, setAdminNote] = useState('');

  useEffect(() => {
    if (canManage) {
      setShowSatList(true);
      setShowOtherList(true);
    }
  }, [canManage]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [bookingRes, programList] = await Promise.all([
        pathBookingService.listBookings(),
        listCloudPrograms().catch(() => [] as Program[]),
      ]);
      setBookings(bookingRes.items);
      setAvailability(bookingRes.availability);
      setBackendConnected(bookingRes.backendConnected);
      setPrograms(programList);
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

  // Automatically re-sync whenever an Upcoming Event is created/edited/deleted
  useEffect(() => {
    const handler = () => void loadAll();
    window.addEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
    return () => window.removeEventListener(MANDAL_EVENTS_CHANGED_EVENT, handler);
  }, [loadAll]);

  const saturdayBookings = useMemo(
    () => bookings.filter((b) => b.bookingType === 'SATURDAY_MANDIR'),
    [bookings]
  );

  const otherDayBookings = useMemo(
    () => bookings.filter((b) => b.bookingType === 'OTHER_DAY'),
    [bookings]
  );

  const bookedSaturdayPaths = useMemo(
    () => selectBookedPaths(bookings, { bookingType: 'SATURDAY_MANDIR', todayKey }),
    [bookings, todayKey]
  );

  const bookedOtherDayPaths = useMemo(
    () => selectBookedPaths(bookings, { bookingType: 'OTHER_DAY', todayKey }),
    [bookings, todayKey]
  );

  const filterList = (list: PathBookingRequest[], query: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (b) =>
        b.familyName.toLowerCase().includes(q) ||
        b.mobile.includes(q) ||
        b.preferredDate.includes(q) ||
        b.address.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q)
    );
  };

  const filteredSatBookings = useMemo(
    () => filterList(saturdayBookings, satSearch),
    [saturdayBookings, satSearch]
  );
  const filteredOtherBookings = useMemo(
    () => filterList(otherDayBookings, otherSearch),
    [otherDayBookings, otherSearch]
  );

  const upcomingPrograms = useMemo(
    () => selectUpcomingActiveEvents(programs, todayKey),
    [programs, todayKey]
  );

  const openCalendarPage = (mode: PathBookingType) => {
    setActiveFormMode(null);
    setSatError('');
    setOtherError('');
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'booking');
      next.set('calendar', mode);
      next.delete('section');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const closeCalendarPage = () => {
    setActiveFormMode(null);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', 'booking');
      next.delete('calendar');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Strict booking flow: Saturday -> शनिवार मंदिर सुंदरकांड बुकिंग; Other days -> इतर दिवशी पाठ बुकिंग
  const handleSelectCalendarDate = (dateKey: string) => {
    const isSat = isSaturdayDateKey(dateKey);
    if (isSat) {
      setSatForm((prev) => ({
        ...prev,
        bookingType: 'SATURDAY_MANDIR',
        venueType: 'MANDIR',
        preferredDate: dateKey,
        address: MANDIR_FIXED_ADDRESS,
      }));
      setSatError('');
      setActiveFormMode('SATURDAY_MANDIR');
    } else {
      setOtherForm((prev) => ({
        ...prev,
        bookingType: 'OTHER_DAY',
        preferredDate: dateKey,
      }));
      setOtherError('');
      setActiveFormMode('OTHER_DAY');
    }
    setNotice(null);
  };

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

  const handleShareProgram = async (program: Program) => {
    const text = buildEventShareText(program);
    try {
      if (navigator.share) {
        await navigator.share({ title: program.name, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setNotice({ type: 'ok', text: `"${program.name}" कार्यक्रमाचा तपशील कॉपी झाला!` });
      }
    } catch {
      // User cancelled share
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
      setActiveFormMode(null);
      setLatestReceiptBooking(created);
      setNotice({
        type: 'ok',
        text: `${created.familyName} यांची "शनिवार मंदिर सुंदरकांड बुकिंग" विनंती नोंदवली गेली (स्थिती: प्रलंबित). मंजुरी मिळाल्यानंतरच स्लॉट राखीव होईल.`,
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
      setActiveFormMode(null);
      setLatestReceiptBooking(created);
      setNotice({
        type: 'ok',
        text: `${created.familyName} यांची "इतर दिवशी पाठ बुकिंग – ${PATH_VENUE_TYPE_LABELS[venue]}" विनंती नोंदवली गेली (स्थिती: प्रलंबित).`,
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

  const handleDeleteBooking = async (booking: PathBookingRequest) => {
    if (!canManage) return;
    const confirmed = window.confirm(
      `"${booking.familyName}" यांची ${formatMarathiDisplayDate(booking.preferredDate)} ची पाठ बुकिंग कायमची हटवायची आहे का? हा बदल पूर्ववत करता येणार नाही.`
    );
    if (!confirmed) return;
    setNotice(null);
    try {
      await pathBookingService.deleteBooking(booking.id);
      if (selectedBookedPath?.id === booking.id) setSelectedBookedPath(null);
      setNotice({ type: 'ok', text: 'पाठ बुकिंग कायमची हटवली.' });
      await loadAll();
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'पाठ बुकिंग हटवता आली नाही.',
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

  const renderBookingRequestCard = (b: PathBookingRequest) => (
    <div
      key={b.id}
      className="flex flex-col justify-between gap-2 rounded-xl border border-[#E5D3A8] bg-[#FFFDF8] p-3.5 text-xs shadow-sm"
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
          <button
            type="button"
            onClick={() => void handleDeleteBooking(b)}
            className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 font-semibold text-red-800 hover:bg-red-50"
            aria-label={`${b.familyName} यांची बुकिंग हटवा`}
          >
            <Trash2 className="h-3.5 w-3.5" /> हटवा
          </button>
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
  );

  // Shared Booking Form Modal (Saturday -> शनिवार मंदिर सुंदरकांड बुकिंग; Other days -> इतर दिवशी पाठ बुकिंग)
  const bookingFormModal = (
    <>
      <Modal
        isOpen={activeFormMode === 'SATURDAY_MANDIR' && Boolean(satForm.preferredDate)}
        onClose={() => setActiveFormMode(null)}
        title="शनिवार मंदिर सुंदरकांड बुकिंग"
        maxWidthClass="max-w-2xl"
      >
        <form
          id="path-booking-form"
          noValidate
          onSubmit={(e) => void handleSubmitSaturday(e)}
          className="space-y-3.5"
        >
          <div className="flex items-center gap-2 rounded-lg border border-[#DFD0B2] bg-[#FBF8F1] px-3 py-2 text-xs font-medium text-[#5E4431]">
            <MapPin className="h-4 w-4 shrink-0 text-[#B85014]" aria-hidden="true" />
            <span>ठिकाण (निश्चित / बदलता येत नाही): {MANDIR_FIXED_ADDRESS}</span>
          </div>

          {satError && (
            <p role="alert" className="rounded-lg border border-[#CE7F78] bg-[#FBF0EE] px-3 py-2 text-xs text-[#7D2620]">
              {satError}
            </p>
          )}

          {satConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-[#D8C39A] bg-[#F6EFE2] px-3 py-2 text-xs text-[#5E4431]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85014]" />
              <span>या वेळेत आधीच मंजूर बुकिंग आहे. कृपया वेगळी वेळ निवडा.</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sat-applicant" className="mb-1 block text-xs font-medium text-[#5E4431]">
                अर्जदार / कुटुंबाचे नाव *
              </label>
              <input
                id="sat-applicant"
                type="text"
                required
                value={satForm.familyName}
                onChange={(e) => setSatForm({ ...satForm, familyName: e.target.value })}
                placeholder="उदा. श्री. पाटील कुटुंब"
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sat-mobile" className="mb-1 block text-xs font-medium text-[#5E4431]">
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
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sat-selected-date" className="mb-1 block text-xs font-medium text-[#5E4431]">
                निवडलेली शनिवारची तारीख
              </label>
              <input
                id="sat-selected-date"
                type="text"
                readOnly
                value={`${formatMarathiDisplayDate(satForm.preferredDate)} (${satForm.preferredDate})`}
                className="w-full cursor-not-allowed rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-2 text-xs font-semibold text-[#6D1F1B]"
              />
            </div>

            <div>
              <label htmlFor="sat-start-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                सुरुवात वेळ *
              </label>
              <input
                id="sat-start-time"
                type="time"
                required
                value={satForm.startTime}
                onChange={(e) => setSatForm({ ...satForm, startTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sat-end-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                समाप्ती वेळ *
              </label>
              <input
                id="sat-end-time"
                type="time"
                required
                value={satForm.endTime}
                onChange={(e) => setSatForm({ ...satForm, endTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sat-participants" className="mb-1 block text-xs font-medium text-[#5E4431]">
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
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sat-notes" className="mb-1 block text-xs font-medium text-[#5E4431]">
                अतिरिक्त माहिती (ऐच्छिक)
              </label>
              <textarea
                id="sat-notes"
                rows={2}
                value={satForm.notes ?? ''}
                onChange={(e) => setSatForm({ ...satForm, notes: e.target.value })}
                placeholder="महाप्रसाद, पूजा साहित्य किंवा इतर सूचना"
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveFormMode(null)}
              className="rounded-lg border border-[#D8C39A] bg-[#FBF8F1] px-3.5 py-2 text-xs font-medium text-[#5E4431] hover:bg-[#F3EBDC]"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={satSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D1F1B] px-4 py-2 text-xs font-semibold text-[#FFF9EE] hover:bg-[#561714] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{satSubmitting ? 'पाठवत आहे…' : 'शनिवार मंदिर बुकिंग विनंती पाठवा'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={activeFormMode === 'OTHER_DAY' && Boolean(otherForm.preferredDate)}
        onClose={() => setActiveFormMode(null)}
        title="इतर दिवशी पाठ बुकिंग"
        maxWidthClass="max-w-2xl"
      >
        <form
          id="path-booking-form"
          noValidate
          onSubmit={(e) => void handleSubmitOtherDay(e)}
          className="space-y-3.5"
        >
          {otherError && (
            <p role="alert" className="rounded-lg border border-[#CE7F78] bg-[#FBF0EE] px-3 py-2 text-xs text-[#7D2620]">
              {otherError}
            </p>
          )}

          {otherConflicts.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-[#D8C39A] bg-[#F6EFE2] px-3 py-2 text-xs text-[#5E4431]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B85014]" />
              <span>या वेळेत आधीच मंजूर बुकिंग आहे. कृपया वेगळी वेळ निवडा.</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="other-applicant" className="mb-1 block text-xs font-medium text-[#5E4431]">
                अर्जदार / कुटुंबाचे नाव *
              </label>
              <input
                id="other-applicant"
                type="text"
                required
                value={otherForm.familyName}
                onChange={(e) => setOtherForm({ ...otherForm, familyName: e.target.value })}
                placeholder="उदा. श्री. देशमुख कुटुंब"
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="other-mobile" className="mb-1 block text-xs font-medium text-[#5E4431]">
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
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="other-selected-date" className="mb-1 block text-xs font-medium text-[#5E4431]">
                निवडलेली तारीख
              </label>
              <input
                id="other-selected-date"
                type="text"
                readOnly
                value={`${formatMarathiDisplayDate(otherForm.preferredDate)} (${otherForm.preferredDate})`}
                className="w-full cursor-not-allowed rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-2 text-xs font-semibold text-[#6D1F1B]"
              />
            </div>

            <div>
              <label htmlFor="other-venue-type" className="mb-1 block text-xs font-medium text-[#5E4431]">
                ठिकाण प्रकार *
              </label>
              <select
                id="other-venue-type"
                value={otherForm.venueType ?? 'HOME'}
                onChange={(e) =>
                  setOtherForm({ ...otherForm, venueType: e.target.value as PathVenueType })
                }
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              >
                <option value="HOME">घरी (Home)</option>
                <option value="OTHER_LOCATION">इतर ठिकाण (Other Location)</option>
              </select>
            </div>

            <div>
              <label htmlFor="other-start-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                सुरुवात वेळ *
              </label>
              <input
                id="other-start-time"
                type="time"
                required
                value={otherForm.startTime}
                onChange={(e) => setOtherForm({ ...otherForm, startTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="other-end-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                समाप्ती वेळ *
              </label>
              <input
                id="other-end-time"
                type="time"
                required
                value={otherForm.endTime}
                onChange={(e) => setOtherForm({ ...otherForm, endTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="other-address" className="mb-1 block text-xs font-medium text-[#5E4431]">
                संपूर्ण पत्ता *
              </label>
              <input
                id="other-address"
                type="text"
                required
                value={otherForm.address}
                onChange={(e) => setOtherForm({ ...otherForm, address: e.target.value })}
                placeholder="घर क्रमांक, कॉलनी, ऊर्जानगर, चंद्रपूर"
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="other-participants" className="mb-1 block text-xs font-medium text-[#5E4431]">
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
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="other-notes" className="mb-1 block text-xs font-medium text-[#5E4431]">
                अतिरिक्त माहिती (ऐच्छिक)
              </label>
              <input
                id="other-notes"
                type="text"
                value={otherForm.notes ?? ''}
                onChange={(e) => setOtherForm({ ...otherForm, notes: e.target.value })}
                placeholder="विशेष सूचना किंवा व्यवस्था"
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setActiveFormMode(null)}
              className="rounded-lg border border-[#D8C39A] bg-[#FBF8F1] px-3.5 py-2 text-xs font-medium text-[#5E4431] hover:bg-[#F3EBDC]"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={otherSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B85014] px-4 py-2 text-xs font-semibold text-[#FFFDF9] hover:bg-[#97400D] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{otherSubmitting ? 'पाठवत आहे…' : 'इतर दिवशी पाठ विनंती पाठवा'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </>
  );

  // Shared Notice + Receipt Banner
  const noticesBlock = (
    <>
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
    </>
  );

  // ── SEPARATE DEDICATED CALENDAR PAGE VIEW (shown ONLY after clicking an option) ──
  if (calendarMode) {
    return (
      <section
        id="path-booking-calendar-page"
        aria-labelledby="path-booking-calendar-heading"
        className="space-y-4"
      >
        <div className="flex flex-col gap-3 rounded-xl border border-[#D8C39A] bg-[#FBF8F1] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={closeCalendarPage}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-[#FFFDF9] px-3 py-1.5 text-xs font-semibold text-[#6D1F1B] transition hover:bg-[#F3EBDC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>पाठ बुकिंगवर परत जा</span>
            </button>
            <span className="text-xs font-medium text-[#6B4F39]">
              कार्यक्रम व्यवस्थापन / पाठ बुकिंग / पंचांग दिनदर्शिका
            </span>
          </div>

          <div
            className="inline-flex shrink-0 rounded-lg border border-[#D8C39A] bg-white p-0.5"
            role="group"
            aria-label="बुकिंग प्रकार बदला"
          >
            <button
              type="button"
              onClick={() => openCalendarPage('SATURDAY_MANDIR')}
              aria-pressed={calendarMode === 'SATURDAY_MANDIR'}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:text-xs ${
                calendarMode === 'SATURDAY_MANDIR'
                  ? 'bg-[#6D1F1B] text-[#FFF9EE]'
                  : 'text-[#6D1F1B] hover:bg-[#F3EBDC]'
              }`}
            >
              शनिवार मंदिर बुकिंग
            </button>
            <button
              type="button"
              onClick={() => openCalendarPage('OTHER_DAY')}
              aria-pressed={calendarMode === 'OTHER_DAY'}
              className={`rounded-md px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition sm:text-xs ${
                calendarMode === 'OTHER_DAY'
                  ? 'bg-[#B85014] text-white'
                  : 'text-[#6D1F1B] hover:bg-[#F3EBDC]'
              }`}
            >
              इतर दिवशी पाठ बुकिंग
            </button>
          </div>
        </div>

        <h3 id="path-booking-calendar-heading" className="sr-only">
          {calendarMode === 'SATURDAY_MANDIR'
            ? 'शनिवार मंदिर सुंदरकांड बुकिंग — पंचांग दिनदर्शिका'
            : 'इतर दिवशी पाठ बुकिंग — पंचांग दिनदर्शिका'}
        </h3>

        {noticesBlock}

        <DevotionalBookingCalendar
          mode={calendarMode}
          todayKey={todayKey}
          selectedDate={
            calendarMode === 'SATURDAY_MANDIR' ? satForm.preferredDate : otherForm.preferredDate
          }
          bookings={bookings}
          availability={availability}
          programs={programs}
          onSelectAvailableDate={handleSelectCalendarDate}
        />

        {bookingFormModal}
      </section>
    );
  }

  // ── DEFAULT PATH BOOKING VIEW: NO CALENDAR — ONLY THE THREE MAIN SECTIONS ──
  return (
    <section
      id="path-booking"
      aria-labelledby="path-booking-heading"
      className="space-y-5 rounded-xl border border-[#D8C39A] bg-[#FBF8F1] p-4 sm:p-6"
    >
      <div className="border-b border-[#E5D6BA] pb-3.5">
        <h3
          id="path-booking-heading"
          className="font-serif flex items-center gap-2 text-lg font-semibold text-[#2E1D12] sm:text-xl"
        >
          <CalendarClock className="h-5 w-5 shrink-0 text-[#B85014]" aria-hidden="true" />
          <span>पाठ बुकिंग</span>
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-[#5E4431] sm:text-[13px]">
          खालीलपैकी योग्य बुकिंग पर्याय निवडा. उपलब्ध तारीख निवडण्यासाठी स्वतंत्र पंचांग दिनदर्शिका उघडेल.
        </p>
      </div>

      {noticesBlock}

      {(() => {
        const renderBookedDateTabs = (list: PathBookingRequest[], type: PathBookingType) => {
          const isSat = type === 'SATURDAY_MANDIR';
          const headingColor = isSat ? 'text-[#6D1F1B]' : 'text-[#97400D]';
          const headerBg = isSat ? 'bg-[#6D1F1B]' : 'bg-[#B85014]';
          const cardBorder = isSat ? 'border-[#D4A024]/80 hover:border-[#6D1F1B]' : 'border-[#D45E14]/55 hover:border-[#97400D]';
          const dayColor = isSat ? 'text-[#6D1F1B]' : 'text-[#B85014]';
          const stripBg = isSat ? 'bg-[#FFF8E6]/75 border-[#E8D5A8]' : 'bg-[#FFF5EC]/80 border-[#F0D3B8]';
          const countBg = isSat ? 'bg-[#6D1F1B] text-[#FFF9EE]' : 'bg-[#B85014] text-white';

          return (
            <div className={`rounded-xl border p-3 ${stripBg}`}>
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${headingColor}`}>
                  <CalendarCheck2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>बुक झालेले पाठ</span>
                </span>
                <span className={`rounded-md px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${countBg}`}>
                  {toDevanagariDigits(list.length)}
                </span>
              </div>

              {loading ? (
                <p className="py-2 text-xs text-stone-500">माहिती लोड होत आहे…</p>
              ) : list.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#D8C39A] bg-white/70 px-3 py-2.5 text-center text-xs text-[#6B4E3B]">
                  सध्या कोणतेही मंजूर बुक झालेले पाठ नाहीत.
                </p>
              ) : (
                <div
                  className="flex gap-2.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible"
                  role="list"
                  aria-label={isSat ? 'बुक झालेले शनिवार मंदिर पाठ' : 'बुक झालेले इतर दिवशीचे पाठ'}
                >
                  {list.map((b) => {
                    const parts = getBookedPathDateParts(b.preferredDate);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        role="listitem"
                        onClick={() => setSelectedBookedPath(b)}
                        title={`${b.familyName} · ${b.mobile} · ${b.preferredDate}`}
                        className={`flex aspect-square w-[124px] shrink-0 flex-col overflow-hidden rounded-xl border-2 bg-white text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:w-[136px] ${cardBorder}`}
                      >
                        <div className={`px-1.5 py-1 text-[10.5px] font-bold tracking-wide text-white ${headerBg}`}>
                          {parts.monthShort} · {parts.weekdayShort}
                        </div>
                        <div className="flex flex-1 flex-col items-center justify-center px-1.5 py-1">
                          <span className={`text-3xl font-extrabold leading-none tabular-nums ${dayColor}`}>
                            {toDevanagariDigits(parts.day)}
                          </span>
                          <span className="mt-0.5 text-[10px] font-medium text-stone-500 tabular-nums">
                            {toDevanagariDigits(parts.year)}
                          </span>
                        </div>
                        <div className="space-y-0.5 border-t border-stone-200/80 bg-[#FFFCF7] px-1.5 py-1.5">
                          <p className="truncate text-[11px] font-bold text-[#2E1D12]">
                            {b.familyName}
                          </p>
                          <p className="inline-flex max-w-full items-center justify-center gap-0.5 text-[10.5px] font-semibold text-[#6B4F39] tabular-nums">
                            <Phone className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{b.mobile}</span>
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        };

        return (
          <>
            {/* ── Section 1: शनिवार मंदिर बुकिंग ── */}
            <section
              id="booking-section-saturday"
              className="space-y-3.5 rounded-2xl border-2 border-[#D4A024]/70 bg-[#FFFDF9] p-4 shadow-sm sm:p-5"
            >
              {renderBookedDateTabs(bookedSaturdayPaths, 'SATURDAY_MANDIR')}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#6D1F1B] text-[#FFE59A] shadow-sm">
              <Building2 className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h4 className="font-serif text-base font-bold text-[#2E1D12] sm:text-lg">
                शनिवार मंदिर बुकिंग
              </h4>
              <p className="text-xs text-[#6B4F39]">
                फक्त शनिवारसाठी · ठिकाण निश्चित: {MANDIR_FIXED_ADDRESS}
              </p>
              <p className="text-xs leading-relaxed text-[#5E4431]">
                श्री सुंदरकांड मंडळ मंदिरात दर शनिवारी होणाऱ्या साप्ताहिक पाठासाठी उपलब्ध शनिवार निवडा.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openCalendarPage('SATURDAY_MANDIR')}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#6D1F1B] px-4 py-2.5 text-xs font-bold text-[#FFF9EE] shadow-sm transition hover:bg-[#561714] sm:text-sm"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>सक्रिय शनिवारचा पाठ निवडा</span>
          </button>
        </div>

        {/* Preserved Saturday Booking Requests (same shared DB) */}
        <div className="border-t border-[#EAE0CC] pt-3">
          <button
            type="button"
            onClick={() => setShowSatList((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold text-[#6D1F1B]"
          >
            <span>
              {canManage ? 'शनिवार मंदिर बुकिंग विनंत्या' : 'माझ्या शनिवार मंदिर विनंत्या'} (
              {toDevanagariDigits(saturdayBookings.length)})
            </span>
            {showSatList ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>

          {showSatList && (
            <div className="mt-2.5 space-y-2.5">
              {saturdayBookings.length > 0 && (
                <div className="relative max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B6239]" />
                  <input
                    type="search"
                    value={satSearch}
                    onChange={(e) => setSatSearch(e.target.value)}
                    placeholder="नाव, मोबाईल किंवा तारीख शोधा…"
                    className="w-full rounded-lg border border-amber-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-[#C85A17] focus:outline-none"
                  />
                </div>
              )}
              {loading ? (
                <p className="py-3 text-center text-xs text-stone-500">माहिती लोड होत आहे…</p>
              ) : filteredSatBookings.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#DFCCA0] bg-[#FFFBF2] px-4 py-4 text-center text-xs text-[#6B4E3B]">
                  अद्याप कोणत्याही शनिवार मंदिर बुकिंग विनंत्या नाहीत.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredSatBookings.map(renderBookingRequestCard)}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Section 2: इतर दिवशी पाठ बुकिंग ── */}
      <section
        id="booking-section-other"
        className="space-y-3.5 rounded-2xl border-2 border-[#D45E14]/50 bg-[#FFFDF9] p-4 shadow-sm sm:p-5"
      >
        {renderBookedDateTabs(bookedOtherDayPaths, 'OTHER_DAY')}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#B85014] text-white shadow-sm">
              <Home className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5">
              <h4 className="font-serif text-base font-bold text-[#2E1D12] sm:text-lg">
                इतर दिवशी पाठ बुकिंग
              </h4>
              <p className="text-xs text-[#6B4F39]">
                रविवार ते शुक्रवार · घरी किंवा इतर ठिकाणी · शनिवार बंद
              </p>
              <p className="text-xs leading-relaxed text-[#5E4431]">
                शनिवार सोडून इतर कोणत्याही उपलब्ध दिवशी आपल्या घरी किंवा इतर ठिकाणी सुंदरकांड पाठासाठी तारीख निवडा.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openCalendarPage('OTHER_DAY')}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-[#B85014] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#97400D] sm:text-sm"
          >
            <CalendarCheck2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>इतर दिवसाचा पाठ निवडा</span>
          </button>
        </div>

        {/* Preserved Other-Day Booking Requests (same shared DB) */}
        <div className="border-t border-[#EAE0CC] pt-3">
          <button
            type="button"
            onClick={() => setShowOtherList((v) => !v)}
            className="flex w-full items-center justify-between text-xs font-semibold text-[#B85014]"
          >
            <span>
              {canManage ? 'इतर दिवशी पाठ बुकिंग विनंत्या' : 'माझ्या इतर दिवशी पाठ विनंत्या'} (
              {toDevanagariDigits(otherDayBookings.length)})
            </span>
            {showOtherList ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>

          {showOtherList && (
            <div className="mt-2.5 space-y-2.5">
              {otherDayBookings.length > 0 && (
                <div className="relative max-w-xs">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8B6239]" />
                  <input
                    type="search"
                    value={otherSearch}
                    onChange={(e) => setOtherSearch(e.target.value)}
                    placeholder="नाव, मोबाईल किंवा तारीख शोधा…"
                    className="w-full rounded-lg border border-amber-300 bg-white py-1.5 pl-8 pr-2.5 text-xs focus:border-[#C85A17] focus:outline-none"
                  />
                </div>
              )}
              {loading ? (
                <p className="py-3 text-center text-xs text-stone-500">माहिती लोड होत आहे…</p>
              ) : filteredOtherBookings.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#DFCCA0] bg-[#FFFBF2] px-4 py-4 text-center text-xs text-[#6B4E3B]">
                  अद्याप कोणत्याही इतर दिवशी पाठ बुकिंग विनंत्या नाहीत.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {filteredOtherBookings.map(renderBookingRequestCard)}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ── Section 3: मंडळाचे आगामी कार्यक्रम ── */}
      <section
        id="booking-section-programs"
        className="space-y-3.5 rounded-2xl border-2 border-[#133C75]/60 bg-[#FFFDF9] p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAE0CC] pb-2.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#133C75] text-[#FFE59A] shadow-sm">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h4 className="font-serif text-base font-bold text-[#133C75] sm:text-lg">
                मंडळाचे आगामी कार्यक्रम
              </h4>
              <p className="text-xs text-[#5E4431]">
                पंचांग दिनदर्शिकेत व कार्यक्रम यादीत आपोआप समक्रमित ({toDevanagariDigits(upcomingPrograms.length)})
              </p>
            </div>
          </div>
        </div>

        {loading ? (
          <p className="py-4 text-center text-xs text-stone-500">कार्यक्रम लोड होत आहेत…</p>
        ) : upcomingPrograms.length === 0 ? (
          <p className="rounded-lg border border-dashed border-[#D8C39A] bg-[#FFFBF2] px-4 py-6 text-center text-xs text-[#6B4E3B]">
            सध्या कोणतेही आगामी कार्यक्रम नोंदलेले नाहीत.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {upcomingPrograms.map((p) => {
              const statusMeta = PROGRAM_STATUS_META[p.status];
              return (
                <article
                  key={p.id}
                  className="flex flex-col justify-between gap-2.5 rounded-xl border border-[#D4A024]/70 bg-[#FFF8E6] p-3.5 text-xs text-[#2B1F12]"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-[#7A231D]">{p.name}</p>
                        {p.titleEn && (
                          <p className="text-[11px] font-medium text-[#8B6239]">{p.titleEn}</p>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.shortLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5C442C]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#133C75]">
                        <Calendar className="h-3.5 w-3.5 text-[#D45E14]" aria-hidden="true" />
                        {formatEventDateRangeMarathi(p.date, p.endDate)}
                      </span>
                      {p.eventTime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-[#D45E14]" aria-hidden="true" />
                          {p.eventTime}
                        </span>
                      )}
                      {p.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-[#D45E14]" aria-hidden="true" />
                          {p.location}
                        </span>
                      )}
                    </div>

                    {(p.abstract || p.description) && (
                      <p className="line-clamp-2 leading-relaxed text-[#4F3B27]">
                        {p.abstract || p.description}
                      </p>
                    )}
                  </div>

                  <div className="flex justify-end border-t border-[#E5D3A8] pt-2">
                    <button
                      type="button"
                      onClick={() => void handleShareProgram(p)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#D4A024] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#7A231D] hover:bg-amber-50"
                    >
                      <Share2 className="h-3 w-3" aria-hidden="true" /> शेअर करा
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
          </>
        );
      })()}

      {selectedBookedPath && (
        <Modal
          isOpen={Boolean(selectedBookedPath)}
          onClose={() => setSelectedBookedPath(null)}
          title="बुक झालेल्या पाठाचा तपशील"
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-3 text-xs text-stone-700">
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-amber-200/70 pb-2.5">
              <div>
                <p className="text-sm font-bold text-[#7A231D]">{selectedBookedPath.familyName}</p>
                <p className="text-[11px] font-semibold text-[#8B6239]">
                  {PATH_BOOKING_TYPE_LABELS[selectedBookedPath.bookingType]} ·{' '}
                  {PATH_VENUE_TYPE_LABELS[selectedBookedPath.venueType]}
                </p>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${PATH_BOOKING_STATUS_CLASSES[selectedBookedPath.status]}`}
              >
                {PATH_BOOKING_STATUS_LABELS[selectedBookedPath.status]}
              </span>
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[#2E1D12]">
                {formatMarathiDisplayDate(selectedBookedPath.preferredDate)} ·{' '}
                {selectedBookedPath.startTime} – {selectedBookedPath.endTime}
              </p>
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 shrink-0 text-[#B85014]" aria-hidden="true" />
                <a
                  href={`tel:${selectedBookedPath.mobile}`}
                  className="font-semibold text-[#133C75] underline hover:text-[#B85014] tabular-nums"
                >
                  {selectedBookedPath.mobile}
                </a>
                <span className="text-stone-500">· कॉल करा</span>
              </p>
              <p className="flex items-start gap-2">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B85014]" aria-hidden="true" />
                <span>{selectedBookedPath.address}</span>
              </p>
              <p className="flex items-center gap-2">
                <Users className="h-3.5 w-3.5 shrink-0 text-[#B85014]" aria-hidden="true" />
                <span>{selectedBookedPath.participantsCount} सहभागी</span>
              </p>
              {selectedBookedPath.notes && (
                <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 italic text-stone-700">
                  टीप: {selectedBookedPath.notes}
                </p>
              )}
              {selectedBookedPath.adminNote && (
                <p className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-blue-900">
                  प्रशासक टीप: {selectedBookedPath.adminNote}
                </p>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-amber-200/70 pt-3">
              <a
                href={buildWhatsAppBookingReceiptUrl(selectedBookedPath)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-3 py-1.5 font-semibold text-white hover:bg-[#15803D]"
              >
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp पावती
              </a>
              <button
                type="button"
                onClick={() => void handleCopyReceipt(selectedBookedPath)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-[#7A231D] hover:bg-amber-50"
              >
                <Share2 className="h-3 w-3" /> शेअर / कॉपी
              </button>
            </div>
          </div>
        </Modal>
      )}

      {bookingFormModal}
    </section>
  );
};
