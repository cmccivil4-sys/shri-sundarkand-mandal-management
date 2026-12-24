import React, { useMemo } from 'react';
import { Cake, Info } from 'lucide-react';
import type { Member } from '../../types/Transaction';
import { formatBirthdayDayMonth, getUpcomingBirthdays } from '../../utils/birthdays';

interface BirthdayListPanelProps {
  members: Member[];
}

export const BirthdayListPanel: React.FC<BirthdayListPanelProps> = ({ members }) => {
  const upcoming = useMemo(() => getUpcomingBirthdays(members), [members]);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        <p className="leading-relaxed">
          सध्याच्या डेटाबेस रचनेत वाढदिवस तारीख (<code>birth_date</code>) फील्ड उपलब्ध नाही. Backend मध्ये हे फील्ड जोडल्यानंतर येथे आगामी वाढदिवसांची यादी आपोआप दिसेल.
        </p>
      </div>

      {upcoming.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-center">
          <Cake className="mx-auto h-8 w-8 text-stone-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-medium text-stone-700">
            सध्या कोणत्याही सभासदाची जन्म तारीख नोंदवलेली नाही.
          </p>
          <p className="mt-1 text-xs text-stone-500">
            सभासद निर्देशिकेमध्ये जन्म तारीख उपलब्ध होताच आजचे आणि आगामी वाढदिवस येथे क्रमवार दिसतील.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {upcoming.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-3.5 shadow-sm ${
                item.isToday
                  ? 'border-amber-300 bg-amber-50/60'
                  : 'border-stone-200 bg-white'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 truncate">{item.name}</p>
                  {item.role && <p className="text-xs text-gray-500">{item.role}</p>}
                </div>
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                    item.isToday
                      ? 'bg-amber-600 text-white'
                      : 'bg-cream border border-gold-light text-maroon'
                  }`}
                >
                  {item.isToday ? 'आज!' : `${item.daysUntil} दिवसांनी`}
                </span>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-sm font-medium text-maroon">
                <Cake className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
                <span>{formatBirthdayDayMonth(item.month, item.day)}</span>
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
