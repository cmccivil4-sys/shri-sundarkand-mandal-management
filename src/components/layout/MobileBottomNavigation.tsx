import React from 'react';
import { NavLink } from 'react-router-dom';
import { BookOpen, CalendarDays, Home, Music2, Wallet } from 'lucide-react';
import { useMandalRole } from '../../hooks/useMandalRole';
import { useLanguage } from '../../contexts/LanguageContext';
import { canAccessV2Tab, type V2TabKey } from '../../utils/rolePermissions';
import { TAB_LABELS } from '../../utils/i18n';

const MOBILE_TABS: Array<{ key: V2TabKey; icon: React.ReactNode; shortLabel: string }> = [
  { key: 'dashboard', icon: <Home size={20} strokeWidth={2.1} />, shortLabel: 'Home' },
  { key: 'transactions', icon: <Wallet size={20} strokeWidth={2.1} />, shortLabel: 'Hisab' },
  { key: 'programs', icon: <CalendarDays size={20} strokeWidth={2.1} />, shortLabel: 'कार्यक्रम' },
  { key: 'bhajans', icon: <BookOpen size={20} strokeWidth={2.1} />, shortLabel: 'भजन' },
  { key: 'music', icon: <Music2 size={20} strokeWidth={2.1} />, shortLabel: 'संगीत' },
];

export const MobileBottomNavigation: React.FC = () => {
  const { role, loading } = useMandalRole();
  const { language, strings } = useLanguage();

  const tabs = MOBILE_TABS.filter((tab) => !loading && canAccessV2Tab(tab.key, role));

  if (loading || tabs.length === 0) return null;

  return (
    <nav
      aria-label={strings.mainNav}
      data-no-translate
      className="mandal-bottom-nav fixed inset-x-0 bottom-0 z-40 grid border-t border-gold-light/80 bg-cream/95 px-2 pt-2 shadow-[0_-8px_24px_-18px_rgba(78,18,18,0.45)] backdrop-blur-lg md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`, paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.key}
          to={tab.key === 'dashboard' ? '/dashboard' : tab.key === 'transactions' ? '/transactions' : `/${tab.key}`}
          aria-label={TAB_LABELS[tab.key][language]}
          className={({ isActive }) =>
            `group flex min-w-0 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition-all duration-200 active:scale-95 ${
              isActive
                ? 'bg-[#F2DFB4] text-maroon shadow-sm'
                : 'text-[#76543A] hover:bg-cream-deep'
            }`
          }
        >
          <span className="transition-transform duration-200 group-[.active]:-translate-y-0.5">{tab.icon}</span>
          <span className="max-w-full truncate leading-tight">{tab.shortLabel}</span>
        </NavLink>
      ))}
    </nav>
  );
};
