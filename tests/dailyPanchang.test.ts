import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { MARATHI_PANCHANG_ENTRIES, groupPanchangByDate } from '../src/utils/marathiCalendar.ts';
import {
  NAKSHATRAS,
  computeNakshatraIndex,
  formatCalendarDisplayDate,
  getDailyPanchangInfo,
  getHighlightKind,
  getLocalizedPanchangShortLabel,
  getLocalizedPanchangTitle,
  translateTithiText,
} from '../src/utils/dailyPanchang.ts';

test('computeNakshatraIndex always returns a valid 0..26 Nakshatra index and advances smoothly', () => {
  const seen = new Set<number>();
  const base = Date.UTC(2027, 0, 1);
  for (let i = 0; i < 30; i++) {
    const dt = new Date(base + i * 86_400_000);
    const key = dt.toISOString().slice(0, 10);
    const idx = computeNakshatraIndex(key);
    assert.ok(idx >= 0 && idx <= 26, `Out of range Nakshatra ${idx} on ${key}`);
    seen.add(idx);
  }
  // Over 30 days (> 27.32 sidereal month), most/all 27 nakshatras appear
  assert.ok(seen.size >= 24, `Expected >=24 distinct nakshatras in 30 days, got ${seen.size}`);
  assert.equal(NAKSHATRAS.length, 27);
});

test('getDailyPanchangInfo anchors to verified Panchang entries and Amanta month spans', () => {
  const grouped = groupPanchangByDate(MARATHI_PANCHANG_ENTRIES);

  // Verified Ekadashi: 2027-01-03 Saphala Ekadashi (Margashirsha Krishna Ekadashi)
  const ekadashi = getDailyPanchangInfo('2027-01-03', grouped.get('2027-01-03') ?? []);
  assert.equal(ekadashi.isVerifiedTithi, true);
  assert.equal(ekadashi.isEkadashi, true);
  assert.equal(ekadashi.paksha, 'KRISHNA');
  assert.equal(ekadashi.tithiMr, 'एकादशी');
  assert.equal(ekadashi.tithiEn, 'Ekadashi');
  assert.equal(ekadashi.marathiMonthMr, 'मार्गशीर्ष');
  assert.equal(ekadashi.marathiMonthEn, 'Margashirsha');

  // Verified Amavasya: 2027-01-07
  const amavasya = getDailyPanchangInfo('2027-01-07', grouped.get('2027-01-07') ?? []);
  assert.equal(amavasya.isAmavasya, true);
  assert.equal(amavasya.tithiMr, 'अमावस्या');
  assert.equal(amavasya.tithiEn, 'Amavasya');

  // Verified Purnima + Hanuman Jayanti: 2027-04-20
  const purnima = getDailyPanchangInfo('2027-04-20', grouped.get('2027-04-20') ?? []);
  assert.equal(purnima.isPurnima, true);
  assert.equal(purnima.isFestival, true);
  assert.equal(purnima.tithiMr, 'पौर्णिमा');
  assert.equal(purnima.tithiEn, 'Purnima');
  assert.equal(getHighlightKind(grouped.get('2027-04-20') ?? []), 'festival');

  // Non-featured regular day still gets valid Amanta month, Paksha, Tithi, and Nakshatra
  const regular = getDailyPanchangInfo('2027-01-12', grouped.get('2027-01-12') ?? []);
  assert.equal(regular.marathiMonthMr, 'पौष');
  assert.equal(regular.marathiMonthEn, 'Pausha');
  assert.equal(regular.paksha, 'SHUKLA');
  assert.ok(regular.tithiMr.length > 0 && regular.tithiEn.length > 0);
  assert.ok(regular.nakshatraMr.length > 0 && regular.nakshatraEn.length > 0);
});

