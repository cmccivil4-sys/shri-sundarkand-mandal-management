import React, { useEffect, useState } from 'react';
import {
  MapPin,
  MessageCircle,
  Send,
  Share2,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { pathBookingService } from '../../services/pathBookingService';
import {
  MANDIR_FIXED_ADDRESS,
  PATH_VENUE_TYPE_LABELS,
  buildBookingReceiptMessage,
  buildWhatsAppBookingReceiptUrl,
  canAutoApprovePathBooking,
  canGenerateBookingReceipt,
  validatePathBookingForType,
  type PathBookingInput,
  type PathBookingRequest,
  type PathBookingType,
  type PathVenueType,
} from '../../utils/pathBooking';
import { formatMarathiDisplayDate } from '../../utils/marathiCalendar';
import { keepFlexibleDigits, parseFlexibleInteger } from '../../utils/numerals';
import { useMandalRole } from '../../hooks/useMandalRole';

const createEmptySaturdayForm = (preferredDate = ''): PathBookingInput => ({
  bookingType: 'SATURDAY_MANDIR',
  venueType: 'MANDIR',
  familyName: '',
  mobile: '',
  preferredDate,
  startTime: '18:00',
  endTime: '21:30',
  address: MANDIR_FIXED_ADDRESS,
  participantsCount: undefined,
  notes: '',
});

const createEmptyOtherDayForm = (preferredDate = ''): PathBookingInput => ({
  bookingType: 'OTHER_DAY',
  venueType: undefined,
  familyName: '',
  mobile: '',
  preferredDate,
  startTime: '18:00',
  endTime: '20:30',
  address: '',
  participantsCount: undefined,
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
  const { role } = useMandalRole();
  const canDirectConfirm = canAutoApprovePathBooking(role);

  const [satForm, setSatForm] = useState<PathBookingInput>(() => createEmptySaturdayForm(selectedDate));
  const [satParticipantsText, setSatParticipantsText] = useState('');
  const [satError, setSatError] = useState('');
  const [satSubmitting, setSatSubmitting] = useState(false);

  const [otherForm, setOtherForm] = useState<PathBookingInput>(() => createEmptyOtherDayForm(selectedDate));
  const [otherVenueChoice, setOtherVenueChoice] = useState<'' | 'HOME' | 'OTHER_LOCATION'>('');
  const [otherParticipantsText, setOtherParticipantsText] = useState('');
  const [otherError, setOtherError] = useState('');
  const [otherSubmitting, setOtherSubmitting] = useState(false);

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
    if (activeMode === 'SATURDAY_MANDIR') {
      setSatForm((prev) => ({ ...prev, startTime: '18:00', endTime: '21:30' }));
    }
  }, [activeMode, selectedDate]);

  const handleSubmitSaturday = async (e: React.FormEvent) => {
    e.preventDefault();
    setSatError('');
    const parsedCount = satParticipantsText.trim()
      ? parseFlexibleInteger(satParticipantsText.trim())
      : NaN;
    const payload: PathBookingInput = {
      ...satForm,
      bookingType: 'SATURDAY_MANDIR',
      venueType: 'MANDIR',
      address: MANDIR_FIXED_ADDRESS,
      participantsCount: parsedCount,
    };
    const check = validatePathBookingForType(payload, 'SATURDAY_MANDIR', { todayKey });
    if (!check.valid) {
      setSatError(check.errors.join(' '));
      return;
    }

    setSatSubmitting(true);
    try {
      const created = await pathBookingService.createBooking({ ...payload, startTime: '18:00', endTime: '21:30' });
      setSatForm(createEmptySaturdayForm());
      setSatParticipantsText('');
      onClose();
      const msg =
        created.status === 'APPROVED'
          ? `${created.familyName} यांची "शनिवार मंदिर सुंदरकांड बुकिंग" थेट मंजूर व निश्चित झाली आहे. WhatsApp पावती तयार आहे.`
          : created.conflictWarning
            ? `${created.familyName} यांची बुकिंग विनंती नोंदवली गेली, पण थेट मंजुरी देता आली नाही: ${created.conflictWarning} मंजुरीनंतरच WhatsApp पावती तयार होईल.`
            : `${created.familyName} यांची "शनिवार मंदिर सुंदरकांड बुकिंग" विनंती नोंदवली गेली (स्थिती: प्रलंबित). Admin / Co-Admin यांच्या मंजुरीनंतरच WhatsApp पावती तयार होईल.`;
      onSuccess(created, msg);
    } catch (err) {
      setSatError(err instanceof Error ? err.message : 'शनिवार मंदिर पाठ विनंती पाठवता आली नाही.');
    } finally {
      setSatSubmitting(false);
    }
  };

  const handleSubmitOtherDay = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtherError('');
    if (!otherVenueChoice) {
      setOtherError('कृपया ठिकाण प्रकार निवडा (घरी किंवा इतर ठिकाण).');
      return;
    }
    const venue: PathVenueType = otherVenueChoice;
    const parsedCount = otherParticipantsText.trim()
      ? parseFlexibleInteger(otherParticipantsText.trim())
      : NaN;
    const payload: PathBookingInput = {
      ...otherForm,
      bookingType: 'OTHER_DAY',
      venueType: venue,
      participantsCount: parsedCount,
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
      setOtherVenueChoice('');
      setOtherParticipantsText('');
      onClose();
      const msg =
        created.status === 'APPROVED'
          ? `${created.familyName} यांची "इतर दिवशी पाठ बुकिंग – ${PATH_VENUE_TYPE_LABELS[venue]}" थेट मंजूर व निश्चित झाली आहे. WhatsApp पावती तयार आहे.`
          : created.conflictWarning
            ? `${created.familyName} यांची बुकिंग विनंती नोंदवली गेली, पण थेट मंजुरी देता आली नाही: ${created.conflictWarning} मंजुरीनंतरच WhatsApp पावती तयार होईल.`
            : `${created.familyName} यांची "इतर दिवशी पाठ बुकिंग – ${PATH_VENUE_TYPE_LABELS[venue]}" विनंती नोंदवली गेली (स्थिती: प्रलंबित). Admin / Co-Admin यांच्या मंजुरीनंतरच WhatsApp पावती तयार होईल.`;
      onSuccess(created, msg);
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
                placeholder="9876543210 / ९८७६५४३२१०"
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

            <div className="sm:col-span-2 rounded-lg border border-[#D8C39A] bg-[#F5EBD6] px-3 py-3">
              <p className="text-xs font-semibold text-[#5E4431]">शनिवार मंदिर पाठाची निश्चित वेळ</p>
              <p className="mt-1 text-base font-bold text-[#6D1F1B]">सायंकाळी ६:०० ते रात्री ९:३०</p>
              <p className="mt-1 text-[11px] text-[#6B4F39]">ही वेळ सर्व शनिवार बुकिंगसाठी निश्चित आहे.</p>
            </div>


            <div>
              <label htmlFor="sat-participants" className="mb-1 block text-xs font-medium text-[#5E4431]">
                एकूण सहभागी संख्या *
              </label>
              <input
                id="sat-participants"
                type="text"
                inputMode="numeric"
                required
                value={satParticipantsText}
                onChange={(e) => {
                  const flexibleDigits = keepFlexibleDigits(e.target.value);
                  const parsed = flexibleDigits ? parseFlexibleInteger(flexibleDigits) : NaN;
                  setSatParticipantsText(flexibleDigits);
                  setSatForm({
                    ...satForm,
                    participantsCount: Number.isInteger(parsed) ? parsed : undefined,
                  });
                }}
                placeholder="संख्या लिहा (उदा. 25 / २५)"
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
              disabled={satSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#6D1F1B] px-4 py-2 text-xs font-semibold text-[#FFF9EE] hover:bg-[#561714] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {satSubmitting
                  ? 'जतन होत आहे…'
                  : canDirectConfirm
                    ? 'शनिवार मंदिर बुकिंग निश्चित करा'
                    : 'शनिवार मंदिर बुकिंग विनंती पाठवा'}
              </span>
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
                placeholder="9876543210 / ९८७६५४३२१०"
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
                required
                value={otherVenueChoice}
                onChange={(e) => {
                  const nextVenue = e.target.value as '' | 'HOME' | 'OTHER_LOCATION';
                  setOtherVenueChoice(nextVenue);
                  setOtherForm({
                    ...otherForm,
                    venueType: nextVenue || undefined,
                  });
                }}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
              >
                <option value="">-- ठिकाण निवडा --</option>
                <option value="HOME">घरी (Home)</option>
                <option value="OTHER_LOCATION">इतर ठिकाण (Other Location)</option>
              </select>
            </div>

            {otherVenueChoice && (
              <div className="sm:col-span-2 rounded-lg border border-[#D4A024]/70 bg-[#FFFBF2] p-3">
                <label htmlFor="other-address" className="mb-1 block text-xs font-semibold text-[#6D1F1B]">
                  {otherVenueChoice === 'HOME'
                    ? 'घराचा संपूर्ण पत्ता *'
                    : 'इतर ठिकाणाचे नाव व संपूर्ण पत्ता *'}
                </label>
                <textarea
                  id="other-address"
                  rows={2}
                  required
                  value={otherForm.address}
                  onChange={(e) => setOtherForm({ ...otherForm, address: e.target.value })}
                  placeholder={
                    otherVenueChoice === 'HOME'
                      ? 'घर क्रमांक, गल्ली / कॉलनी, लँडमार्क, ऊर्जानगर, चंद्रपूर'
                      : 'सभागृह / सोसायटी / ठिकाणाचे नाव, रस्ता, ऊर्जानगर, चंद्रपूर'
                  }
                  className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="other-start-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                सुरुवात वेळ *
              </label>
              <input id="other-start-time" type="time" required value={otherForm.startTime}
                onChange={(e) => setOtherForm({ ...otherForm, startTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none" />
            </div>

            <div>
              <label htmlFor="other-end-time" className="mb-1 block text-xs font-medium text-[#5E4431]">
                समाप्ती वेळ *
              </label>
              <input id="other-end-time" type="time" required value={otherForm.endTime}
                onChange={(e) => setOtherForm({ ...otherForm, endTime: e.target.value })}
                className="w-full rounded-lg border border-[#D8C39A] bg-white px-3 py-2 text-sm text-[#2E1D12] focus:border-[#B85014] focus:outline-none" />
            </div>

            <div>
              <label htmlFor="other-participants" className="mb-1 block text-xs font-medium text-[#5E4431]">
                एकूण सहभागी संख्या *
              </label>
              <input
                id="other-participants"
                type="text"
                inputMode="numeric"
                required
                value={otherParticipantsText}
                onChange={(e) => {
                  const flexibleDigits = keepFlexibleDigits(e.target.value);
                  const parsed = flexibleDigits ? parseFlexibleInteger(flexibleDigits) : NaN;
                  setOtherParticipantsText(flexibleDigits);
                  setOtherForm({
                    ...otherForm,
                    participantsCount: Number.isInteger(parsed) ? parsed : undefined,
                  });
                }}
                placeholder="संख्या लिहा (उदा. 25 / २५)"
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
              disabled={otherSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#B85014] px-4 py-2 text-xs font-semibold text-[#FFFDF9] hover:bg-[#97400D] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {otherSubmitting
                  ? 'जतन होत आहे…'
                  : canDirectConfirm
                    ? 'इतर दिवशी पाठ निश्चित करा'
                    : 'इतर दिवशी पाठ विनंती पाठवा'}
              </span>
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
  if (!canGenerateBookingReceipt(booking)) {
    return null;
  }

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
