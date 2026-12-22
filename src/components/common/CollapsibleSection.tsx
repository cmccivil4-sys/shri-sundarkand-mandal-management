import React from 'react';
import { ChevronDown } from 'lucide-react';

interface CollapsibleSectionProps {
  id?: string;
  title: React.ReactNode;
  subtitle?: string;
  icon?: React.ReactNode;
  badge?: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  borderClassName?: string;
  headerHoverClassName?: string;
  children: React.ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({
  id,
  title,
  subtitle,
  icon,
  badge,
  isOpen,
  onToggle,
  borderClassName = 'border-gray-200',
  headerHoverClassName = 'hover:bg-gray-50',
  children,
}) => {
  const panelId = id ? `${id}-panel` : undefined;

  return (
    <section id={id} className={`rounded-xl border ${borderClassName} bg-white shadow-sm overflow-hidden`}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={panelId}
        className={`w-full flex items-center justify-between gap-3 sm:gap-4 p-4 sm:p-5 text-left transition ${headerHoverClassName}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[15.5px] sm:text-[17px] lg:text-[18px] font-semibold leading-snug text-gray-800 flex items-center gap-2">
              {icon}
              <span>{title}</span>
            </h3>
            {badge}
          </div>
          {subtitle && <p className="text-[12.5px] sm:text-[13.5px] lg:text-sm leading-relaxed text-gray-500 mt-0.5">{subtitle}</p>}
        </div>
        <ChevronDown
          className={`w-5 h-5 text-gray-500 shrink-0 transition-transform duration-200 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div id={panelId} className="border-t p-3.5 sm:p-5">
          {children}
        </div>
      )}
    </section>
  );
};
