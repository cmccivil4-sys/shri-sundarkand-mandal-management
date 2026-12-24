export interface MemberWithBirthdayLike {
  id: string;
  name: string;
  role?: string;
  phone?: string;
  active: boolean;
  birthDate?: string; // Optional YYYY-MM-DD (pending backend contract)
}

export interface UpcomingBirthdayItem {
  id: string;
  name: string;
  role?: string;
  phone?: string;
  month: number; // 1-12
  day: number; // 1-31
  daysUntil: number;
  isToday: boolean;
}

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

export function formatBirthdayDayMonth(month: number, day: number): string {
  const name = MONTH_NAMES_MR[month - 1];
  return name ? `${day} ${name}` : `${day}/${month}`;
}

export function parseBirthMonthDay(
  birthDate?: string
): { month: number; day: number } | null {
  if (!birthDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate.trim());
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { month, day };
}

export function getUpcomingBirthdays(
  members: MemberWithBirthdayLike[],
  referenceDate: Date = new Date()
): UpcomingBirthdayItem[] {
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate()
  );

  const items: UpcomingBirthdayItem[] = [];
  for (const m of members) {
    if (!m.active) continue;
    const md = parseBirthMonthDay(m.birthDate);
    if (!md) continue;

    let nextBirthday = new Date(today.getFullYear(), md.month - 1, md.day);
    if (nextBirthday.getTime() < today.getTime()) {
      nextBirthday = new Date(today.getFullYear() + 1, md.month - 1, md.day);
    }
    const diffMs = nextBirthday.getTime() - today.getTime();
    const daysUntil = Math.round(diffMs / (1000 * 60 * 60 * 24));
    items.push({
      id: m.id,
      name: m.name,
      role: m.role,
      phone: m.phone,
      month: md.month,
      day: md.day,
      daysUntil,
      isToday: daysUntil === 0,
    });
  }

  return items.sort((a, b) => a.daysUntil - b.daysUntil || a.name.localeCompare(b.name));
}