test('Marathi and English translation helpers cover titles, short labels, dates, and Tithi', () => {
  const grouped = groupPanchangByDate(MARATHI_PANCHANG_ENTRIES);
  const gudi = grouped.get('2027-04-07')?.find((e) => e.category === 'festival');
  assert.ok(gudi);
  assert.equal(getLocalizedPanchangTitle(gudi, 'mr'), 'गुढीपाडवा');
  assert.equal(getLocalizedPanchangTitle(gudi, 'en'), 'Gudi Padwa');
  assert.equal(getLocalizedPanchangShortLabel(gudi, 'en'), 'Gudi Padwa');

  const shivjayanti = grouped.get('2027-02-19')?.find((e) => e.category === 'holiday');
  assert.ok(shivjayanti);
  assert.equal(getLocalizedPanchangTitle(shivjayanti, 'en'), 'Chhatrapati Shivaji Maharaj Jayanti');

  assert.equal(translateTithiText('शुक्ल एकादशी', 'en'), 'Shukla Ekadashi');
  assert.equal(translateTithiText('कृष्ण चतुर्थी (मंगळवार)', 'en'), 'Krishna Chaturthi (Tuesday)');
  assert.match(formatCalendarDisplayDate('2026-12-26', 'mr'), /२६ डिसेंबर २०२६/);
  assert.match(formatCalendarDisplayDate('2026-12-26', 'en'), /26 December 2026 \(Saturday\)/);
});

test('getHighlightKind prioritizes festivals, ekadashi, purnima, amavasya cleanly', () => {
  const grouped = groupPanchangByDate(MARATHI_PANCHANG_ENTRIES);
  assert.equal(getHighlightKind(grouped.get('2027-01-03') ?? []), 'ekadashi');
  assert.equal(getHighlightKind(grouped.get('2027-01-22') ?? []), 'purnima');
  assert.equal(getHighlightKind(grouped.get('2027-01-07') ?? []), 'amavasya');
  assert.equal(getHighlightKind(grouped.get('2027-01-25') ?? []), 'sankashti');
  assert.equal(getHighlightKind(grouped.get('2027-01-26') ?? []), 'holiday');
  assert.equal(getHighlightKind([]), null);
});

