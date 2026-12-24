import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Info,
  MapPin,
  Moon,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DEFAULT_PANCHANG_LOCATION,
  PANCHANG_CATEGORY_META,
  formatMarathiDisplayDate,
  getMarathiMonthsForGregorianMonth,
  groupPanchangByDate,
  toDevanagariDigits,
  type PanchangEntry,
} from '../../utils/marathiCalendar';
import {
  buildMonthCalendarGrid,
  getDateBookingSummary,
  type BookingAvailabilitySlot,
  type PathBookingRequest,
  type PathBookingType,
} from '../../utils/pathBooking';
import type { ImportantEvent } from '../../services/importantEventService';

const MONTH_NAMES_MR = [
  'जानेवारी',
  'फेब्रुवारी',
  'मार्च',
  'एप्रिल',
  'मे',
  'जून',
  'जुलै',
  'ऑगस्ट',
  'सप्टेंबर',
  'ऑक्टोबर',
  'नोव्हेंबर',
  'डिसेंबर',
];

const WEEKDAYS_MR = ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const QUICK_YEARS = [2026, 2027, 2028] as const;

interface DevotionalBookingCalendarProps {
  mode: PathBookingType;
  todayKey: string;
  selectedDate: string;
  bookings: PathBookingRequest[];
  availability: BookingAvailabilitySlot[];
  importantEvents: ImportantEvent[];
  onSelectAvailableDate: (dateKey: string) => void;
}

