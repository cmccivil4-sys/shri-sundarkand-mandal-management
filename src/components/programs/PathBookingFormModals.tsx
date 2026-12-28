import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  MapPin,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { pathBookingService, type PathBookingSlotOption } from '../../services/pathBookingService';
import {
  MANDIR_FIXED_ADDRESS,
  PATH_VENUE_TYPE_LABELS,
  buildBookingReceiptMessage,
  buildWhatsAppBookingReceiptUrl,
  findClientSideSlotConflicts,
  validatePathBookingForType,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingType,
  type PathVenueType,
} from '../../utils/pathBooking';
import { formatMarathiDisplayDate } from '../../utils/marathiCalendar';

const createEmptySaturdayForm = (preferredDate = ''): PathBookingInput => ({
  bookingType: 'SATURDAY_MANDIR',
  venueType: 'MANDIR',
  familyName: '',
  mobile: '',
  preferredDate,
  startTime: '18:00',
  endTime: '20:30',
  address: MANDIR_FIXED_ADDRESS,
  participantsCount: 25,
  notes: '',
});

const createEmptyOtherDayForm = (preferredDate = ''): PathBookingInput => ({
  bookingType: 'OTHER_DAY',
  venueType: 'HOME',
  familyName: '',
  mobile: '',
  preferredDate,
  startTime: '18:00',
  endTime: '20:30',
  address: '',
  participantsCount: 25,
  notes: '',
});

interface PathBookingFormModalsProps {
  activeMode: PathBookingType | null;
  selectedDate: string;
  todayKey: string;
  bookings: PathBookingRequest[];
  onClose: () => void;
  onSuccess: (created: PathBookingRequest, message: string) => void;
}

