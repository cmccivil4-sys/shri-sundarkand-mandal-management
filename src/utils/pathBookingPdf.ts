import type { AppLanguage } from './i18n';
import {
  PATH_BOOKING_STATUS_LABELS,
  PATH_BOOKING_TYPE_LABELS,
  PATH_VENUE_TYPE_LABELS,
  type PathBookingRequest,
  type PathBookingStatus,
  type PathBookingType,
} from './pathBooking';

export function canExportPathBookings(role?: string | null): boolean {
  return role === 'admin' || role === 'sub_admin';
}

export type PathBookingPdfColumnKey =
  | 'refId'
  | 'date'
  | 'time'
  | 'bookingType'
  | 'venueType'
  | 'familyName'
  | 'mobile'
  | 'address'
  | 'participantsCount'
  | 'status'
  | 'notes'
  | 'adminNote';

export type PathBookingPdfDatePreset =
  | 'ALL'
  | 'UPCOMING'
  | 'THIS_MONTH'
  | 'NEXT_MONTH'
  | 'CUSTOM';

export type PathBookingPdfSortOrder = 'date_asc' | 'date_desc' | 'status';

export type PathBookingPdfThemeKey = 'kumkum' | 'saffron' | 'sapphire' | 'jade';

export type PathBookingPdfOrientation = 'portrait' | 'landscape';

export interface PathBookingPdfColumnDef {
  key: PathBookingPdfColumnKey;
  label: Record<AppLanguage, string>;
  pdfHeader: string;
  weight: number;
  defaultSelected: boolean;
  align?: 'left' | 'center' | 'right';
}

export interface PathBookingPdfThemeDef {
  key: PathBookingPdfThemeKey;
  label: Record<AppLanguage, string>;
  primaryHex: string;
  primaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  tintRgb: [number, number, number];
  borderRgb: [number, number, number];
}

export interface PathBookingPdfOptions {
  reportTitle: string;
  reportSubtitle: string;
  bookingType: 'ALL' | PathBookingType;
  statuses: PathBookingStatus[];
  datePreset: PathBookingPdfDatePreset;
  dateFrom: string;
  dateTo: string;
  columns: PathBookingPdfColumnKey[];
  sortOrder: PathBookingPdfSortOrder;
  orientation: PathBookingPdfOrientation;
  theme: PathBookingPdfThemeKey;
  includeSummary: boolean;
  includeDisclaimer: boolean;
  includeFilterMeta: boolean;
}

export interface PathBookingPdfSummary {
  total: number;
  approved: number;
  pending: number;
  rescheduled: number;
  rejected: number;
  cancelled: number;
  saturdayCount: number;
  otherDayCount: number;
  totalParticipants: number;
}

export const ALL_PATH_BOOKING_STATUSES: PathBookingStatus[] = [
  'APPROVED',
  'PENDING',
  'RESCHEDULED',
  'REJECTED',
  'CANCELLED',
];

