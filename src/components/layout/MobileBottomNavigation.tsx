import React from 'react';
import { NavLink } from 'react-router-dom';
import { BookOpen, CalendarDays, Home, Music2, PhoneCall, Settings, Wallet } from 'lucide-react';
import { useMandalRole } from '../../hooks/useMandalRole';
import { useLanguage } from '../../contexts/LanguageContext';
import { canAccessV2Tab, type V2TabKey } from '../../utils/rolePermissions';
import { TAB_LABELS, getRouteHeaderTitle } from '../../utils/i18n';

interface MobileNavItem {
  key: V2TabKey | 'contact';
  to: string;
  icon: React.ReactNode;
  shortLabel: string;
  ariaLabel: string;
}

const CORE_MOBILE_TABS: Array<{ key: V2TabKey; icon: React.ReactNode; shortLabel: string }> = [
  { key: 'dashboard', icon: <Home size={18} strokeWidth={2.1} />, shortLabel: 'Home' },
  { key: 'transactions', icon: <Wallet size={18} strokeWidth={2.1} />, shortLabel: 'Hisab' },
  { key: 'programs', icon: <CalendarDays size={18} strokeWidth={2.1} />, shortLabel: 'कार्यक्रम' },
  { key: 'bhajans', icon: <BookOpen size={18} strokeWidth={2.1} />, shortLabel: 'भजन' },
  { key: 'music', icon: <Music2 size={18} strokeWidth={2.1} />, shortLabel: 'संगीत' },
];

export const MobileBottomNavigation: React.FC = () => {
  const { role, loading } = useMandalRole();
  const { language, strings } = useLanguage();

  if (loading || !role) return null;

  const coreTabs: MobileNavItem[] = CORE_MOBILE_TABS
    .filter((tab) => canAccessV2Tab(tab.key, role))
    .map((tab) => ({
      key: tab.key,
      to: tab.key === 'dashboard' ? '/dashboard' : tab.key === 'transactions' ? '/transactions' : `/${tab.key}`,
      icon: tab.icon,
      shortLabel: tab.shortLabel,
      ariaLabel: TAB_LABELS[tab.key][language],
    }));

  const contactTab: MobileNavItem = {
    key: 'contact',
    to: '/contact',
    icon: <PhoneCall size={18} strokeWidth={2.1} />,
    shortLabel: language === 'en' ? 'Contact' : 'संपर्क',
    ariaLabel: getRouteHeaderTitle('/contact', language),
  };

  const settingsTabs: MobileNavItem[] = canAccessV2Tab('settings', role)
    ? [
        {
          key: 'settings',
          to: '/settings',
          icon: <Settings size={18} strokeWidth={2.1} />,
          shortLabel: language === 'en' ? 'Settings' : language === 'hi' ? 'सेटिंग्स' : 'सेटिंग',
          ariaLabel: TAB_LABELS.settings[language],
        },
      ]
    : [];

  const tabs: MobileNavItem[] = [...coreTabs, contactTab, ...settingsTabs];

  return (
    <nav
      aria-label={strings.mainNav}
      data-no-translate
      className="mandal-bottom-nav fixed inset-x-0 bottom-0 z-40 grid border-t border-[#EAE2D3] bg-white/95 px-1 pt-1.5 backdrop-blur-lg md:hidden"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`, paddingBottom: 'max(0.45rem, env(safe-area-inset-bottom))' }}
    >
      {tabs.map((tab) => (
        <NavLink
          key={tab.key}
          to={tab.to}
          aria-label={tab.ariaLabel}
          className={({ isActive }) =>
            `group relative flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[10px] transition-colors duration-150 active:scale-95 ${
              isActive
                ? 'font-bold text-maroon'
                : 'font-medium text-[#7A6355] hover:text-[#241914]'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <span className="transition-transform duration-150">{tab.icon}</span>
              <span className="max-w-full truncate leading-tight">{tab.shortLabel}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="mt-0.5 h-1 w-1 rounded-full bg-maroon"
                />
              )}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );
};
