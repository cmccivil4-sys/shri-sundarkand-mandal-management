import React from 'react';
import { CheckCircle2, Moon, Sun } from 'lucide-react';
import { useTheme } from '../../contexts/ThemeContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getThemeCopy, type AppTheme } from '../../utils/theme';

export const ThemeSettingsSection: React.FC = () => {
  const { theme, setTheme } = useTheme();
  const { language } = useLanguage();
  const copy = getThemeCopy(language);

  const options: Array<{
    id: AppTheme;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    previewBg: string;
    previewBorder: string;
    previewHeading: string;
    previewText: string;
  }> = [
    {
      id: 'light',
      label: copy.lightLabel,
      subtitle: copy.lightSubtitle,
      icon: <Sun className="h-5 w-5 text-amber-700" aria-hidden="true" />,
      previewBg: 'bg-[#FFFDF8]',
      previewBorder: 'border-[#DFCFAF]',
      previewHeading: 'text-[#6B1D1D]',
      previewText: 'text-[#2C1810]',
    },
    {
      id: 'dark',
      label: copy.darkLabel,
      subtitle: copy.darkSubtitle,
      icon: <Moon className="h-5 w-5 text-[#F4CC6A]" aria-hidden="true" />,
      previewBg: 'bg-[#14100D]',
      previewBorder: 'border-[#524236]',
      previewHeading: 'text-[#F4CC6A]',
      previewText: 'text-[#FAF3E6]',
    },
  ];

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <p className="text-sm leading-relaxed text-[#6B4F39]">{copy.sectionSubtitle}</p>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2" role="radiogroup" aria-label={copy.sectionTitle}>
        {options.map((opt) => {
          const selected = theme === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              data-testid={`theme-option-${opt.id}`}
              onClick={() => setTheme(opt.id)}
              className={`group flex flex-col gap-3 rounded-2xl border-2 p-4 text-left transition ${
                selected
                  ? 'border-maroon bg-cream/70 shadow-sm'
                  : 'border-[#E6DCCB] bg-white hover:border-maroon/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
                      opt.id === 'dark'
                        ? 'border-[#524236] bg-[#1D1714]'
                        : 'border-[#E8D5B0] bg-[#FFF8E6]'
                    }`}
                  >
                    {opt.icon}
                  </span>
                  <span className="text-sm font-bold text-[#241914] sm:text-base">{opt.label}</span>
                </div>
                {selected && (
                  <CheckCircle2
                    className="h-5 w-5 shrink-0 text-emerald-700"
                    aria-label={copy.activeBadge}
                  />
                )}
              </div>

              <p className="text-xs leading-relaxed text-[#6B4F39]">{opt.subtitle}</p>

              {/* Live devotional reading contrast sample */}
              <div
                data-no-theme-override="true"
                className={`w-full rounded-xl border p-3 ${opt.previewBg} ${opt.previewBorder}`}
              >
                <p className={`text-[11px] font-bold tracking-wide ${opt.previewHeading}`}>
                  {copy.previewVerseHeading}
                </p>
                <p className={`mt-1 text-sm font-medium leading-relaxed ${opt.previewText}`}>
                  {copy.previewVerseBody}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