export const DevotionalBookingCalendar: React.FC<DevotionalBookingCalendarProps> = ({
  mode,
  todayKey,
  selectedDate,
  bookings,
  availability,
  importantEvents,
  onSelectAvailableDate,
}) => {
  const initialDate = useMemo(() => {
    const parts = todayKey.split('-').map(Number);
    return parts.length === 3 ? new Date(parts[0], parts[1] - 1, parts[2]) : new Date();
  }, [todayKey]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [inspectedDateKey, setInspectedDateKey] = useState<string | null>(null);

  const cells = useMemo(
    () => buildMonthCalendarGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const panchangByDate = useMemo(() => groupPanchangByDate(), []);
  const marathiMonthSpans = useMemo(
    () => getMarathiMonthsForGregorianMonth(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, ImportantEvent[]>();
    for (const ev of importantEvents) {
      const list = map.get(ev.eventDate) ?? [];
      list.push(ev);
      map.set(ev.eventDate, list);
    }
    return map;
  }, [importantEvents]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setInspectedDateKey(null);
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setInspectedDateKey(null);
  };

  const jumpToYear = (yr: number) => {
    setViewYear(yr);
    if (yr === 2026) setViewMonth(11);
    else if (viewYear !== yr) setViewMonth(0);
    setInspectedDateKey(null);
  };

  const inspectedPanchang: PanchangEntry[] = inspectedDateKey
    ? panchangByDate.get(inspectedDateKey) ?? []
    : [];
  const inspectedEvents: ImportantEvent[] = inspectedDateKey
    ? eventsByDate.get(inspectedDateKey) ?? []
    : [];
  const inspectedSummary = inspectedDateKey
    ? getDateBookingSummary(inspectedDateKey, bookings, availability)
    : null;

  const isSaturdayMode = mode === 'SATURDAY_MANDIR';

  return (
    <div className="space-y-3 rounded-xl border border-[#DFB967] bg-gradient-to-b from-[#FFFDF7] to-[#FFF6E5] p-3.5 shadow-sm sm:p-4">
      {/* Calendar Header */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-1">
          <h4 className="text-sm font-bold text-[#7A231D] sm:text-base">
            {MONTH_NAMES_MR[viewMonth]} {toDevanagariDigits(viewYear)} ({viewYear})
          </h4>
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#70430D]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            {marathiMonthSpans.map((span) => (
              <span
                key={`${span.year}-${span.month}`}
                className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-semibold text-[#7A231D]"
              >
                {span.marathiLabel}
              </span>
            ))}
            <span className="text-[#8B6239]">· {DEFAULT_PANCHANG_LOCATION}</span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <div className="inline-flex shrink-0 rounded-lg border border-amber-300/80 bg-white p-0.5">
            {QUICK_YEARS.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => jumpToYear(yr)}
                className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                  viewYear === yr
                    ? 'bg-[#C85A17] text-white'
                    : 'text-[#7A231D] hover:bg-amber-50'
                }`}
              >
                {toDevanagariDigits(yr)}
              </button>
            ))}
          </div>
          <div className="inline-flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={goPrevMonth}
              aria-label="मागील महिना"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-white text-[#7A231D] hover:bg-amber-50"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={goNextMonth}
              aria-label="पुढील महिना"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-white text-[#7A231D] hover:bg-amber-50"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mode Banner */}
      <div
        className={`rounded-lg border px-3 py-2 text-xs font-medium ${
          isSaturdayMode
            ? 'border-emerald-300 bg-emerald-50/80 text-emerald-950'
            : 'border-amber-300 bg-amber-50/90 text-[#70430D]'
        }`}
      >
        {isSaturdayMode
          ? 'शनिवारचा पाठ (मंदिरात): केवळ शनिवारच्या हिरव्या तारखा निवडा. आजची, मागील किंवा लाल (बुक) तारखा बंद आहेत.'
          : 'इतर दिवशी पाठ: रविवार ते शुक्रवार दरम्यान हिरव्या तारखा निवडा. शनिवार, आजची, मागील व लाल (बुक) तारखा बंद आहेत.'}
      </div>

      {/* Responsive Calendar Grid */}
      <div className="w-full">
        <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5 border-b border-amber-300/60 pb-1.5 text-center text-[11px] sm:text-xs font-bold text-[#7A231D]">
          {WEEKDAYS_MR.map((wd, idx) => (
            <div
              key={wd}
              className={`py-1 ${
                isSaturdayMode && idx === 6
                  ? 'rounded bg-emerald-100/70 text-emerald-900'
                  : !isSaturdayMode && idx === 6
                  ? 'text-stone-400'
                  : ''
              }`}
            >
              {wd}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 pt-2">
          {cells.map((cell) => {
            const summary = getDateBookingSummary(cell.dateKey, bookings, availability);
            const panchangItems = panchangByDate.get(cell.dateKey) ?? [];
            const dayEvents = eventsByDate.get(cell.dateKey) ?? [];
            const hasInfo = panchangItems.length > 0 || dayEvents.length > 0;
            const isPastOrToday = cell.dateKey <= todayKey;
            const isDayAllowed = isSaturdayMode ? summary.isSaturday : !summary.isSaturday;
            const isBooked = !summary.isAvailable; // ONLY APPROVED blocks dates
            const isSelectable = cell.inCurrentMonth && !isPastOrToday && isDayAllowed && !isBooked;
            const isSelected = selectedDate === cell.dateKey;
            const isInspected = inspectedDateKey === cell.dateKey;

            const festivalEntry = panchangItems.find((p) => p.category === 'festival');
            const holidayEntry = panchangItems.find((p) => p.category === 'holiday');
            const tithiEntry = panchangItems.find(
              (p) =>
                p.category === 'ekadashi' ||
                p.category === 'purnima' ||
                p.category === 'amavasya' ||
                p.category === 'sankashti' ||
                p.category === 'pradosh' ||
                p.category === 'vrat'
            );
            const primaryLabel =
              dayEvents[0]?.title ??
              festivalEntry?.shortLabel ??
              holidayEntry?.shortLabel ??
              tithiEntry?.shortLabel ??
              '';

            let cardClass = 'border-stone-200 bg-stone-50/70 text-stone-400';
            if (cell.inCurrentMonth) {
              if (isPastOrToday) {
                cardClass = 'border-stone-200 bg-stone-100/80 text-stone-400';
              } else if (!isDayAllowed) {
                cardClass = 'border-stone-200 bg-stone-100/60 text-stone-400';
              } else if (isBooked) {
                cardClass = 'border-red-300 bg-red-50 text-red-900';
              } else {
                cardClass =
                  'border-emerald-300 bg-emerald-50/90 text-emerald-950 hover:border-emerald-600 hover:bg-emerald-100/70';
              }
            }

            if (isSelected) {
              cardClass += ' ring-2 ring-[#C85A17] border-[#C85A17] shadow-sm';
            } else if (isInspected) {
              cardClass += ' ring-2 ring-[#7A231D]';
            }

            return (
              <div
                key={cell.dateKey}
                className={`relative min-h-[54px] sm:min-h-[78px] rounded-lg border p-1 sm:p-1.5 flex flex-col justify-between transition ${cardClass}`}
              >
                <button
                  type="button"
                  disabled={!isSelectable}
                  onClick={() => isSelectable && onSelectAvailableDate(cell.dateKey)}
                  aria-label={`${formatMarathiDisplayDate(cell.dateKey)} — ${
                    !cell.inCurrentMonth
                      ? 'इतर महिना'
                      : isPastOrToday
                      ? 'उपलब्ध नाही (आज/मागील)'
                      : !isDayAllowed
                      ? 'या पर्यायासाठी बंद'
                      : isBooked
                      ? 'बुक झालेले'
                      : 'उपलब्ध — निवडा'
                  }`}
                  className={`w-full text-left flex-1 flex flex-col justify-between ${
                    isSelectable ? 'cursor-pointer' : 'cursor-not-allowed'
                  }`}
                >
                  <div className="flex items-start justify-between gap-0.5 sm:gap-1">
                    <span className="flex flex-col sm:flex-row sm:items-baseline leading-none">
                      <span className="text-[11px] sm:text-[12px] font-bold tabular-nums">
                        {toDevanagariDigits(cell.dayNumber)}
                      </span>
                      <span className="sm:ml-1 text-[9px] sm:text-[10px] font-medium opacity-70 tabular-nums">
                        {cell.dayNumber}
                      </span>
                    </span>

                    {cell.inCurrentMonth && !isPastOrToday && isDayAllowed && (
                      <span
                        className={`hidden sm:inline-block rounded px-1 py-0.5 text-[9.5px] font-bold ${
                          isBooked
                            ? 'bg-red-200 text-red-900'
                            : 'bg-emerald-200/80 text-emerald-900'
                        }`}
                      >
                        {isBooked ? 'बुक' : 'उपलब्ध'}
                      </span>
                    )}
                  </div>

                  {primaryLabel && (
                    <p className="mt-1 hidden sm:block truncate text-[10px] font-semibold leading-tight opacity-90">
                      {primaryLabel}
                    </p>
                  )}

                  {/* Subtle dot indicators (non-crowded) */}
                  {hasInfo && (
                    <div className="mt-1 flex items-center gap-0.5 sm:gap-1" aria-hidden="true">
                      {tithiEntry && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${PANCHANG_CATEGORY_META[tithiEntry.category].dotClass}`}
                        />
                      )}
                      {festivalEntry && (
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                      )}
                      {holidayEntry && (
                        <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
                      )}
                      {dayEvents.length > 0 && (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#C85A17]" />
                      )}
                    </div>
                  )}
                </button>

                {/* Tiny info trigger for festival/tithi/event/booked details */}
                {(hasInfo || (cell.inCurrentMonth && isBooked)) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setInspectedDateKey(isInspected ? null : cell.dateKey);
                    }}
                    title="या तारखेचे तपशील पहा"
                    aria-label={`${formatMarathiDisplayDate(cell.dateKey)} तपशील पहा`}
                    className="absolute bottom-0.5 right-0.5 sm:bottom-1 sm:right-1 inline-flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded-full bg-white/85 text-[#7A231D] shadow-sm hover:bg-white"
                  >
                    <Info className="h-2 w-2 sm:h-2.5 sm:w-2.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Inspected Date Details Drawer (Festivals, Tithi, Holiday, Mandal Event, Booking Slot) */}
      {inspectedDateKey && (
        <div
          role="region"
          aria-label="निवडलेल्या तारखेचे पंचांग व कार्यक्रम तपशील"
          className="rounded-xl border-2 border-[#C85A17]/60 bg-white p-3.5 shadow-sm space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-sm font-bold text-[#7A231D]">
              {formatMarathiDisplayDate(inspectedDateKey)}
            </h5>
            <button
              type="button"
              onClick={() => setInspectedDateKey(null)}
              aria-label="बंद करा"
              className="rounded-lg border border-amber-200 p-1 text-[#7A231D] hover:bg-amber-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {inspectedSummary && !inspectedSummary.isAvailable && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 space-y-1">
              <p className="font-bold">मंजूर (Booked) वेळ स्लॉट:</p>
              <div className="flex flex-wrap gap-1.5">
                {inspectedSummary.slots
                  .filter((s) => s.status === 'APPROVED')
                  .map((slot, i) => (
                    <span
                      key={i}
                      className="rounded border border-red-300 bg-white px-2 py-0.5 font-semibold tabular-nums"
                    >
                      {slot.startTime} – {slot.endTime}
                    </span>
                  ))}
              </div>
            </div>
          )}

          {inspectedEvents.length > 0 && (
            <div className="space-y-2">
              {inspectedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-orange-300 bg-orange-50/70 p-2.5 text-xs text-orange-950"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold">{ev.title}</p>
                    <span className="shrink-0 rounded border border-orange-300 bg-orange-100 px-1.5 py-0.5 text-[10px] font-semibold">
                      मंडळ कार्यक्रम
                    </span>
                  </div>
                  {ev.description && <p className="mt-1 opacity-90">{ev.description}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] opacity-85">
                    {ev.eventTime && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {ev.eventTime}
                      </span>
                    )}
                    {ev.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3" /> {ev.location}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {inspectedPanchang.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-2">
              {inspectedPanchang.map((entry) => {
                const meta = PANCHANG_CATEGORY_META[entry.category];
                return (
                  <div
                    key={entry.id}
                    className={`rounded-lg border p-2.5 text-xs ${meta.pillClass}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold">{entry.title}</p>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] opacity-90">
                      {entry.marathiMonth}
                      {entry.tithi ? ` · ${entry.tithi}` : ''}
                    </p>
                    {entry.tithiWindow && (
                      <p className="text-[10.5px] opacity-85">तिथी: {entry.tithiWindow}</p>
                    )}
                    {entry.moonriseIst && (
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10.5px]">
                        <Moon className="h-3 w-3" /> चंद्रोदय: {entry.moonriseIst}
                      </p>
                    )}
                    {entry.note && <p className="text-[10.5px] italic opacity-85">{entry.note}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Clear 5-Category Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-amber-200/80 pt-2.5 text-[11px] text-[#6B4E3B]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-emerald-400 bg-emerald-200" />
          <span>उपलब्ध</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded border border-red-400 bg-red-200" />
          <span>बुक झालेले</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-600" />
          <span>धार्मिक तिथी</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-600" />
          <span>सण / उत्सव</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-indigo-600" />
          <span>शासकीय सुट्टी</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#C85A17]" />
          <span>मंडळ कार्यक्रम</span>
        </span>
      </div>
    </div>
  );
};