export const PathBookingFormModals: React.FC<PathBookingFormModalsProps> = ({
  activeMode,
  selectedDate,
  todayKey,
  bookings,
  onClose,
  onSuccess,
}) => {
  const [satForm, setSatForm] = useState<PathBookingInput>(() => createEmptySaturdayForm(selectedDate));
  const [satError, setSatError] = useState('');
  const [satSubmitting, setSatSubmitting] = useState(false);
  const [satSlots, setSatSlots] = useState<PathBookingSlotOption[]>([]);
  const [satSlotId, setSatSlotId] = useState('');

  const [otherForm, setOtherForm] = useState<PathBookingInput>(() => createEmptyOtherDayForm(selectedDate));
  const [otherError, setOtherError] = useState('');
  const [otherSubmitting, setOtherSubmitting] = useState(false);
  const [otherSlots, setOtherSlots] = useState<PathBookingSlotOption[]>([]);
  const [otherSlotId, setOtherSlotId] = useState('');

  useEffect(() => {
    if (!activeMode || !selectedDate) return;
    if (activeMode === 'SATURDAY_MANDIR') {
      setSatForm((prev) => ({
        ...prev,
        bookingType: 'SATURDAY_MANDIR',
        venueType: 'MANDIR',
        preferredDate: selectedDate,
        address: MANDIR_FIXED_ADDRESS,
      }));
      setSatError('');
    } else {
      setOtherForm((prev) => ({
        ...prev,
        bookingType: 'OTHER_DAY',
        preferredDate: selectedDate,
      }));
      setOtherError('');
    }
  }, [activeMode, selectedDate]);

  useEffect(() => {
    if (!activeMode || !selectedDate) return;
    let cancelled = false;
    const loadSlots = async () => {
      try {
        const venueType = activeMode === 'SATURDAY_MANDIR' ? 'MANDIR' : (otherForm.venueType ?? 'HOME');
        const slots = await pathBookingService.listAvailableSlots(selectedDate, activeMode, venueType);
        if (cancelled) return;
        if (activeMode === 'SATURDAY_MANDIR') {
          setSatSlots(slots);
          setSatSlotId(slots[0]?.id ?? '');
          if (slots[0]) setSatForm((prev) => ({ ...prev, startTime: slots[0].startTime, endTime: slots[0].endTime }));
        } else {
          setOtherSlots(slots);
          setOtherSlotId(slots[0]?.id ?? '');
          if (slots[0]) setOtherForm((prev) => ({ ...prev, startTime: slots[0].startTime, endTime: slots[0].endTime }));
        }
      } catch (error) {
        if (cancelled) return;
        const message = error instanceof Error ? error.message : 'उपलब्ध वेळा लोड करता आल्या नाहीत.';
        if (activeMode === 'SATURDAY_MANDIR') setSatError(message);
        else setOtherError(message);
      }
    };
    void loadSlots();
    return () => { cancelled = true; };
  }, [activeMode, selectedDate, otherForm.venueType]);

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
      onClose();
      onSuccess(
        created,
        `${created.familyName} यांची "शनिवार मंदिर सुंदरकांड बुकिंग" विनंती नोंदवली गेली (स्थिती: प्रलंबित). मंजुरी मिळाल्यानंतरच स्लॉट राखीव होईल.`
      );
    } catch (err) {
      setSatError(err instanceof Error ? err.message : 'शनिवार मंदिर पाठ विनंती पाठवता आली नाही.');
    } finally {
      setSatSubmitting(false);
    }
  };

  const handleSubmitOtherDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtherError('');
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
      onClose();
      onSuccess(
        created,
        `${created.familyName} यांची "इतर दिवशी पाठ बुकिंग – ${PATH_VENUE_TYPE_LABELS[venue]}" विनंती नोंदवली गेली (स्थिती: प्रलंबित).`
      );
    } catch (err) {
      setOtherError(err instanceof Error ? err.message : 'इतर दिवशी पाठ विनंती पाठवता आली नाही.');
    } finally {
      setOtherSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={activeMode === 'SATURDAY_MANDIR' && Boolean(satForm.preferredDate)}
        onClose={onClose}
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
              <select
                id="sat-start-time"
                required
                value={satSlotId}
                disabled={satSlots.length === 0}
                onChange={(e) => {
                  const slot = satSlots.find((item) => item.id === e.target.value);
                  setSatSlotId(e.target.value);
                  if (slot) setSatForm({ ...satForm, startTime: slot.startTime, endTime: slot.endTime });
                }}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              >
                <option value="">उपलब्ध वेळ निवडा</option>
                {satSlots.map((slot) => <option key={slot.id} value={slot.id}>{slot.startTime} – {slot.endTime}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="sat-end-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                समाप्ती वेळ *
              </label>
              <input
                id="sat-end-time"
                type="text"
                readOnly
                value={satForm.endTime}
                className="w-full rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-2 text-sm text-[#2E1D12]"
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
              onClick={onClose}
              className="rounded-lg border border-[#D8C39A] bg-[#FBF8F1] px-3.5 py-2 text-xs font-medium text-[#5E4431] hover:bg-[#F3EBDC]"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={satSubmitting || !satSlotId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D1F1B] px-4 py-2 text-xs font-semibold text-[#FFF9EE] hover:bg-[#561714] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{satSubmitting ? 'पाठवत आहे…' : 'शनिवार मंदिर बुकिंग विनंती पाठवा'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={activeMode === 'OTHER_DAY' && Boolean(otherForm.preferredDate)}
        onClose={onClose}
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
              <select
                id="other-start-time"
                required
                value={otherSlotId}
                disabled={otherSlots.length === 0}
                onChange={(e) => {
                  const slot = otherSlots.find((item) => item.id === e.target.value);
                  setOtherSlotId(e.target.value);
                  if (slot) setOtherForm({ ...otherForm, startTime: slot.startTime, endTime: slot.endTime });
                }}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              >
                <option value="">उपलब्ध वेळ निवडा</option>
                {otherSlots.map((slot) => <option key={slot.id} value={slot.id}>{slot.startTime} – {slot.endTime}</option>)}
              </select>
            </div>

            <div>
              <label htmlFor="other-end-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                समाप्ती वेळ *
              </label>
              <input
                id="other-end-time"
                type="text"
                readOnly
                value={otherForm.endTime}
                className="w-full rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-2 text-sm text-[#2E1D12]"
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
              onClick={onClose}
              className="rounded-lg border border-[#D8C39A] bg-[#FBF8F1] px-3.5 py-2 text-xs font-medium text-[#5E4431] hover:bg-[#F3EBDC]"
            >
              रद्द करा
            </button>
            <button
              type="submit"
              disabled={otherSubmitting || !otherSlotId}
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
};

interface BookingReceiptBannerProps {
  booking: PathBookingRequest;
  onDismiss: () => void;
  onCopied: (text: string) => void;
}

export const BookingReceiptBanner: React.FC<BookingReceiptBannerProps> = ({
  booking,
  onDismiss,
  onCopied,
}) => {
  const handleCopy = async () => {
    const text = buildBookingReceiptMessage(booking);
    try {
      if (navigator.share) {
        await navigator.share({ title: `पाठ बुकिंग पावती - ${booking.familyName}`, text });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        onCopied('बुकिंग पावती क्लिपबोर्डवर कॉपी झाली!');
      }
    } catch {
      // cancelled
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-emerald-400 bg-emerald-50/90 px-4 py-3 text-xs text-emerald-950 shadow-sm">
      <div>
        <p className="font-bold">
          WhatsApp बुकिंग पावती तयार आहे — संदर्भ क्र. {booking.id.slice(0, 8).toUpperCase()}
        </p>
        <p className="opacity-90">
          {booking.familyName} · {formatMarathiDisplayDate(booking.preferredDate)} · {booking.startTime}–{booking.endTime}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={buildWhatsAppBookingReceiptUrl(booking)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#16A34A] px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#15803D]"
        >
          <MessageCircle className="h-4 w-4" /> WhatsApp पावती पाठवा
        </a>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
        >
          <Share2 className="h-3.5 w-3.5" /> शेअर / कॉपी
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="पावती पट्टी बंद करा"
          className="rounded p-1 opacity-70 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
