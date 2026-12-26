import React from 'react';
import { Check, Globe } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { APP_LANGUAGE_OPTIONS, type AppLanguage } from '../../utils/i18n';

interface LanguageSelectorProps {
  variant?: 'header' | 'settings';
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({ variant = 'header' }) => {
  const { language, setLanguage, strings } = useLanguage();

  if (variant === 'header') {
    return (
      <div
        data-no-translate
        className="inline-flex items-center gap-1 rounded-lg border border-gold-light/50 bg-maroon-dark/55 px-1.5 sm:px-2 py-1 sm:py-1.5 text-[#FFF9EC] shrink-0"
      >
        <Globe className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-gold-light shrink-0" aria-hidden="true" />
        <label htmlFor="header-language-select" className="sr-only">
          {strings.selectorAria}
        </label>
        <select
          id="header-language-select"
          value={language}
          onChange={(e) => setLanguage(e.target.value as AppLanguage)}
          aria-label={strings.selectorAria}
          className="bg-transparent text-xs sm:text-[13px] lg:text-sm font-medium text-[#FFF9EC] focus:outline-none cursor-pointer pr-0.5"
        >
          {APP_LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code} className="bg-white text-[#2C1810]">
              {opt.nativeLabel}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div data-no-translate className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label={strings.selectorAria}>
        {APP_LANGUAGE_OPTIONS.map((opt) => {
          const isSelected = language === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setLanguage(opt.code)}
              className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-left transition ${
                isSelected
                  ? 'border-maroon bg-maroon text-[#FFF9EC] shadow-sm'
                  : 'border-gold-light/80 bg-[#FFFDF8] text-[#2C1810] hover:border-gold hover:bg-cream'
              }`}
            >
              <div className="min-w-0">
                <p className="text-base font-bold leading-snug">{opt.nativeLabel}</p>
                <p
                  className={`text-xs mt-0.5 ${
                    isSelected ? 'text-[#F3E2B8]' : 'text-[#6B4E3B]'
                  }`}
                >
                  {opt.englishName}
                </p>
              </div>
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                  isSelected
                    ? 'border-gold-light bg-gold text-maroon-dark'
                    : 'border-gold-light/80 bg-white'
                }`}
                aria-hidden="true"
              >
                {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
              </span>
            </button>
          );
        })}
      </div>

      <p className="rounded-lg border border-gold-light/60 bg-cream/70 px-3.5 py-2.5 text-xs sm:text-sm text-[#5C4030]">
        {strings.savedNote} {strings.helpText}
      </p>
    </div>
  );
};
