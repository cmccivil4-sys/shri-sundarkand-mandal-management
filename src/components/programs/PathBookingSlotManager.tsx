import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { v2PathBookingService, type V2BookingCalendarSlot, type V2BookingType } from '../../services/v2PathBookingService';

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export const PathBookingSlotManager: React.FC = () => {
  const today = useMemo(() => dateKey(new Date()), []);
  const maxDate = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 90);
    return dateKey(d);
  }, []);
  const [slots, setSlots] = useState<V2BookingCalendarSlot[]>([]);
  const [serviceDate, setServiceDate] = useState('');
  const [bookingType, setBookingType] = useState<V2BookingType>('HOME');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setSlots(await v2PathBookingService.listCalendarSlots(today, maxDate));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'उपलब्ध वेळा लोड करता आल्या नाहीत.');
    }
  }, [today, maxDate]);

  useEffect(() => { void load(); }, [load]);

  const addSlot = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setNotice('');
    try {
      await v2PathBookingService.createSlot({ serviceDate, startTime, endTime, bookingType });
      setNotice('नवीन बुकिंग वेळ उपलब्ध केली आहे.');
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'वेळ जोडता आली नाही.');
    } finally {
      setBusy(false);
    }
  };

  const removeSlot = async (slotId: string) => {
    setBusy(true);
    setNotice('');
    try {
      await v2PathBookingService.deleteSlot(slotId);
      setNotice('उपलब्ध वेळ काढून टाकली आहे.');
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'वेळ काढता आली नाही. बुकिंग असलेली वेळ हटवता येणार नाही.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-amber-200 bg-white p-3.5 space-y-3">
      <div>
        <h4 className="text-sm font-bold text-[#6D1F1B]">बुकिंग वेळा व्यवस्थापन</h4>
        <p className="mt-1 text-xs text-stone-600">Admin / Co-Admin येथे घर किंवा इतर ठिकाणच्या पाठासाठी उपलब्ध स्लॉट तयार करतात. शनिवार मंदिराचे विद्यमान स्लॉट आणि Member / User यांची Booking सुविधा कायम आहे.</p>
      </div>
      <form onSubmit={(event) => void addSlot(event)} className="grid grid-cols-1 gap-2 sm:grid-cols-5">
        <label className="text-xs text-stone-600">बुकिंग प्रकार
          <select value={bookingType} onChange={(event) => setBookingType(event.target.value as V2BookingType)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2 text-sm">
            <option value="HOME">घर येथे पाठ</option>
            <option value="OTHER">इतर ठिकाणी पाठ</option>
          </select>
        </label>
        <label className="text-xs text-stone-600">तारीख
          <input type="date" required min={today} max={maxDate} value={serviceDate} onChange={(event) => setServiceDate(event.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2 text-sm" />
        </label>
        <label className="text-xs text-stone-600">सुरुवात
          <input type="time" required value={startTime} onChange={(event) => setStartTime(event.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2 text-sm" />
        </label>
        <label className="text-xs text-stone-600">समाप्ती
          <input type="time" required value={endTime} onChange={(event) => setEndTime(event.target.value)} className="mt-1 w-full rounded-lg border border-amber-200 bg-white p-2 text-sm" />
        </label>
        <div className="flex items-end">
          <button type="submit" disabled={busy || !serviceDate || endTime <= startTime} className="w-full rounded-lg bg-[#6D1F1B] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'थांबा…' : 'वेळ जोडा'}</button>
        </div>
      </form>
      {notice && <p role="status" className="text-xs text-stone-700">{notice}</p>}
      <div className="space-y-1.5">
        {slots.length === 0 ? <p className="text-xs text-stone-500">पुढील ९० दिवसांत स्लॉट उपलब्ध नाहीत.</p> : slots.map((slot) => (
          <div key={slot.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-100 px-3 py-2 text-xs">
            <span className="font-medium text-stone-800">{slot.serviceDate} · {slot.bookingType === 'TEMPLE' ? 'मंदिर' : slot.bookingType === 'HOME' ? 'घर' : 'इतर ठिकाण'} · {slot.startTime}–{slot.endTime}</span>
            <span className={slot.availability === 'BOOKED' ? 'text-red-700' : 'text-emerald-700'}>{slot.availability === 'BOOKED' ? 'बुक' : 'उपलब्ध'}</span>
            {slot.availability === 'AVAILABLE' && <button type="button" disabled={busy} onClick={() => void removeSlot(slot.id)} className="rounded border border-red-200 px-2 py-1 text-red-700 disabled:opacity-50">काढा</button>}
          </div>
        ))}
      </div>
    </section>
  );
};