test('Panchang Darshika highlights booked paths and programs in red boxes and refreshes live', () => {
  const calendarSrc = fs.readFileSync(
    path.resolve('src/components/programs/TraditionalPanchangCalendar.tsx'),
    'utf8'
  );
  assert.match(calendarSrc, /const bookedEntriesByDate = useMemo/);
  assert.match(calendarSrc, /hasRedHighlightBox =/);
  assert.match(calendarSrc, /!isBookingAware &&\s*\(showBookedHighlight \|\| hasProgramOnCell\)/);
  assert.match(calendarSrc, /ring-2 ring-inset ring-\[#DC2626\]/);
  assert.match(calendarSrc, /border-2 border-\[#DC2626\] bg-\[#FEF2F2\]/);
  assert.match(calendarSrc, /dayBookedEntries\.slice\(0, 1\)\.map/);
  assert.match(calendarSrc, /border border-\[#DC2626\] bg-\[#FEE2E2\]/);

  const bookingServiceSrc = fs.readFileSync(
    path.resolve('src/services/pathBookingService.ts'),
    'utf8'
  );
  const emitCalls = bookingServiceSrc.match(/emitMandalEventsChanged\(\);/g) ?? [];
  assert.ok(emitCalls.length >= 4, `Expected >=4 emitMandalEventsChanged() calls, got ${emitCalls.length}`);
});

test('TraditionalPanchangCalendar animates month changes with 3D page flip, touch swipe, and reduced-motion support', () => {
  const calendarSrc = fs.readFileSync(
    path.resolve('src/components/programs/TraditionalPanchangCalendar.tsx'),
    'utf8'
  );
  assert.match(calendarSrc, /getFlipClassName\(slideDirRef\.current, 'calendar'\)/);
  assert.match(calendarSrc, /page-flip-stage/);
  assert.match(calendarSrc, /mandal-cal-title-next/);
  assert.match(calendarSrc, /mandal-cal-title-prev/);
  assert.match(calendarSrc, /onTouchStart=\{handleTouchStart\}/);
  assert.match(calendarSrc, /onTouchEnd=\{handleTouchEnd\}/);
  assert.match(calendarSrc, /key=\{`grid-\$\{viewYear\}-\$\{viewMonth\}`\}/);
  assert.match(calendarSrc, /key=\{`list-\$\{viewYear\}-\$\{viewMonth\}`\}/);

  const cssSrc = fs.readFileSync(path.resolve('src/index.css'), 'utf8');
  assert.match(cssSrc, /@keyframes cal-book-flip-next/);
  assert.match(cssSrc, /@keyframes cal-book-flip-prev/);
  assert.match(cssSrc, /prefers-reduced-motion: reduce[\s\S]*\.cal-flip-next/);
});

test('Single unified calendar handles Panchang, Programs, and both Path Booking types with zero duplicate calendars', () => {
  assert.equal(
    fs.existsSync(path.resolve('src/components/programs/ConnectedCalendarSwitcher.tsx')),
    false
  );
  assert.equal(
    fs.existsSync(path.resolve('src/components/programs/DevotionalBookingCalendar.tsx')),
    false
  );

  const programsSrc = fs.readFileSync(path.resolve('src/pages/Programs.tsx'), 'utf8');
  assert.doesNotMatch(programsSrc, /ConnectedCalendarSwitcher/);
  assert.match(programsSrc, /<EventCalendar/);
  assert.match(programsSrc, /legacyCalendar/);
  assert.doesNotMatch(programsSrc, /role="tab"[\s\S]{0,200}aria-selected=\{viewMode === 'booking'\}/);
  assert.match(programsSrc, /id="calendar-path-booking-footer"/);
  assert.ok(
    programsSrc.indexOf('id="calendar-path-booking-footer"') <
      programsSrc.indexOf('<EventCalendar'),
    'Path booking banner should render above the unified calendar'
  );
  assert.match(
    programsSrc,
    /उपलब्ध तारखेवर किंवा आपल्याला हव्या असलेल्या तारखेवर क्लिक करा/
  );

  const bookingPanelSrc = fs.readFileSync(
    path.resolve('src/components/programs/PathBookingPanel.tsx'),
    'utf8'
  );
  assert.doesNotMatch(bookingPanelSrc, /ConnectedCalendarSwitcher/);
  assert.doesNotMatch(bookingPanelSrc, /DevotionalBookingCalendar/);
  assert.match(bookingPanelSrc, /openUnifiedCalendar\('SATURDAY_MANDIR'\)/);
  assert.match(bookingPanelSrc, /openUnifiedCalendar\('OTHER_DAY'\)/);

  const eventCalSrc = fs.readFileSync(
    path.resolve('src/components/programs/EventCalendar.tsx'),
    'utf8'
  );
  assert.match(eventCalSrc, /parseCalendarYearMonth/);
  assert.match(eventCalSrc, /formatCalendarYearMonth/);
  assert.match(eventCalSrc, /<PathBookingFormModals/);
  assert.match(eventCalSrc, /onOpenBookingCalendar=/);

  const calSrc = fs.readFileSync(
    path.resolve('src/components/programs/TraditionalPanchangCalendar.tsx'),
    'utf8'
  );
  assert.match(calSrc, /isUnifiedBookingOpenCell/);
  assert.match(calSrc, /isGreenAvailableCell/);
  assert.match(calSrc, /ring-2 ring-inset ring-\[#16A34A\]/);
  assert.match(calSrc, /बुकिंग उपलब्ध नाही आहे/);
  assert.match(calSrc, /शनिवार मंदिर सुंदरकांड पाठ बुक झाला आहे/);
  assert.match(calSrc, /इतर दिवशीचा सुंदरकांड पाठ बुक झाला आहे/);
  assert.match(calSrc, /शनिवार मंदिर बुक/);
  assert.match(calSrc, /इतर दिवस बुक/);
});
