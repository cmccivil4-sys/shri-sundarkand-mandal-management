import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface SectionPageTabItem<K extends string = string> {
  key: K;
  label: string;
  count?: number;
}

interface SectionPageFrameProps<K extends string> {
  id?: string;
  parentLabel: string;
  activeKey: K;
  activeLabel: string;
  activeSubtitle?: string;
  activeCount?: number;
  activeIcon?: React.ReactNode;
  tabs: ReadonlyArray<SectionPageTabItem<K>>;
  onBack: () => void;
  onSelectTab: (key: K) => void;
  borderClassName?: string;
  bgClassName?: string;
  countClassName?: string;
  children: React.ReactNode;
}

/**
 * Shared dedicated sub-page frame matching the कार्यक्रम व्यवस्थापन experience:
 * back button, breadcrumbs, quick section switcher tabs, header, and full-width body.
 */
export function SectionPageFrame<K extends string>({
  id,
  parentLabel,
  activeKey,
  activeLabel,
  activeSubtitle,
  activeCount,
  activeIcon,
  tabs,
  onBack,
  onSelectTab,
  borderClassName = 'border-gold-light',
  bgClassName = 'bg-white',
  countClassName = 'text-amber-800',
  children,
}: SectionPageFrameProps<K>) {
  const tabListRef = useRef<HTMLDivElement>(null);
  const activeTabRef = useRef<HTMLButtonElement>(null);
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });

  useLayoutEffect(() => {
    const container = tabListRef.current;
    const activeTab = activeTabRef.current;
    if (!container || !activeTab) return;
    const updateIndicator = () => setIndicator({ left: activeTab.offsetLeft, width: activeTab.offsetWidth });
    updateIndicator();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateIndicator) : null;
    observer?.observe(container);
    observer?.observe(activeTab);
    window.addEventListener('resize', updateIndicator);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateIndicator);
    };
  }, [activeKey, tabs]);

  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className={`mandal-motion-card space-y-5 rounded-xl border ${borderClassName} ${bgClassName} p-4 shadow-sm sm:p-6`}
    >
      <div className="flex flex-col gap-3 border-b border-stone-200/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D8C39A] bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>मागे जा</span>
          </button>
          <nav aria-label="Breadcrumb" className="min-w-0 text-xs text-stone-500">
            <span className="truncate">{parentLabel}</span>
            <span className="mx-1.5 text-stone-400">/</span>
            <span className="font-medium text-maroon">{activeLabel}</span>
          </nav>
        </div>

        {tabs.length > 1 && (
          <div
            ref={tabListRef}
            className="relative inline-flex max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-lg border border-gold-light bg-white p-0.5"
            role="navigation"
            aria-label={`${parentLabel} विभाग`}
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0.5 top-0.5 rounded-md bg-maroon transition-[transform,width] duration-300 ease-out"
              style={{ width: indicator.width, transform: `translateX(${indicator.left}px)` }}
            />
            {tabs.map((tab) => {
              const isActive = tab.key === activeKey;
              return (
                <button
                  key={tab.key}
                  ref={isActive ? activeTabRef : undefined}
                  type="button"
                  onClick={() => onSelectTab(tab.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative z-10 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isActive ? 'text-[#FFF9EC]' : 'text-stone-700 hover:bg-cream-deep'
                  }`}
                >
                  {tab.count !== undefined ? `${tab.label} (${tab.count})` : tab.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <h3
          id={id ? `${id}-heading` : undefined}
          className="flex flex-wrap items-center gap-2 page-title text-maroon"
        >
          {activeIcon}
          <span>{activeLabel}</span>
          {activeCount !== undefined && (
            <span className={`text-base font-semibold tabular-nums ${countClassName}`}>
              ({activeCount})
            </span>
          )}
        </h3>
        {activeSubtitle && (
          <p className="mt-1 body-copy text-stone-600">{activeSubtitle}</p>
        )}
      </div>

      {children}
    </section>
  );
}

interface SectionOverviewCardProps {
  id?: string;
  title: string;
  subtitle?: string;
  count?: number;
  icon?: React.ReactNode;
  actionLabel?: string;
  borderClassName?: string;
  bgClassName?: string;
  countClassName?: string;
  iconBoxClassName?: string;
  onClick: () => void;
}

/** Collapsed clickable section card that opens a dedicated sub-page view. */
export const SectionOverviewCard: React.FC<SectionOverviewCardProps> = ({
  id,
  title,
  subtitle,
  count,
  icon,
  actionLabel = 'स्वतंत्र पानावर उघडा',
  borderClassName = 'border-gold-light',
  bgClassName = 'bg-white hover:bg-[#FFFCF5]',
  countClassName = 'text-stone-600',
  iconBoxClassName = 'border-gold-light/80 bg-cream/70 text-maroon',
  onClick,
}) => (
  <button
    id={id}
    type="button"
    onClick={onClick}
    className={`mandal-motion-card mandal-enter group flex w-full items-center justify-between gap-3 rounded-xl border ${borderClassName} ${bgClassName} px-4 py-4 text-left shadow-sm transition hover:shadow-md sm:px-5`}
  >
    <div className="flex min-w-0 items-center gap-3">
      {icon && (
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${iconBoxClassName}`}
        >
          {icon}
        </div>
      )}
      <div className="min-w-0">
        <h3 className="section-title text-maroon break-words">
          {title}
          {count !== undefined && (
            <span className={`ml-1.5 text-[13.5px] font-semibold tabular-nums sm:text-sm ${countClassName}`}>
              ({count})
            </span>
          )}
        </h3>
        {subtitle && (
          <p className="mt-0.5 meta-text text-stone-600">{subtitle}</p>
        )}
      </div>
    </div>

    <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-stone-700">
      <span className="hidden sm:inline">{actionLabel}</span>
      <ChevronRight
        className="h-5 w-5 transition-transform group-hover:translate-x-0.5"
        aria-hidden="true"
      />
    </div>
  </button>
);