export const PATH_BOOKING_PDF_COLUMNS: PathBookingPdfColumnDef[] = [
  {
    key: 'refId',
    label: { mr: 'संदर्भ क्र.', hi: 'संदर्भ क्र.', en: 'Ref ID' },
    pdfHeader: 'संदर्भ क्र.',
    weight: 1.0,
    defaultSelected: false,
    align: 'center',
  },
  {
    key: 'date',
    label: { mr: 'तारीख', hi: 'तिथि', en: 'Date' },
    pdfHeader: 'तारीख',
    weight: 1.4,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'time',
    label: { mr: 'वेळ', hi: 'समय', en: 'Time' },
    pdfHeader: 'वेळ',
    weight: 1.4,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'bookingType',
    label: { mr: 'बुकिंग प्रकार', hi: 'बुकिंग प्रकार', en: 'Booking Type' },
    pdfHeader: 'प्रकार',
    weight: 1.6,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'venueType',
    label: { mr: 'ठिकाण प्रकार', hi: 'स्थान प्रकार', en: 'Venue Type' },
    pdfHeader: 'ठिकाण',
    weight: 1.2,
    defaultSelected: false,
    align: 'left',
  },
  {
    key: 'familyName',
    label: { mr: 'यजमान / कुटुंब', hi: 'यजमान / परिवार', en: 'Host / Family' },
    pdfHeader: 'यजमान / कुटुंब',
    weight: 2.0,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'mobile',
    label: { mr: 'मोबाईल', hi: 'मोबाइल', en: 'Mobile' },
    pdfHeader: 'मोबाईल',
    weight: 1.45,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'address',
    label: { mr: 'पत्ता', hi: 'पता', en: 'Address' },
    pdfHeader: 'पत्ता',
    weight: 2.3,
    defaultSelected: true,
    align: 'left',
  },
  {
    key: 'participantsCount',
    label: { mr: 'सहभागी संख्या', hi: 'प्रतिभागी संख्या', en: 'Participants' },
    pdfHeader: 'सहभागी',
    weight: 0.9,
    defaultSelected: true,
    align: 'center',
  },
  {
    key: 'status',
    label: { mr: 'स्थिती', hi: 'स्थिति', en: 'Status' },
    pdfHeader: 'स्थिती',
    weight: 1.2,
    defaultSelected: true,
    align: 'center',
  },
  {
    key: 'notes',
    label: { mr: 'अतिरिक्त टीप', hi: 'अतिरिक्त टिप्पणी', en: 'Notes' },
    pdfHeader: 'टीप',
    weight: 1.7,
    defaultSelected: false,
    align: 'left',
  },
  {
    key: 'adminNote',
    label: { mr: 'प्रशासक टीप', hi: 'प्रशासक टिप्पणी', en: 'Admin Note' },
    pdfHeader: 'प्रशासक टीप',
    weight: 1.6,
    defaultSelected: false,
    align: 'left',
  },
];

export const PATH_BOOKING_PDF_THEMES: Record<PathBookingPdfThemeKey, PathBookingPdfThemeDef> = {
  kumkum: {
    key: 'kumkum',
    label: { mr: 'राजसी कुंकू (मरून)', hi: 'राजसी कुमकुम (मैरून)', en: 'Royal Kumkum' },
    primaryHex: '#6E1E24',
    primaryRgb: [110, 30, 36],
    accentRgb: [186, 143, 56],
    tintRgb: [250, 245, 234],
    borderRgb: [228, 203, 142],
  },
  saffron: {
    key: 'saffron',
    label: { mr: 'भगवा केशरिया', hi: 'भगवा केसरिया', en: 'Burnished Saffron' },
    primaryHex: '#B85818',
    primaryRgb: [184, 88, 24],
    accentRgb: [201, 157, 62],
    tintRgb: [252, 244, 234],
    borderRgb: [232, 198, 162],
  },
  sapphire: {
    key: 'sapphire',
    label: { mr: 'नील मयूर (निळा)', hi: 'नील मयूर (नीला)', en: 'Royal Sapphire' },
    primaryHex: '#264672',
    primaryRgb: [38, 70, 114],
    accentRgb: [186, 143, 56],
    tintRgb: [240, 244, 250],
    borderRgb: [194, 210, 232],
  },
  jade: {
    key: 'jade',
    label: { mr: 'मंदिर पाचु (हिरवा)', hi: 'मंदिर पन्ना (हरा)', en: 'Temple Jade' },
    primaryHex: '#1D543D',
    primaryRgb: [29, 84, 61],
    accentRgb: [186, 143, 56],
    tintRgb: [238, 246, 242],
    borderRgb: [185, 216, 201],
  },
};

export const DEFAULT_PATH_BOOKING_PDF_COLUMNS: PathBookingPdfColumnKey[] =
  PATH_BOOKING_PDF_COLUMNS.filter((c) => c.defaultSelected).map((c) => c.key);

export const DEFAULT_PATH_BOOKING_PDF_OPTIONS: PathBookingPdfOptions = {
  reportTitle: 'सुंदरकांड पाठ बुकिंग यादी',
  reportSubtitle: 'श्री सुंदरकांड मंडळ, ऊर्जानगर',
  bookingType: 'ALL',
  statuses: ['APPROVED', 'PENDING', 'RESCHEDULED'],
  datePreset: 'UPCOMING',
  dateFrom: '',
  dateTo: '',
  columns: DEFAULT_PATH_BOOKING_PDF_COLUMNS,
  sortOrder: 'date_asc',
  orientation: 'landscape',
  theme: 'kumkum',
  includeSummary: true,
  includeDisclaimer: true,
  includeFilterMeta: true,
};

