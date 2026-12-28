import {
  MARATHI_AMANTA_MONTH_SPANS,
  toDevanagariDigits,
  type PanchangCategory,
  type PanchangEntry,
} from './marathiCalendar';
import type { UnifiedCalendarCategory } from './eventCalendarSync';

export type CalendarLanguage = 'mr' | 'en';
export type CalendarStyle = 'traditional' | 'modern';

export const CALENDAR_STYLE_STORAGE_KEY = 'mandal_calendar_style';
export const CALENDAR_LANG_STORAGE_KEY = 'mandal_calendar_lang';

export interface BilingualText {
  mr: string;
  en: string;
}

export const GREGORIAN_MONTHS: Record<CalendarLanguage, string[]> = {
  mr: [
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
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
};

export const WEEKDAYS_SHORT: Record<CalendarLanguage, string[]> = {
  mr: ['रवि', 'सोम', 'मंगळ', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

export const WEEKDAYS_FULL: Record<CalendarLanguage, string[]> = {
  mr: ['रविवार', 'सोमवार', 'मंगळवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
};

export const MARATHI_MONTH_EN_MAP: Record<string, string> = {
  Chaitra: 'Chaitra',
  Vaishakha: 'Vaishakha',
  Jyeshtha: 'Jyeshtha',
  Ashadha: 'Ashadha',
  Shravana: 'Shravana',
  Bhadrapada: 'Bhadrapada',
  Ashwin: 'Ashwin',
  Kartika: 'Kartika',
  Margashirsha: 'Margashirsha',
  Pausha: 'Pausha',
  Magha: 'Magha',
  Phalguna: 'Phalguna',
};

const MARATHI_MONTH_MR_BY_EN: Record<string, string> = {
  Chaitra: 'चैत्र',
  Vaishakha: 'वैशाख',
  Jyeshtha: 'ज्येष्ठ',
  Ashadha: 'आषाढ',
  Shravana: 'श्रावण',
  Bhadrapada: 'भाद्रपद',
  Ashwin: 'आश्विन',
  Kartika: 'कार्तिक',
  Margashirsha: 'मार्गशीर्ष',
  Pausha: 'पौष',
  Magha: 'माघ',
  Phalguna: 'फाल्गुन',
};

export const PAKSHA_LABELS: Record<'SHUKLA' | 'KRISHNA', BilingualText> = {
  SHUKLA: { mr: 'शुक्ल पक्ष', en: 'Shukla Paksha' },
  KRISHNA: { mr: 'कृष्ण पक्ष', en: 'Krishna Paksha' },
};

export const TITHI_NAMES: BilingualText[] = [
  { mr: 'प्रतिपदा', en: 'Pratipada' },
  { mr: 'द्वितीया', en: 'Dwitiya' },
  { mr: 'तृतीया', en: 'Tritiya' },
  { mr: 'चतुर्थी', en: 'Chaturthi' },
  { mr: 'पंचमी', en: 'Panchami' },
  { mr: 'षष्ठी', en: 'Shashthi' },
  { mr: 'सप्तमी', en: 'Saptami' },
  { mr: 'अष्टमी', en: 'Ashtami' },
  { mr: 'नवमी', en: 'Navami' },
  { mr: 'दशमी', en: 'Dashami' },
  { mr: 'एकादशी', en: 'Ekadashi' },
  { mr: 'द्वादशी', en: 'Dwadashi' },
  { mr: 'त्रयोदशी', en: 'Trayodashi' },
  { mr: 'चतुर्दशी', en: 'Chaturdashi' },
  { mr: 'पौर्णिमा', en: 'Purnima' },
  { mr: 'अमावस्या', en: 'Amavasya' },
];

export const TITHI_SHORT_MR: Record<string, string> = {
  प्रतिपदा: 'प्र.',
  द्वितीया: 'द्वि.',
  तृतीया: 'तृ.',
  चतुर्थी: 'च.',
  पंचमी: 'पं.',
  षष्ठी: 'ष.',
  सप्तमी: 'स.',
  अष्टमी: 'अ.',
  नवमी: 'न.',
  दशमी: 'द.',
  एकादशी: 'एकादशी',
  द्वादशी: 'द्वा.',
  त्रयोदशी: 'त्र.',
  चतुर्दशी: 'चतुर्द.',
  पौर्णिमा: 'पौर्णिमा',
  अमावस्या: 'अमावस्या',
};

export const NAKSHATRAS: BilingualText[] = [
  { mr: 'अश्विनी', en: 'Ashwini' },
  { mr: 'भरणी', en: 'Bharani' },
  { mr: 'कृत्तिका', en: 'Krittika' },
  { mr: 'रोहिणी', en: 'Rohini' },
  { mr: 'मृगशीर्ष', en: 'Mrigashirsha' },
  { mr: 'आर्द्रा', en: 'Ardra' },
  { mr: 'पुनर्वसु', en: 'Punarvasu' },
  { mr: 'पुष्य', en: 'Pushya' },
  { mr: 'आश्लेषा', en: 'Ashlesha' },
  { mr: 'मघा', en: 'Magha' },
  { mr: 'पूर्वा फाल्गुनी', en: 'Purva Phalguni' },
  { mr: 'उत्तरा फाल्गुनी', en: 'Uttara Phalguni' },
  { mr: 'हस्त', en: 'Hasta' },
  { mr: 'चित्रा', en: 'Chitra' },
  { mr: 'स्वाती', en: 'Swati' },
  { mr: 'विशाखा', en: 'Vishakha' },
  { mr: 'अनुराधा', en: 'Anuradha' },
  { mr: 'ज्येष्ठा', en: 'Jyeshtha' },
  { mr: 'मूळ', en: 'Mula' },
  { mr: 'पूर्वाषाढा', en: 'Purva Ashadha' },
  { mr: 'उत्तराषाढा', en: 'Uttara Ashadha' },
  { mr: 'श्रवण', en: 'Shravana' },
  { mr: 'धनिष्ठा', en: 'Dhanishtha' },
  { mr: 'शततारका', en: 'Shatabhisha' },
  { mr: 'पूर्वा भाद्रपदा', en: 'Purva Bhadrapada' },
  { mr: 'उत्तरा भाद्रपदा', en: 'Uttara Bhadrapada' },
  { mr: 'रेवती', en: 'Revati' },
];

export const PANCHANG_CATEGORY_LABELS: Record<PanchangCategory, BilingualText> = {
  festival: { mr: 'सण / उत्सव', en: 'Festival' },
  ekadashi: { mr: 'एकादशी', en: 'Ekadashi' },
  purnima: { mr: 'पौर्णिमा', en: 'Purnima' },
  amavasya: { mr: 'अमावस्या', en: 'Amavasya' },
  sankashti: { mr: 'संकष्टी चतुर्थी', en: 'Sankashti Chaturthi' },
  pradosh: { mr: 'प्रदोष व्रत', en: 'Pradosh Vrat' },
  vrat: { mr: 'व्रत / इतर', en: 'Vrat / Observance' },
  holiday: { mr: 'शासकीय सुट्टी', en: 'Public Holiday' },
};

export const UNIFIED_CATEGORY_LABELS: Record<UnifiedCalendarCategory, BilingualText> = {
  FESTIVAL: { mr: 'धार्मिक सण व उत्सव', en: 'Festivals' },
  PANCHANG: { mr: 'मराठी पंचांग व तिथी', en: 'Panchang & Tithi' },
  MANDAL_PROGRAM: { mr: 'मंडळाचे आगामी कार्यक्रम', en: 'Mandal Programs' },
  SUNDARKAND_PATH: { mr: 'सुंदरकांड पाठ कार्यक्रम', en: 'Sundarkand Path' },
  SPECIAL_RELIGIOUS: { mr: 'विशेष धार्मिक कार्यक्रम', en: 'Special Religious' },
  HOLIDAY: { mr: 'सार्वजनिक सुट्ट्या', en: 'Public Holidays' },
  IMPORTANT_DAY: { mr: 'विशेष महत्त्वाचे दिवस', en: 'Important Days' },
  BOOKING_SATURDAY: { mr: 'शनिवार मंदिर बुकिंग', en: 'Saturday Mandir Booking' },
  BOOKING_OTHER: { mr: 'इतर दिवशी पाठ बुकिंग', en: 'Other-Day Path Booking' },
};

/** Fallback English/Marathi mappings for Panchang titles that do not contain parenthetical English. */
const ENTRY_TITLE_EN_OVERRIDES: Record<string, string> = {
  'छत्रपती शिवाजी महाराज जयंती': 'Chhatrapati Shivaji Maharaj Jayanti',
  'डॉ. बाबासाहेब आंबेडकर जयंती': 'Dr. Babasaheb Ambedkar Jayanti',
  'महाराष्ट्र दिन / कामगार दिन': 'Maharashtra Day / Labour Day',
  'महात्मा गांधी जयंती': 'Mahatma Gandhi Jayanti',
  'सोमवती अमावस्या (तिथी प्रारंभ)': 'Somavati Amavasya (Tithi begins)',
  'ज्येष्ठ अमावस्या (तिथी प्रारंभ)': 'Jyeshtha Amavasya (Tithi begins)',
  'श्रावण पौर्णिमा (तिथी प्रारंभ)': 'Shravana Purnima (Tithi begins)',
  'देव दिवाळी / कार्तिक पौर्णिमा (१३–१४ नोव्हेंबर)': 'Dev Diwali / Kartika Purnima (13–14 Nov)',
  'पौष पौर्णिमा (११–१२ जानेवारी)': 'Pausha Purnima (11–12 Jan)',
  'वट पौर्णिमा (६–७ जून)': 'Vat Purnima (6–7 Jun)',
};

const ENTRY_SHORT_EN_OVERRIDES: Record<string, string> = {
  शिवजयंती: 'Shivaji Jayanti',
  'आंबेडकर जयंती': 'Ambedkar Jayanti',
  'महाराष्ट्र दिन': 'Maharashtra Day',
  'गांधी जयंती': 'Gandhi Jayanti',
  'स्वातंत्र्य दिन': 'Independence Day',
  'प्रजासत्ताक दिन': 'Republic Day',
  ख्रिसमस: 'Christmas',
  'मकर संक्रांत': 'Makar Sankranti',
  अमावस्या: 'Amavasya',
  पौर्णिमा: 'Purnima',
  'सोमवती अमावस्या': 'Somavati Amavasya',
  'मौनी अमावस्या': 'Mauni Amavasya',
  'पोळा अमावस्या': 'Pola Amavasya',
  'सर्वपित्री अमावस्या': 'Sarvapitri Amavasya',
  'दत्त जयंती': 'Datta Jayanti',
  'देव दिवाळी': 'Dev Diwali',
  'दिवाळी लक्ष्मीपूजन': 'Lakshmi Puja',
  'दिवाळी पाडवा': 'Diwali Padwa',
  भाऊबीज: 'Bhaubeej',
  गुढीपाडवा: 'Gudi Padwa',
  रामनवमी: 'Ram Navami',
  'हनुमान जयंती': 'Hanuman Jayanti',
  'गणेश चतुर्थी': 'Ganesh Chaturthi',
  दसरा: 'Dasara',
  महाशिवरात्री: 'Mahashivratri',
  'होलिका दहन': 'Holika Dahan',
  धूलिवंदन: 'Dhulivandan',
  'अक्षय्य तृतीया': 'Akshaya Tritiya',
  'बुद्ध पौर्णिमा': 'Buddha Purnima',
  'वट पौर्णिमा': 'Vat Purnima',
  गुरुपौर्णिमा: 'Guru Purnima',
  नागपंचमी: 'Nag Panchami',
  रक्षाबंधन: 'Raksha Bandhan',
  गोकुळाष्टमी: 'Gokulashtami',
  हरतालिका: 'Hartalika',
  घटस्थापना: 'Ghatasthapana',
  'कोजागिरी पौर्णिमा': 'Kojagiri Purnima',
  'तुलसी विवाह': 'Tulsi Vivah',
  'वसंत पंचमी': 'Vasant Panchami',
  'अनंत चतुर्दशी': 'Anant Chaturdashi',
};

const TITHI_EN_REPLACEMENTS: Array<[string, string]> = [
  ['मार्गशीर्ष', 'Margashirsha'],
  ['पौष', 'Pausha'],
  ['माघ', 'Magha'],
  ['फाल्गुन', 'Phalguna'],
  ['चैत्र', 'Chaitra'],
  ['वैशाख', 'Vaishakha'],
  ['ज्येष्ठ', 'Jyeshtha'],
  ['आषाढ', 'Ashadha'],
  ['श्रावण', 'Shravana'],
  ['भाद्रपद', 'Bhadrapada'],
  ['आश्विन', 'Ashwin'],
  ['कार्तिक', 'Kartika'],
  ['शुक्ल पक्ष', 'Shukla Paksha'],
  ['कृष्ण पक्ष', 'Krishna Paksha'],
  ['शुक्ल', 'Shukla'],
  ['कृष्ण', 'Krishna'],
  ['प्रतिपदा', 'Pratipada'],
  ['द्वितीया', 'Dwitiya'],
  ['तृतीया', 'Tritiya'],
  ['चतुर्थी', 'Chaturthi'],
  ['पंचमी', 'Panchami'],
  ['षष्ठी', 'Shashthi'],
  ['सप्तमी', 'Saptami'],
  ['अष्टमी', 'Ashtami'],
  ['नवमी', 'Navami'],
  ['दशमी', 'Dashami'],
  ['एकादशी', 'Ekadashi'],
  ['द्वादशी', 'Dwadashi'],
  ['त्रयोदशी', 'Trayodashi'],
  ['चतुर्दशी', 'Chaturdashi'],
  ['पौर्णिमा', 'Purnima'],
  ['अमावस्या', 'Amavasya'],
  ['मंगळवार', 'Tuesday'],
  ['बुधवार', 'Wednesday'],
  ['शनिवार', 'Saturday'],
  ['रविवार', 'Sunday'],
  ['सौर पर्व (सूर्य मकर राशीत प्रवेश)', 'Solar Festival (Makara Sankranti)'],
];

export function translateTithiText(raw: string, lang: CalendarLanguage): string {
  if (lang === 'mr') return raw;
  let out = raw;
  for (const [mr, en] of TITHI_EN_REPLACEMENTS) {
    out = out.split(mr).join(en);
  }
  return out;
}

export function getLocalizedPanchangTitle(entry: PanchangEntry, lang: CalendarLanguage): string {
  const match = entry.title.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (lang === 'mr') {
    return match ? match[1].trim() : entry.title;
  }
  if (ENTRY_TITLE_EN_OVERRIDES[entry.title]) return ENTRY_TITLE_EN_OVERRIDES[entry.title];
  if (match) {
    const inside = match[2].trim();
    if (/[A-Za-z]/.test(inside)) return inside;
  }
  return entry.title;
}

export function getLocalizedPanchangShortLabel(entry: PanchangEntry, lang: CalendarLanguage): string {
  if (lang === 'mr') return entry.shortLabel;
  if (ENTRY_SHORT_EN_OVERRIDES[entry.shortLabel]) return ENTRY_SHORT_EN_OVERRIDES[entry.shortLabel];
  const fullEn = getLocalizedPanchangTitle(entry, 'en');
  return fullEn.length > 22 ? `${fullEn.slice(0, 20)}…` : fullEn;
}

export function getLocalizedMarathiMonth(
  entryOrMonthEn: string,
  lang: CalendarLanguage
): string {
  const paren = entryOrMonthEn.match(/^([A-Za-z]+)\s*\((.+)\)$/);
  if (paren) {
    const en = paren[1].trim();
    const mr = paren[2].trim();
    return lang === 'mr' ? mr : en;
  }
  if (MARATHI_MONTH_MR_BY_EN[entryOrMonthEn]) {
    return lang === 'mr' ? MARATHI_MONTH_MR_BY_EN[entryOrMonthEn] : entryOrMonthEn;
  }
  return entryOrMonthEn;
}

export function formatCalendarDisplayDate(dateKey: string, lang: CalendarLanguage): string {
  const parts = dateKey.slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return dateKey;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const monthName = GREGORIAN_MONTHS[lang][m - 1] ?? '';
  const weekday = WEEKDAYS_FULL[lang][dt.getDay()] ?? '';
  if (lang === 'mr') {
    return `${toDevanagariDigits(d)} ${monthName} ${toDevanagariDigits(y)} (${weekday})`;
  }
  return `${d} ${monthName} ${y} (${weekday})`;
}

export function formatCalendarNumber(num: number | string, lang: CalendarLanguage): string {
  return lang === 'mr' ? toDevanagariDigits(num) : String(num);
}

export function getLocalizedCategoryLabel(category: PanchangCategory, lang: CalendarLanguage): string {
  return PANCHANG_CATEGORY_LABELS[category][lang];
}

export function getLocalizedUnifiedCategoryLabel(
  category: UnifiedCalendarCategory,
  lang: CalendarLanguage
): string {
  return UNIFIED_CATEGORY_LABELS[category][lang];
}

export interface DailyPanchangInfo {
  dateKey: string;
  marathiMonthMr: string;
  marathiMonthEn: string;
  paksha: 'SHUKLA' | 'KRISHNA';
  pakshaMr: string;
  pakshaEn: string;
  tithiMr: string;
  tithiEn: string;
  tithiShortMr: string;
  tithiShortEn: string;
  nakshatraMr: string;
  nakshatraEn: string;
  isVerifiedTithi: boolean;
  isEkadashi: boolean;
  isPurnima: boolean;
  isAmavasya: boolean;
  isSankashti: boolean;
  isPradosh: boolean;
  isFestival: boolean;
  isHoliday: boolean;
}

export type HighlightKind =
  | 'festival'
  | 'ekadashi'
  | 'purnima'
  | 'amavasya'
  | 'sankashti'
  | 'pradosh'
  | 'holiday'
  | null;

const DAY_MS = 86_400_000;

function parseUtcDate(dateKey: string): number {
  const [y, m, d] = dateKey.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function normalizeDeg(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

/**
 * Computes approximate sidereal lunar Nakshatra index (0..26) for 06:00 IST (00:30 UTC)
 * using mean lunar longitude + Lahiri ayanamsa offset from J2000.0.
 */
export function computeNakshatraIndex(dateKey: string): number {
  const utcMs = parseUtcDate(dateKey) + 30 * 60 * 1000; // 00:30 UTC = 06:00 IST (sunrise reference)
  const daysSinceJ2000 = (utcMs - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;

  // Tropical mean longitude of the Moon & major anomaly correction
  const meanLong = normalizeDeg(218.3164477 + 13.17639648 * daysSinceJ2000);
  const meanAnomaly = normalizeDeg(134.9633964 + 13.06499295 * daysSinceJ2000);
  const rad = (Math.PI / 180) * meanAnomaly;
  const moonTropical = normalizeDeg(
    meanLong + 6.288774 * Math.sin(rad) + 0.214 * Math.sin(2 * rad)
  );

  // Lahiri ayanamsa (~23.85° at J2000, precessing ~50.29"/year)
  const ayanamsa = 23.853 + (daysSinceJ2000 / 365.25) * (50.29 / 3600);
  const moonSidereal = normalizeDeg(moonTropical - ayanamsa);
  const idx = Math.floor(moonSidereal / (360 / 27));
  return Math.min(26, Math.max(0, idx));
}

/**
 * Computes approximate lunar tithi index (0..29) from solar-lunar elongation at 06:00 IST.
 * Used ONLY as fallback outside the verified `MARATHI_AMANTA_MONTH_SPANS` range.
 */
function computeFallbackTithiIndex(dateKey: string): number {
  const utcMs = parseUtcDate(dateKey) + 30 * 60 * 1000;
  const daysSinceJ2000 = (utcMs - Date.UTC(2000, 0, 1, 12, 0, 0)) / DAY_MS;
  const moonMean = normalizeDeg(218.3164477 + 13.17639648 * daysSinceJ2000);
  const sunMean = normalizeDeg(280.46646 + 0.98564736 * daysSinceJ2000);
  const moonAnom = ((134.9633964 + 13.06499295 * daysSinceJ2000) * Math.PI) / 180;
  const sunAnom = ((357.5291092 + 0.98560028 * daysSinceJ2000) * Math.PI) / 180;
  const moonLon = normalizeDeg(moonMean + 6.289 * Math.sin(moonAnom));
  const sunLon = normalizeDeg(sunMean + 1.915 * Math.sin(sunAnom));
  const elongation = normalizeDeg(moonLon - sunLon);
  return Math.min(29, Math.max(0, Math.floor(elongation / 12)));
}

function getTithiDisplayFromIndex(index0to29: number): {
  paksha: 'SHUKLA' | 'KRISHNA';
  tithi: BilingualText;
} {
  if (index0to29 < 15) {
    return { paksha: 'SHUKLA', tithi: TITHI_NAMES[index0to29] };
  }
  const krishnaIdx = index0to29 - 15;
  return {
    paksha: 'KRISHNA',
    tithi: krishnaIdx === 14 ? TITHI_NAMES[15] : TITHI_NAMES[krishnaIdx],
  };
}

/**
 * Returns complete daily Marathi Panchang info for any date:
 * - Prefers verified Amanta month span + verified `MARATHI_PANCHANG_ENTRIES` tithi data
 * - Smoothly fills every day in the month grid with Paksha, Tithi, and daily Nakshatra
 */
export function getDailyPanchangInfo(
  dateKey: string,
  entriesForDate: PanchangEntry[] = []
): DailyPanchangInfo {
  const cleanKey = dateKey.slice(0, 10);
  const dateMs = parseUtcDate(cleanKey);

  const isEkadashi = entriesForDate.some((e) => e.category === 'ekadashi');
  const isPurnima = entriesForDate.some((e) => e.category === 'purnima');
  const isAmavasya = entriesForDate.some((e) => e.category === 'amavasya');
  const isSankashti = entriesForDate.some((e) => e.category === 'sankashti');
  const isPradosh = entriesForDate.some((e) => e.category === 'pradosh');
  const isFestival = entriesForDate.some((e) => e.category === 'festival');
  const isHoliday = entriesForDate.some((e) => e.category === 'holiday');

  // 1. Anchor to verified Amanta month span when available
  const span = MARATHI_AMANTA_MONTH_SPANS.find(
    (s) => s.startDate <= cleanKey && cleanKey <= s.endDate
  );

  let marathiMonthMr = '';
  let marathiMonthEn = '';
  let tithiIndex = 0;

  if (span) {
    marathiMonthMr = span.marathiLabel;
    marathiMonthEn = MARATHI_MONTH_EN_MAP[span.month] ?? span.month;
    const startMs = parseUtcDate(span.startDate);
    const endMs = parseUtcDate(span.endDate);
    const totalDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
    const dayOffset = Math.max(0, Math.round((dateMs - startMs) / DAY_MS));
    tithiIndex = Math.min(29, Math.round((dayOffset / Math.max(1, totalDays - 1)) * 29));
  } else {
    tithiIndex = computeFallbackTithiIndex(cleanKey);
    const monthApprox = Number(cleanKey.slice(5, 7)) || 1;
    const fallbackOrder = [
      'Pausha',
      'Magha',
      'Phalguna',
      'Chaitra',
      'Vaishakha',
      'Jyeshtha',
      'Ashadha',
      'Shravana',
      'Bhadrapada',
      'Ashwin',
      'Kartika',
      'Margashirsha',
    ];
    const enKey = fallbackOrder[(monthApprox - 1) % 12];
    marathiMonthEn = enKey;
    marathiMonthMr = MARATHI_MONTH_MR_BY_EN[enKey] ?? enKey;
  }

  let { paksha, tithi } = getTithiDisplayFromIndex(tithiIndex);
  let isVerifiedTithi = false;

  // 2. Override with exact verified Panchang entry tithi when present on this date
  const verifiedEntry =
    entriesForDate.find((e) => e.category === 'purnima' || e.category === 'amavasya') ??
    entriesForDate.find((e) => e.category === 'ekadashi') ??
    entriesForDate.find((e) => e.category === 'sankashti') ??
    entriesForDate.find((e) => e.category === 'pradosh') ??
    entriesForDate.find((e) => Boolean(e.tithi && !e.tithi.includes('सौर पर्व')));

  if (verifiedEntry?.tithi) {
    isVerifiedTithi = true;
    if (verifiedEntry.tithi.includes('कृष्ण')) paksha = 'KRISHNA';
    else if (verifiedEntry.tithi.includes('शुक्ल')) paksha = 'SHUKLA';
    else if (verifiedEntry.category === 'purnima') paksha = 'SHUKLA';
    else if (verifiedEntry.category === 'amavasya') paksha = 'KRISHNA';

    const matchedTithi = TITHI_NAMES.find((t) => verifiedEntry.tithi?.includes(t.mr));
    if (matchedTithi) tithi = matchedTithi;
    else if (verifiedEntry.category === 'purnima') tithi = TITHI_NAMES[14];
    else if (verifiedEntry.category === 'amavasya') tithi = TITHI_NAMES[15];
  }

  const nakshatra = NAKSHATRAS[computeNakshatraIndex(cleanKey)];
  const tithiShortMr = TITHI_SHORT_MR[tithi.mr] ?? tithi.mr;
  const tithiShortEn =
    tithi.en.length > 9 && tithi.en !== 'Ekadashi' && tithi.en !== 'Amavasya'
      ? `${tithi.en.slice(0, 6)}.`
      : tithi.en;

  return {
    dateKey: cleanKey,
    marathiMonthMr,
    marathiMonthEn,
    paksha,
    pakshaMr: PAKSHA_LABELS[paksha].mr,
    pakshaEn: PAKSHA_LABELS[paksha].en,
    tithiMr: tithi.mr,
    tithiEn: tithi.en,
    tithiShortMr,
    tithiShortEn,
    nakshatraMr: nakshatra.mr,
    nakshatraEn: nakshatra.en,
    isVerifiedTithi,
    isEkadashi,
    isPurnima,
    isAmavasya,
    isSankashti,
    isPradosh,
    isFestival,
    isHoliday,
  };
}

export function getHighlightKind(entriesForDate: PanchangEntry[]): HighlightKind {
  if (entriesForDate.some((e) => e.category === 'festival')) return 'festival';
  if (entriesForDate.some((e) => e.category === 'ekadashi')) return 'ekadashi';
  if (entriesForDate.some((e) => e.category === 'purnima')) return 'purnima';
  if (entriesForDate.some((e) => e.category === 'amavasya')) return 'amavasya';
  if (entriesForDate.some((e) => e.category === 'sankashti')) return 'sankashti';
  if (entriesForDate.some((e) => e.category === 'pradosh')) return 'pradosh';
  if (entriesForDate.some((e) => e.category === 'holiday')) return 'holiday';
  return null;
}

export interface CalendarUiStrings {
  traditionalLabel: string;
  modernLabel: string;
  langToggleLabel: string;
  today: string;
  prevMonth: string;
  nextMonth: string;
  searchPlaceholder: string;
  allFilter: string;
  downloadPdf: string;
  downloadingPdf: string;
  listView: string;
  gridView: string;
  tithiLabel: string;
  nakshatraLabel: string;
  pakshaLabel: string;
  marathiMonthLabel: string;
  moonriseLabel: string;
  approxNote: string;
  verifiedBadge: string;
  festivalsHeading: string;
  programsHeading: string;
  bookingHeading: string;
  existingBookingsHeading: string;
  bookingInstruction: string;
  saturdayBookingHeading: string;
  otherDayBookingHeading: string;
  saturdayRule: string;
  otherDayRule: string;
  availableLabel: string;
  bookedLabel: string;
  closedLabel: string;
  bookNowSaturday: string;
  bookNowOther: string;
  bookedSlotsLabel: string;
  closedBookingReasonPast: string;
  closedBookingReasonBooked: string;
  closedBookingReasonOnlySat: string;
  closedBookingReasonNoSat: string;
  share: string;
  fullDetails: string;
  close: string;
  noEntries: string;
  noDayEvents: string;
  locationLabel: string;
  timeLabel: string;
  legendFestival: string;
  legendEkadashi: string;
  legendPurnima: string;
  legendAmavasya: string;
  legendProgram: string;
  legendBooked: string;
  legendAvailable: string;
  legendAvailableSat: string;
  legendClosed: string;
  titleHeader: string;
  shriLabel: string;
  emptyList: string;
  copiedNotice: string;
  pdfReadyNotice: string;
  pdfErrorNotice: string;
  upcomingInMonth: string;
  ekadashiBadge: string;
  purnimaBadge: string;
  amavasyaBadge: string;
  sankashtiBadge: string;
  pradoshBadge: string;
}

export const CALENDAR_UI_STRINGS: Record<CalendarLanguage, CalendarUiStrings> = {
  mr: {
    traditionalLabel: 'पंचांग दिनदर्शिका',
    modernLabel: 'आधुनिक दिनदर्शिका',
    langToggleLabel: 'English',
    today: 'आज',
    prevMonth: 'मागील महिना',
    nextMonth: 'पुढील महिना',
    searchPlaceholder: 'कार्यक्रम, तिथी, नक्षत्र किंवा नाव शोधा…',
    allFilter: 'सर्व',
    downloadPdf: 'PDF डाउनलोड',
    downloadingPdf: 'तयार होत आहे…',
    listView: 'यादी',
    gridView: 'महिना',
    tithiLabel: 'तिथी',
    nakshatraLabel: 'नक्षत्र',
    pakshaLabel: 'पक्ष',
    marathiMonthLabel: 'मराठी महिना',
    moonriseLabel: 'चंद्रोदय',
    approxNote:
      'नोंद: प्रमुख तिथी व उत्सव प्रमाणित आहेत; इतर दिवसांची तिथी व नक्षत्र चंद्रपूर स्थानिक वेळेनुसार अंदाजित आहेत.',
    verifiedBadge: 'प्रमाणित पंचांग',
    festivalsHeading: 'या तारखेचा धार्मिक उत्सव / तिथी',
    programsHeading: 'मंडळाचे आगामी कार्यक्रम',
    bookingHeading: 'पाठ बुकिंग उपलब्धता',
    existingBookingsHeading: 'या तारखेची बुकिंग माहिती',
    bookingInstruction: 'बुकिंग करण्यासाठी उपलब्ध तारखेवर क्लिक करा.',
    saturdayBookingHeading: 'शनिवार मंदिर सुंदरकांड बुकिंग',
    otherDayBookingHeading: 'इतर दिवशी पाठ बुकिंग',
    saturdayRule: 'शनिवार · मंदिर पाठ दिवस',
    otherDayRule: 'रविवार ते शुक्रवार · घरी / इतर ठिकाण पाठ',
    availableLabel: 'उपलब्ध',
    bookedLabel: 'बुक',
    closedLabel: 'बंद',
    bookNowSaturday: 'शनिवार मंदिर सुंदरकांड बुकिंग',
    bookNowOther: 'इतर दिवशी पाठ बुकिंग',
    bookedSlotsLabel: 'आधीच बुक झालेले वेळ स्लॉट:',
    closedBookingReasonPast: 'मागील किंवा आजच्या तारखेसाठी बुकिंग उपलब्ध नाही.',
    closedBookingReasonBooked: 'ही तारीख आधीच बुक झालेली आहे. कृपया दुसरी उपलब्ध तारीख निवडा.',
    closedBookingReasonOnlySat: 'शनिवार मंदिर सुंदरकांड बुकिंग फक्त शनिवारसाठी उपलब्ध आहे.',
    closedBookingReasonNoSat: 'शनिवारसाठी कृपया "शनिवार मंदिर बुकिंग" निवडा.',
    share: 'शेअर करा',
    fullDetails: 'पूर्ण तपशील',
    close: 'बंद करा',
    noEntries: 'या तारखेसाठी कोणताही कार्यक्रम किंवा धार्मिक उत्सव नोंदलेला नाही.',
    noDayEvents: 'या तारखेसाठी कोणताही कार्यक्रम नाही.',
    locationLabel: 'ठिकाण',
    timeLabel: 'वेळ',
    legendFestival: 'उत्सव',
    legendEkadashi: 'एकादशी',
    legendPurnima: 'पौर्णिमा',
    legendAmavasya: 'अमावस्या',
    legendProgram: 'मंडळाचे आगामी कार्यक्रम',
    legendBooked: 'बुक झालेली तारीख',
    legendAvailable: 'उपलब्ध तारीख (बुकिंगसाठी खुली)',
    legendAvailableSat: 'उपलब्ध शनिवार',
    legendClosed: 'बंद / मागील तारीख',
    titleHeader: 'पंचांग दिनदर्शिका',
    shriLabel: '॥ श्री गणेशाय नमः ॥',
    emptyList: 'निवडलेल्या महिन्यात व शोध अटींनुसार कोणतीही नोंद आढळली नाही.',
    copiedNotice: 'कार्यक्रमाचा तपशील कॉपी झाला!',
    pdfReadyNotice: 'कॅलेंडर PDF यशस्वीरीत्या डाउनलोड झाले!',
    pdfErrorNotice: 'PDF तयार करताना अडचण आली.',
    upcomingInMonth: 'या महिन्यातील प्रमुख नोंदी',
    ekadashiBadge: 'एकादशी',
    purnimaBadge: 'पौर्णिमा',
    amavasyaBadge: 'अमावस्या',
    sankashtiBadge: 'संकष्टी',
    pradoshBadge: 'प्रदोष',
  },
  en: {
    traditionalLabel: 'Panchang Dindarshika',
    modernLabel: 'Modern Calendar',
    langToggleLabel: 'मराठी',
    today: 'Today',
    prevMonth: 'Previous month',
    nextMonth: 'Next month',
    searchPlaceholder: 'Search program, Tithi, Nakshatra or name…',
    allFilter: 'All',
    downloadPdf: 'Download PDF',
    downloadingPdf: 'Preparing…',
    listView: 'List',
    gridView: 'Month',
    tithiLabel: 'Tithi',
    nakshatraLabel: 'Nakshatra',
    pakshaLabel: 'Paksha',
    marathiMonthLabel: 'Marathi Month',
    moonriseLabel: 'Moonrise',
    approxNote:
      'Note: Major Tithis and festivals are verified; other daily Tithi and Nakshatra values are approximate for Chandrapur (IST).',
    verifiedBadge: 'Verified Panchang',
    festivalsHeading: 'Religious Festival / Tithi on This Date',
    programsHeading: 'Mandal Programs',
    bookingHeading: 'Path Booking Availability',
    existingBookingsHeading: 'Existing Bookings on This Date',
    bookingInstruction: 'Click an available date to start your booking.',
    saturdayBookingHeading: 'Saturday Mandir Sundarkand Booking',
    otherDayBookingHeading: 'Other-Day Path Booking',
    saturdayRule: 'Saturday · Temple Path Day',
    otherDayRule: 'Sunday – Friday · Home / Other Venue Path',
    availableLabel: 'Available',
    bookedLabel: 'Booked',
    closedLabel: 'Closed',
    bookNowSaturday: 'Saturday Mandir Sundarkand Booking',
    bookNowOther: 'Other-Day Path Booking',
    bookedSlotsLabel: 'Already Booked Time Slots:',
    closedBookingReasonPast: 'Booking is not available for past dates or today.',
    closedBookingReasonBooked: 'This date is already booked. Please select another available date.',
    closedBookingReasonOnlySat: 'Saturday Mandir Sundarkand Booking is available only on Saturdays.',
    closedBookingReasonNoSat: 'For Saturdays, please choose Saturday Mandir Booking.',
    share: 'Share',
    fullDetails: 'Full Details',
    close: 'Close',
    noEntries: 'No festival or Mandal program recorded for this date.',
    noDayEvents: 'No events scheduled for this date.',
    locationLabel: 'Location',
    timeLabel: 'Time',
    legendFestival: 'Festival',
    legendEkadashi: 'Ekadashi',
    legendPurnima: 'Purnima',
    legendAmavasya: 'Amavasya',
    legendProgram: 'Upcoming Programs',
    legendBooked: 'Already Booked',
    legendAvailable: 'Available Date (Open for Booking)',
    legendAvailableSat: 'Open Saturday',
    legendClosed: 'Closed / Past Date',
    titleHeader: 'Panchang Dindarshika',
    shriLabel: '|| Shri Ganeshaya Namah ||',
    emptyList: 'No entries found for the selected month and filters.',
    copiedNotice: 'Program details copied to clipboard!',
    pdfReadyNotice: 'Calendar PDF downloaded successfully!',
    pdfErrorNotice: 'Could not generate calendar PDF.',
    upcomingInMonth: 'Key Highlights This Month',
    ekadashiBadge: 'Ekadashi',
    purnimaBadge: 'Purnima',
    amavasyaBadge: 'Amavasya',
    sankashtiBadge: 'Sankashti',
    pradoshBadge: 'Pradosh',
  },
};

export function parseCalendarYearMonth(
  raw: string | null,
  fallback: Date
): { year: number; month: number } {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) {
    const [yStr, mStr] = raw.split('-');
    const year = Number(yStr);
    const month = Number(mStr) - 1;
    if (Number.isInteger(year) && year >= 2020 && year <= 2035 && month >= 0 && month <= 11) {
      return { year, month };
    }
  }
  return { year: fallback.getFullYear(), month: fallback.getMonth() };
}

export function formatCalendarYearMonth(year: number, month: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

