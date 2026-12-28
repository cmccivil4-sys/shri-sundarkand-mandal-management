import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getActiveMandalContext } from '../../services/supabaseLedgerService';
import {
  v2PathBookingService,
  type V2BookingCalendarSlot,
  type V2PathBookingRequest,
  type V2MandalCalendarEvent,
  type V2BookingType,
} from '../../services/v2PathBookingService';

type Role = 'admin' | 'sub_admin' | 'member' | 'user';

const isManager = (role: Role) => role === 'admin' || role === 'sub_admin';

function localDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateLabel(value: string): string {
  return new Date(`${value}T12:00:00`).toLocaleDateString('mr-IN', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}

function timeLabel(value: string): string {
  const [hour, minute] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date.toLocaleTimeString('mr-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function isValidBookingDate(value: string, type: V2BookingType): boolean {
  if (!value) return false;
  const weekday = new Date(`${value}T12:00:00`).getDay();
  return type === 'TEMPLE' ? weekday === 6 : weekday !== 6;
}

const statusLabel: Record<string, string> = {
  PENDING: 'मंजुरी प्रलंबित',
  APPROVED: 'मंजूर',
  REJECTED: 'नामंजूर',
  RESCHEDULED: 'वेळ बदलली',
  CANCELLED: 'रद्द',
};

const PathBookingPanel: React.FC<{ canManage?: boolean }> = ({ canManage = true }) => {
  const today = useMemo(() => localDate(new Date()), []);
  const endDate = useMemo(() => {
    const date = new Date();
    date.setDate(date.getDate() + 90);
    return localDate(date);
  }, []);
  const [role, setRole] = useState<Role | null>(null);
  const [slots, setSlots] = useState<V2BookingCalendarSlot[]>([]);
  const [requests, setRequests] = useState<V2PathBookingRequest[]>([]);
  const [programEvents, setProgramEvents] = useState<V2MandalCalendarEvent[]>([]);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date(`${today}T12:00:00`));
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(today);
  const [selectedSlot, setSelectedSlot] = useState<V2BookingCalendarSlot | null>(null);
  const [familyName, setFamilyName] = useState('');
  const [mobile, setMobile] = useState('');
  const [address, setAddress] = useState('');
  const [instructions, setInstructions] = useState('');
  const [slotDate, setSlotDate] = useState('');
  const [slotType, setSlotType] = useState<V2BookingType>('TEMPLE');
  const [slotStart, setSlotStart] = useState('09:00');
  const [slotEnd, setSlotEnd] = useState('10:00');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; message: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const context = await getActiveMandalContext();
      setRole(context.role);
      const [calendar, ownRequests, events] = await Promise.all([
        v2PathBookingService.listCalendarSlots(today, endDate),
        v2PathBookingService.listRequests(),
        v2PathBookingService.listCalendarPrograms(today, endDate),
      ]);
      setSlots(calendar);
      setRequests(ownRequests);
      setProgramEvents(events);
      setSelectedSlot((current) => current
        ? calendar.find((slot) => slot.availability === 'AVAILABLE' && slot.serviceDate === current.serviceDate && slot.startTime === current.startTime) ?? null
        : null);
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'पाठ बुकिंग माहिती लोड करता आली नाही.' });
    } finally {
      setLoading(false);
    }
  }, [today, endDate]);

  useEffect(() => { void load(); }, [load]);

  const calendarDays = useMemo(() => {
    const dates = new Set([...slots.map((slot) => slot.serviceDate), ...programEvents.map((event) => event.date)]);
    return [...dates].sort((a, b) => a.localeCompare(b)).map((date) => [
      date,
      slots.filter((slot) => slot.serviceDate === date),
      programEvents.filter((event) => event.date === date),
    ] as const);
  }, [slots, programEvents]);

  const calendarGrid = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1, 12).getDay();
    const daysInMonth = new Date(year, month + 1, 0, 12).getDate();
    const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    return Array.from({ length: cellCount }, (_, index) => {
      const day = index - firstWeekday + 1;
      if (day < 1 || day > daysInMonth) return null;
      const date = localDate(new Date(year, month, day, 12));
      return {
        date,
        day,
        slots: slots.filter((slot) => slot.serviceDate === date),
        events: programEvents.filter((event) => event.date === date),
      };
    });
  }, [calendarMonth, slots, programEvents]);

  const selectedCalendarDay = calendarDays.find(([date]) => date === selectedCalendarDate);
  const monthStart = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth(), 1, 12);
  const firstMonth = new Date(`${today}T12:00:00`);
  const lastMonth = new Date(`${endDate}T12:00:00`);
  const canGoPreviousMonth = monthStart.getFullYear() > firstMonth.getFullYear()
    || (monthStart.getFullYear() === firstMonth.getFullYear() && monthStart.getMonth() > firstMonth.getMonth());
  const canGoNextMonth = monthStart.getFullYear() < lastMonth.getFullYear()
    || (monthStart.getFullYear() === lastMonth.getFullYear() && monthStart.getMonth() < lastMonth.getMonth());

  const changeCalendarMonth = (offset: number) => {
    const next = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + offset, 1, 12);
    setCalendarMonth(next);
    const nextDate = localDate(next);
    setSelectedCalendarDate(nextDate < today ? today : nextDate > endDate ? endDate : nextDate);
    setSelectedSlot(null);
  };

  const manager = role !== null && isManager(role) && canManage;
  const slotDateValid = isValidBookingDate(slotDate, slotType);

  const submitBooking = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSlot) return;
    setSaving(true);
    setNotice(null);
    try {
      await v2PathBookingService.createRequest({
        slotId: selectedSlotSlotId(),
        familyName,
        mobile,
        address,
        specialInstructions: instructions,
      });
      setFamilyName(''); setMobile(''); setAddress(''); setInstructions(''); setSelectedSlot(null);
      setNotice({ kind: 'ok', message: 'तुमची पाठ बुकिंग विनंती पाठवली आहे. मंजुरीची स्थिती खाली पाहू शकता.' });
      await load();
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'बुकिंग विनंती पाठवता आली नाही.' });
    } finally {
      setSaving(false);
    }
  };

  function selectedSlotSlotId(): string {
    return selectedSlot?.id ?? '';
  }

  const addSlot = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true); setNotice(null);
    try {
      await v2PathBookingService.createSlot({ serviceDate: slotDate, startTime: slotStart, endTime: slotEnd, bookingType: slotType });
      setNotice({ kind: 'ok', message: 'नवीन वेळ उपलब्ध केली आहे.' });
      await load();
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'वेळ जोडता आली नाही.' });
    } finally { setSaving(false); }
  };

  const review = async (bookingId: string, action: 'APPROVE' | 'REJECT' | 'CANCEL') => {
    setSaving(true); setNotice(null);
    try {
      await v2PathBookingService.reviewRequest({ bookingId, action });
      setNotice({ kind: 'ok', message: 'बुकिंग स्थिती अद्ययावत केली आहे.' });
      await load();
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'स्थिती बदलता आली नाही.' });
    } finally { setSaving(false); }
  };

  const removeSlot = async (slotId: string) => {
    setSaving(true); setNotice(null);
    try {
      await v2PathBookingService.deleteSlot(slotId);
      setNotice({ kind: 'ok', message: 'वेळ काढून टाकली आहे.' });
      await load();
    } catch (error) {
      setNotice({ kind: 'error', message: error instanceof Error ? error.message : 'वेळ काढता आली नाही. बुकिंग असलेली वेळ हटवता येणार नाही.' });
    } finally { setSaving(false); }
  };

  const buildReceiptText = (request: V2PathBookingRequest) => [
    'श्री सुंदरकांड मंडळ उर्जानगर',
    'पाठ बुकिंग पावती',
    `कुटुंबाचे नाव: ${request.familyName ?? ''}`,
    `मोबाईल: ${request.mobile ?? ''}`,
    `बुकिंग प्रकार: ${request.bookingType === 'TEMPLE' ? 'शनिवार मंदिर' : request.bookingType === 'HOME' ? 'घर येथे पाठ' : 'इतर ठिकाणी पाठ'}`,
    `तारीख: ${dateLabel(request.serviceDate)}`,
    `वेळ: ${timeLabel(request.startTime)} ते ${timeLabel(request.endTime)}`,
    `स्थिती: ${statusLabel[request.status] ?? request.status}`,
    request.address ? `पत्ता: ${request.address}` : '',
    request.specialInstructions ? `विशेष सूचना: ${request.specialInstructions}` : '',
  ].filter(Boolean).join('\\n');

  const shareReceiptOnWhatsApp = (request: V2PathBookingRequest) => {
    const text = buildReceiptText(request);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const copyReceipt = async (request: V2PathBookingRequest) => {
    try {
      await navigator.clipboard.writeText(buildReceiptText(request));
      setNotice({ kind: 'ok', message: 'बुकिंग पावती कॉपी केली आहे.' });
    } catch {
      setNotice({ kind: 'error', message: 'पावती कॉपी करता आली नाही. कृपया WhatsApp पर्याय वापरा.' });
    }
  };

  return (
    <section className="rounded-2xl border border-amber-200 bg-white p-4 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold text-forest">पाठ बुकिंग</h3>
          <p className="text-sm text-gray-600">शनिवार मंदिर बुकिंग · इतर दिवशी घर/इतर ठिकाणी पाठ · आगामी मंडळ कार्यक्रम</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50 disabled:opacity-50">
          माहिती रिफ्रेश करा
        </button>
      </div>

      {notice && <p role="status" className={`rounded-lg p-3 text-sm ${notice.kind === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{notice.message}</p>}
      {loading && <p className="text-sm text-gray-500">कॅलेंडर लोड होत आहे…</p>}

      {manager && (
        <form onSubmit={addSlot} className="grid grid-cols-1 gap-3 rounded-xl bg-amber-50 p-3 sm:grid-cols-4">
          <div className="sm:col-span-4">
            <h4 className="font-semibold text-gray-800">नवीन पाठ बुकिंग वेळ उपलब्ध करा</h4>
          </div>
          <label className="text-sm text-gray-700">बुकिंग प्रकार
            <select value={slotType} onChange={(e) => {
              const nextType = e.target.value as V2BookingType;
              setSlotType(nextType);
              if (slotDate && !isValidBookingDate(slotDate, nextType)) {
                setNotice({ kind: 'error', message: nextType === 'TEMPLE'
                  ? 'मंदिर बुकिंगसाठी शनिवारची तारीख निवडा.'
                  : 'घर/इतर ठिकाणच्या पाठासाठी शनिवारव्यतिरिक्त तारीख निवडा.' });
              } else {
                setNotice(null);
              }
            }} className="mt-1 w-full rounded-lg border bg-white p-2">
              <option value="TEMPLE">शनिवार मंदिर बुकिंग</option>
              <option value="HOME">घर येथे पाठ (इतर दिवस)</option>
              <option value="OTHER">इतर ठिकाणी पाठ (इतर दिवस)</option>
            </select>
          </label>
          <label className="text-sm text-gray-700">तारीख
            <input type="date" required min={today} max={endDate} value={slotDate} onChange={(e) => {
              const nextDate = e.target.value;
              setSlotDate(nextDate);
              if (nextDate && !isValidBookingDate(nextDate, slotType)) {
                setNotice({ kind: 'error', message: slotType === 'TEMPLE'
                  ? 'मंदिर बुकिंगसाठी शनिवारची तारीख निवडा.'
                  : 'घर/इतर ठिकाणच्या पाठासाठी शनिवारव्यतिरिक्त तारीख निवडा.' });
              } else {
                setNotice(null);
              }
            }}
              className="mt-1 w-full rounded-lg border bg-white p-2" />
            <p className="mt-1 text-xs text-stone-600">{slotType === 'TEMPLE' ? 'मंदिर बुकिंग फक्त शनिवारी उपलब्ध आहे.' : 'घर/इतर ठिकाणचे पाठ बुकिंग शनिवारव्यतिरिक्त दिवशी उपलब्ध आहे.'}</p>
          </label>
          <label className="text-sm text-gray-700">सुरुवात
            <input type="time" required value={slotStart} onChange={(e) => setSlotStart(e.target.value)}
              className="mt-1 w-full rounded-lg border bg-white p-2" />
          </label>
          <label className="text-sm text-gray-700">समाप्ती
            <input type="time" required value={slotEnd} onChange={(e) => setSlotEnd(e.target.value)}
              className="mt-1 w-full rounded-lg border bg-white p-2" />
          </label>
          <div className="flex items-end">
            <button type="submit" disabled={saving || !slotDateValid}
              className="w-full rounded-lg bg-forest px-3 py-2 font-medium text-white disabled:opacity-50">वेळ जोडा</button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button type="button" disabled={!canGoPreviousMonth} onClick={() => changeCalendarMonth(-1)}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm disabled:opacity-30" aria-label="मागील महिना">‹</button>
            <h4 className="min-w-36 text-center font-semibold text-stone-800">
              {calendarMonth.toLocaleDateString('mr-IN', { month: 'long', year: 'numeric' })}
            </h4>
            <button type="button" disabled={!canGoNextMonth} onClick={() => changeCalendarMonth(1)}
              className="rounded-lg border border-stone-300 px-3 py-2 text-sm disabled:opacity-30" aria-label="पुढील महिना">›</button>
          </div>
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> बुक झालेली तारीख/वेळ</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> मंडळाचा कार्यक्रम</span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2" role="grid" aria-label="पाठ बुकिंग कॅलेंडर">
          {['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'].map((weekday) => (
            <div key={weekday} className="py-1 text-center text-xs font-semibold text-stone-500" role="columnheader">{weekday}</div>
          ))}
          {calendarGrid.map((day, index) => {
            if (!day) return <div key={`blank-${index}`} className="min-h-[62px] sm:min-h-[76px]" aria-hidden="true" />;
            const booked = day.slots.some((slot) => slot.availability === 'BOOKED');
            const selected = selectedCalendarDate === day.date;
            const inRange = day.date >= today && day.date <= endDate;
            const stateClass = booked
              ? 'border-red-300 bg-red-50 text-red-800'
              : selected
                ? 'border-amber-500 bg-amber-50 text-amber-950'
                : 'border-stone-200 bg-white text-stone-800 hover:border-amber-400';
            return (
              <button key={day.date} type="button" role="gridcell" disabled={!inRange}
                aria-pressed={selected} aria-label={`${dateLabel(day.date)}${booked ? ', बुकिंग आहे' : ''}${day.events.length ? ', मंडळाचा कार्यक्रम' : ''}`}
                onClick={() => { setSelectedCalendarDate(day.date); setSelectedSlot(null); }}
                className={`flex min-h-[62px] flex-col items-start rounded-lg border p-1.5 text-left text-sm sm:min-h-[76px] sm:p-2 ${stateClass} ${!inRange ? 'cursor-not-allowed opacity-30' : ''}`}>
                <span className="font-semibold">{day.day}</span>
                <span className="mt-auto w-full truncate text-[10px] sm:text-xs">
                  {booked ? 'बुक' : day.events.length ? 'कार्यक्रम' : day.slots.length ? `${day.slots.length} वेळा` : ''}
                </span>
                {day.events.length > 0 && <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-amber-400" />}
              </button>
            );
          })}
        </div>

        {!loading && calendarDays.length === 0 && (
          <p className="rounded-lg bg-stone-50 p-4 text-sm text-stone-600">पुढील ९० दिवसांसाठी बुकिंग वेळा किंवा मंडळाचे कार्यक्रम उपलब्ध नाहीत.</p>
        )}

        <div className="rounded-xl border border-stone-200 p-3">
          <h4 className="mb-3 font-semibold text-stone-800">{dateLabel(selectedCalendarDate)}</h4>
          {selectedCalendarDay && selectedCalendarDay[1].length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {selectedCalendarDay[1].map((slot) => {
                const active = selectedSlot?.id === slot.id;
                return (
                  <div key={slot.id} className="flex items-center gap-1">
                    <button type="button" disabled={slot.availability === 'BOOKED' || manager}
                      onClick={() => setSelectedSlot(slot)}
                      className={`rounded-lg border px-3 py-2 text-sm ${slot.availability === 'BOOKED' ? 'border-red-300 bg-red-50 text-red-800' : active ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-stone-300 bg-white text-stone-800'} ${manager ? 'cursor-default' : 'hover:border-amber-500'}`}>
                      {slot.bookingType === 'TEMPLE' ? 'मंदिर' : slot.bookingType === 'HOME' ? 'घर' : 'इतर ठिकाण'} · {timeLabel(slot.startTime)} – {timeLabel(slot.endTime)}{slot.availability === 'BOOKED' ? ' · बुक' : ''}
                    </button>
                    {manager && <button type="button" onClick={() => { if (slot.id) void removeSlot(slot.id); }}
                      className="rounded px-2 py-2 text-xs text-red-600 hover:bg-red-50" aria-label="वेळ हटवा">×</button>}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-stone-500">या तारखेस बुकिंग वेळ नोंदवलेली नाही.</p>
          )}
          {selectedCalendarDay && selectedCalendarDay[2].length > 0 && (
            <div className="mt-3 space-y-2 border-t border-amber-100 pt-3">
              {selectedCalendarDay[2].map((event) => (
                <article key={event.id} className="rounded-lg border border-amber-200 bg-[#fffaf0] p-3">
                  <p className="font-semibold text-amber-950">{event.name}</p>
                  <p className="text-sm text-stone-600">{event.status === 'ONGOING' ? 'सुरू' : 'नियोजित'} · मंडळाचा कार्यक्रम</p>
                  {event.abstract && <p className="mt-1 text-sm text-stone-700">{event.abstract}</p>}
                  {!event.abstract && event.description && <p className="mt-1 text-sm text-stone-700">{event.description}</p>}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>

      {!manager && selectedSlot && (
        <form onSubmit={submitBooking} className="space-y-3 rounded-xl border border-amber-200 bg-[#fffaf0] p-3">
          <h4 className="font-semibold text-gray-800">{selectedSlot.bookingType === 'TEMPLE' ? 'शनिवार मंदिर बुकिंग' : selectedSlot.bookingType === 'HOME' ? 'घर येथे पाठ बुकिंग' : 'इतर ठिकाणी पाठ बुकिंग'}: {dateLabel(selectedSlot.serviceDate)} · {timeLabel(selectedSlot.startTime)}</h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-sm text-gray-700">कुटुंबाचे नाव
              <input required minLength={2} maxLength={160} value={familyName} onChange={(e) => setFamilyName(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-white p-2" />
            </label>
            <label className="text-sm text-gray-700">मोबाईल क्रमांक
              <input required inputMode="tel" minLength={10} maxLength={15} value={mobile} onChange={(e) => setMobile(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-white p-2" />
            </label>
            <label className="text-sm text-gray-700 sm:col-span-2">संपूर्ण पत्ता
              <textarea required minLength={5} maxLength={1000} rows={2} value={address} onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-white p-2" />
            </label>
            <label className="text-sm text-gray-700 sm:col-span-2">विशेष सूचना (ऐच्छिक)
              <textarea maxLength={2000} rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)}
                className="mt-1 w-full rounded-lg border bg-white p-2" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-forest px-4 py-2 font-medium text-white disabled:opacity-50">बुकिंग विनंती पाठवा</button>
            <button type="button" onClick={() => setSelectedSlot(null)} className="rounded-lg border px-4 py-2">रद्द करा</button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        <h4 className="font-semibold text-gray-800">{manager ? 'बुकिंग विनंत्या' : 'माझ्या बुकिंग विनंत्या'}</h4>
        {requests.length === 0 ? <p className="text-sm text-gray-500">सध्या कोणतीही बुकिंग विनंती नाही.</p> : requests.map((request) => (
          <article key={request.id} className="rounded-xl border border-gray-200 p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium text-gray-800">{request.bookingType === 'TEMPLE' ? 'मंदिर' : request.bookingType === 'HOME' ? 'घर' : 'इतर ठिकाण'} · {dateLabel(request.serviceDate)} · {timeLabel(request.startTime)} – {timeLabel(request.endTime)}</p>
                {manager && <div className="mt-1 text-sm text-gray-600">
                  <p>{request.familyName} · {request.mobile}</p>
                  <p>{request.address}</p>
                  {request.specialInstructions && <p>सूचना: {request.specialInstructions}</p>}
                  {request.adminNotes && <p>Admin नोंद: {request.adminNotes}</p>}
                </div>}
              </div>
              <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">{statusLabel[request.status] ?? request.status}</span>
            </div>
            {manager && request.status === 'PENDING' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={saving} onClick={() => void review(request.id, 'APPROVE')}
                  className="rounded-lg bg-green-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">मंजूर करा</button>
                <button type="button" disabled={saving} onClick={() => void review(request.id, 'REJECT')}
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-sm text-white disabled:opacity-50">नामंजूर करा</button>
              </div>
            )}
            {manager && ['APPROVED', 'RESCHEDULED', 'PENDING'].includes(request.status) && (
              <button type="button" disabled={saving} onClick={() => void review(request.id, 'CANCEL')}
                className="mt-2 rounded-lg border border-red-200 px-3 py-1.5 text-sm text-red-700 disabled:opacity-50">बुकिंग रद्द करा</button>
            )}
            {request.familyName && request.mobile && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-amber-100 pt-3">
                <button type="button" onClick={() => shareReceiptOnWhatsApp(request)}
                  className="inline-flex items-center gap-1 rounded-lg bg-green-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-green-800">
                  WhatsApp पावती
                </button>
                <button type="button" onClick={() => void copyReceipt(request)}
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-sm font-semibold text-maroon hover:bg-amber-50">
                  शेअर / कॉपी
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
      <p className="text-xs text-gray-500">कॅलेंडरमध्ये इतर कुटुंबांची वैयक्तिक माहिती दाखवली जात नाही. Member/User यांना फक्त उपलब्धता आणि स्वतःच्या विनंत्यांची स्थिती दिसते.</p>
    </section>
  );
};

export default PathBookingPanel;

export { PathBookingPanel };