function parseDateKey(dateKey: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function lastDayOfMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function resolveDateRangeForPreset(
  preset: PathBookingPdfDatePreset,
  customFrom: string,
  customTo: string,
  todayKey: string
): { from: string | null; to: string | null } {
  if (preset === 'ALL') return { from: null, to: null };
  if (preset === 'UPCOMING') return { from: todayKey || null, to: null };

  const parsed = parseDateKey(todayKey);
  if (preset === 'THIS_MONTH' && parsed) {
    const endDay = lastDayOfMonth(parsed.y, parsed.m);
    return {
      from: `${parsed.y}-${pad2(parsed.m)}-01`,
      to: `${parsed.y}-${pad2(parsed.m)}-${pad2(endDay)}`,
    };
  }

  if (preset === 'NEXT_MONTH' && parsed) {
    const nextMonth = parsed.m === 12 ? 1 : parsed.m + 1;
    const nextYear = parsed.m === 12 ? parsed.y + 1 : parsed.y;
    const endDay = lastDayOfMonth(nextYear, nextMonth);
    return {
      from: `${nextYear}-${pad2(nextMonth)}-01`,
      to: `${nextYear}-${pad2(nextMonth)}-${pad2(endDay)}`,
    };
  }

  if (preset === 'CUSTOM') {
    const from = /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : null;
    const to = /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : null;
    if (from && to && from > to) {
      return { from: to, to: from };
    }
    return { from, to };
  }

  return { from: null, to: null };
}

const STATUS_SORT_RANK: Record<PathBookingStatus, number> = {
  APPROVED: 0,
  PENDING: 1,
  RESCHEDULED: 2,
  REJECTED: 3,
  CANCELLED: 4,
};

export function filterAndSortBookingsForPdf(
  bookings: ReadonlyArray<PathBookingRequest>,
  options: Pick<
    PathBookingPdfOptions,
    'bookingType' | 'statuses' | 'datePreset' | 'dateFrom' | 'dateTo' | 'sortOrder'
  >,
  todayKey: string
): PathBookingRequest[] {
  const statusSet = new Set(options.statuses);
  const { from, to } = resolveDateRangeForPreset(
    options.datePreset,
    options.dateFrom,
    options.dateTo,
    todayKey
  );

  const filtered = bookings.filter((b) => {
    if (options.bookingType !== 'ALL' && b.bookingType !== options.bookingType) return false;
    if (!statusSet.has(b.status)) return false;
    if (from && b.preferredDate < from) return false;
    if (to && b.preferredDate > to) return false;
    return true;
  });

  return filtered.sort((a, b) => {
    if (options.sortOrder === 'date_desc') {
      return (
        b.preferredDate.localeCompare(a.preferredDate) ||
        b.startTime.localeCompare(a.startTime) ||
        a.familyName.localeCompare(b.familyName)
      );
    }
    if (options.sortOrder === 'status') {
      return (
        STATUS_SORT_RANK[a.status] - STATUS_SORT_RANK[b.status] ||
        a.preferredDate.localeCompare(b.preferredDate) ||
        a.startTime.localeCompare(b.startTime)
      );
    }
    return (
      a.preferredDate.localeCompare(b.preferredDate) ||
      a.startTime.localeCompare(b.startTime) ||
      a.familyName.localeCompare(b.familyName)
    );
  });
}

export function computePathBookingPdfSummary(
  bookings: ReadonlyArray<PathBookingRequest>
): PathBookingPdfSummary {
  const summary: PathBookingPdfSummary = {
    total: bookings.length,
    approved: 0,
    pending: 0,
    rescheduled: 0,
    rejected: 0,
    cancelled: 0,
    saturdayCount: 0,
    otherDayCount: 0,
    totalParticipants: 0,
  };

  for (const b of bookings) {
    if (b.status === 'APPROVED') summary.approved += 1;
    else if (b.status === 'PENDING') summary.pending += 1;
    else if (b.status === 'RESCHEDULED') summary.rescheduled += 1;
    else if (b.status === 'REJECTED') summary.rejected += 1;
    else if (b.status === 'CANCELLED') summary.cancelled += 1;

    if (b.bookingType === 'SATURDAY_MANDIR') summary.saturdayCount += 1;
    else summary.otherDayCount += 1;

    const count = Number(b.participantsCount);
    if (Number.isFinite(count) && count > 0) summary.totalParticipants += count;
  }

  return summary;
}

export function getSelectedPdfColumns(
  selectedKeys: ReadonlyArray<PathBookingPdfColumnKey>
): PathBookingPdfColumnDef[] {
  const selected = new Set(selectedKeys);
  return PATH_BOOKING_PDF_COLUMNS.filter((col) => selected.has(col.key));
}

export function buildPathBookingPdfColumnWidths(
  columns: ReadonlyArray<PathBookingPdfColumnDef>,
  usableWidthMm: number
): number[] {
  if (columns.length === 0 || usableWidthMm <= 0) return [];
  const totalWeight = columns.reduce((sum, col) => sum + col.weight, 0);
  if (totalWeight <= 0) return columns.map(() => usableWidthMm / columns.length);

  const widths = columns.map((col) =>
    Math.round(((col.weight / totalWeight) * usableWidthMm) * 100) / 100
  );
  // Adjust the widest column slightly so the sum matches usableWidthMm exactly
  const currentSum = widths.reduce((sum, w) => sum + w, 0);
  const diff = Math.round((usableWidthMm - currentSum) * 100) / 100;
  let widestIdx = 0;
  for (let i = 1; i < widths.length; i += 1) {
    if (widths[i] > widths[widestIdx]) widestIdx = i;
  }
  widths[widestIdx] = Math.round((widths[widestIdx] + diff) * 100) / 100;
  return widths;
}

export function formatBookingCellValue(
  booking: PathBookingRequest,
  key: PathBookingPdfColumnKey
): string {
  switch (key) {
    case 'refId':
      return booking.id.slice(0, 8).toUpperCase();
    case 'date': {
      const p = parseDateKey(booking.preferredDate);
      return p ? `${pad2(p.d)}/${pad2(p.m)}/${p.y}` : booking.preferredDate;
    }
    case 'time':
      return `${booking.startTime} – ${booking.endTime}`;
    case 'bookingType':
      return booking.bookingType === 'SATURDAY_MANDIR' ? 'शनिवार मंदिर' : 'इतर दिवस';
    case 'venueType':
      return PATH_VENUE_TYPE_LABELS[booking.venueType] ?? booking.venueType;
    case 'familyName':
      return booking.familyName;
    case 'mobile':
      return booking.mobile;
    case 'address':
      return booking.address;
    case 'participantsCount':
      return String(booking.participantsCount ?? 0);
    case 'status':
      return PATH_BOOKING_STATUS_LABELS[booking.status] ?? booking.status;
    case 'notes':
      return booking.notes?.trim() || '—';
    case 'adminNote':
      return booking.adminNote?.trim() || '—';
  }
}

export function buildPathBookingPdfRows(
  bookings: ReadonlyArray<PathBookingRequest>,
  columns: ReadonlyArray<PathBookingPdfColumnDef>
): string[][] {
  return bookings.map((booking) =>
    columns.map((col) => formatBookingCellValue(booking, col.key))
  );
}

export function buildPathBookingPdfFileName(
  options: Pick<PathBookingPdfOptions, 'bookingType' | 'datePreset'>,
  todayKey: string
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(todayKey) ? todayKey : 'report';
  const typeSlug =
    options.bookingType === 'SATURDAY_MANDIR'
      ? 'saturday-mandir'
      : options.bookingType === 'OTHER_DAY'
      ? 'other-day'
      : 'all';
  const presetSlug = options.datePreset.toLowerCase().replace(/_/g, '-');
  return `path-bookings-${typeSlug}-${presetSlug}-${safeDate}.pdf`;
}

export function buildPathBookingPdfFilterSummary(
  options: Pick<
    PathBookingPdfOptions,
    'bookingType' | 'statuses' | 'datePreset' | 'dateFrom' | 'dateTo'
  >,
  todayKey: string
): string {
  const typeText =
    options.bookingType === 'ALL'
      ? 'सर्व प्रकार'
      : PATH_BOOKING_TYPE_LABELS[options.bookingType];

  const statusText =
    options.statuses.length === ALL_PATH_BOOKING_STATUSES.length
      ? 'सर्व स्थिती'
      : options.statuses.map((s) => PATH_BOOKING_STATUS_LABELS[s]).join(', ') || '—';

  const { from, to } = resolveDateRangeForPreset(
    options.datePreset,
    options.dateFrom,
    options.dateTo,
    todayKey
  );
  const dateText =
    from && to
      ? `${from} ते ${to}`
      : from
      ? `${from} पासून पुढे`
      : to
      ? `${to} पर्यंत`
      : 'सर्व तारखा';

  return `प्रकार: ${typeText}  |  स्थिती: ${statusText}  |  कालावधी: ${dateText}`;
}

export function getPathBookingPdfCopy(language: AppLanguage) {
  if (language === 'en') {
    return {
      buttonLabel: 'Export PDF',
      modalTitle: 'Customize Path Booking PDF Export',
      titleField: 'Report Title',
      subtitleField: 'Subtitle / Mandal Header',
      bookingTypeLabel: 'Booking Type',
      allTypes: 'All Types',
      satMandir: 'Saturday Mandir',
      otherDay: 'Other Day (Home/Venue)',
      statusLabel: 'Statuses to Include',
      dateRangeLabel: 'Date Range',
      presetAll: 'All Dates',
      presetUpcoming: 'Upcoming',
      presetThisMonth: 'This Month',
      presetNextMonth: 'Next Month',
      presetCustom: 'Custom Range',
      fromDate: 'From Date',
      toDate: 'To Date',
      columnsLabel: 'Columns to Include',
      selectAllCols: 'Select All',
      minCols: 'Essential Only',
      noColsWarning: 'Select at least 1 column to export.',
      sortLabel: 'Sort Order',
      sortDateAsc: 'Date (Oldest / Upcoming First)',
      sortDateDesc: 'Date (Newest First)',
      sortStatus: 'Status',
      layoutLabel: 'Page Orientation & Theme',
      portrait: 'Portrait',
      landscape: 'Landscape',
      optionsLabel: 'Header & Footer Options',
      includeSummary: 'Include Summary Counts Band',
      includeFilterMeta: 'Include Active Filter Summary',
      includeDisclaimer: 'Include Non-Financial Disclaimer Footer',
      previewHeading: 'Live Preview',
      matchingLabel: 'matching bookings',
      participantsLabel: 'participants',
      emptyPreview: 'No bookings match the selected filters.',
      resetLabel: 'Reset Defaults',
      cancelLabel: 'Cancel',
      downloadLabel: 'Download PDF',
      generatingLabel: 'Generating PDF…',
      unauthorizedError: 'Path Booking PDF export is only available to Admin and Co-Admin.',
    };
  }

  if (language === 'hi') {
    return {
      buttonLabel: 'PDF एक्सपोर्ट',
      modalTitle: 'पाठ बुकिंग कस्टम PDF एक्सपोर्ट',
      titleField: 'रिपोर्ट शीर्षक',
      subtitleField: 'उपशीर्षक / मंडल नाम',
      bookingTypeLabel: 'बुकिंग प्रकार',
      allTypes: 'सभी प्रकार',
      satMandir: 'शनिवार मंदिर',
      otherDay: 'अन्य दिन (घर/स्थान)',
      statusLabel: 'शामिल की जाने वाली स्थितियाँ',
      dateRangeLabel: 'तिथि सीमा',
      presetAll: 'सभी तिथियाँ',
      presetUpcoming: 'आगामी',
      presetThisMonth: 'यह महीना',
      presetNextMonth: 'अगला महीना',
      presetCustom: 'कस्टम अवधि',
      fromDate: 'प्रारंभ तिथि',
      toDate: 'अंतिम तिथि',
      columnsLabel: 'PDF में शामिल कॉलम',
      selectAllCols: 'सभी चुनें',
      minCols: 'केवल आवश्यक',
      noColsWarning: 'एक्सपोर्ट के लिए कम से कम 1 कॉलम चुनें।',
      sortLabel: 'क्रम (Sort Order)',
      sortDateAsc: 'तिथि (आगामी / पहले से)',
      sortDateDesc: 'तिथि (नवीनतम पहले)',
      sortStatus: 'स्थिति के अनुसार',
      layoutLabel: 'पेज दिशा और रंग थीम',
      portrait: 'पोर्ट्रेट (खड़ा)',
      landscape: 'लैंडस्केप (आड़ा)',
      optionsLabel: 'हेडर व फुटर विकल्प',
      includeSummary: 'सारांश संख्या पट्टी शामिल करें',
      includeFilterMeta: 'फ़िल्टर विवरण शामिल करें',
      includeDisclaimer: 'गैर-वित्तीय अस्वीकरण फुटर जोड़ें',
      previewHeading: 'लाइव पूर्वावलोकन',
      matchingLabel: 'बुकिंग मिलीं',
      participantsLabel: 'प्रतिभागी',
      emptyPreview: 'चुने गए फ़िल्टर के लिए कोई बुकिंग नहीं मिली।',
      resetLabel: 'रीसेट करें',
      cancelLabel: 'रद्द करें',
      downloadLabel: 'PDF डाउनलोड करें',
      generatingLabel: 'PDF बन रहा है…',
      unauthorizedError: 'पाठ बुकिंग PDF एक्सपोर्ट केवल Admin और Co-Admin के लिए उपलब्ध है।',
    };
  }

  return {
    buttonLabel: 'PDF एक्सपोर्ट',
    modalTitle: 'पाठ बुकिंग सानुकूलित PDF एक्सपोर्ट',
    titleField: 'अहवाल शीर्षक',
    subtitleField: 'उपशीर्षक / मंडळ नाव',
    bookingTypeLabel: 'बुकिंग प्रकार',
    allTypes: 'सर्व प्रकार',
    satMandir: 'शनिवार मंदिर',
    otherDay: 'इतर दिवस (घर/ठिकाण)',
    statusLabel: 'समाविष्ट करायची स्थिती',
    dateRangeLabel: 'तारीख कालावधी',
    presetAll: 'सर्व तारखा',
    presetUpcoming: 'आगामी पाठ',
    presetThisMonth: 'हा महिना',
    presetNextMonth: 'पुढील महिना',
    presetCustom: 'निवडक कालावधी',
    fromDate: 'पासून तारीख',
    toDate: 'पर्यंत तारीख',
    columnsLabel: 'PDF मधील कॉलम निवडा',
    selectAllCols: 'सर्व निवडा',
    minCols: 'फक्त आवश्यक',
    noColsWarning: 'PDF तयार करण्यासाठी किमान १ कॉलम निवडा.',
    sortLabel: 'क्रमवारी (Sort)',
    sortDateAsc: 'तारीख (आगामी आधी)',
    sortDateDesc: 'तारीख (नवीनतम आधी)',
    sortStatus: 'स्थितीनुसार',
    layoutLabel: 'पृष्ठ रचना व रंग थीम',
    portrait: 'उभे पान (Portrait)',
    landscape: 'आडवे पान (Landscape)',
    optionsLabel: 'हेडर व फूटर पर्याय',
    includeSummary: 'सारांश संख्या पट्टी दाखवा',
    includeFilterMeta: 'निवडलेल्या फिल्टरचा तपशील दाखवा',
    includeDisclaimer: 'गैर-आर्थिक सूचना फूटर जोडा',
    previewHeading: 'थेट पूर्वावलोकन (Preview)',
    matchingLabel: 'बुकिंग सापडल्या',
    participantsLabel: 'सहभागी',
    emptyPreview: 'निवडलेल्या फिल्टरनुसार कोणतीही बुकिंग उपलब्ध नाही.',
    resetLabel: 'मूळ पर्याय',
    cancelLabel: 'रद्द करा',
    downloadLabel: 'PDF डाउनलोड करा',
    generatingLabel: 'PDF तयार होत आहे…',
    unauthorizedError: 'पाठ बुकिंग PDF एक्सपोर्ट फक्त Admin आणि Co-Admin साठी उपलब्ध आहे.',
  };
}
