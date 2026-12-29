import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Menu,
  X,
  Home,
  Wallet,
  BarChart2,
  Calendar,
  BookOpen,
  Music,
  Users,
  Settings,
  PhoneCall,
} from 'lucide-react';
import { useMandalRole } from '../../hooks/useMandalRole';
import { canAccessV2Tab, V2_MAIN_TABS, type V2TabKey } from '../../utils/rolePermissions';
import { useLanguage } from '../../contexts/LanguageContext';
import { TAB_LABELS } from '../../utils/i18n';
import { BRAND_TEXT, MandalLogo } from '../common/BrandAssets';
import { PWAInstallButton } from '../common/PWAInstallButton';

const TAB_ICONS: Record<V2TabKey, React.ReactNode> = {
  dashboard: <Home size={20} />,
  transactions: <Wallet size={20} />,
  reports: <BarChart2 size={20} />,
  programs: <Calendar size={20} />,
  bhajans: <BookOpen size={20} />,
  music: <Music size={20} />,
  members: <Users size={20} />,
  settings: <Settings size={20} />,
};

export const Sidebar: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { role, loading } = useMandalRole();
  const { language, strings } = useLanguage();

  const visibleItems = loading
    ? V2_MAIN_TABS.filter((tab) => tab.key === 'dashboard' || tab.key === 'settings')
    : V2_MAIN_TABS.filter((tab) => canAccessV2Tab(tab.key, role));

  return (
    <>
      <button
        type="button"
        className="p-2 md:hidden fixed top-2 sm:top-2.5 left-2.5 z-20 text-[#FFF9EC] hover:bg-white/10 rounded-lg"
        onClick={() => setOpen(true)}
        aria-label={strings.openSidebar}
        data-no-translate
      >
        <Menu size={24} />
      </button>
      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-20 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-30 md:z-auto w-64 shrink-0 bg-cream border-r border-gold-light/80 flex flex-col transform ${
          open ? 'translate-x-0' : '-translate-x-full'
        } transition-transform duration-200 ease-in-out md:translate-x-0 md:static md:inset-0`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-gold-light/70 bg-[#F7EED6]">
          <div className="flex items-center gap-3 min-w-0">
            <MandalLogo size="md" />
            <div className="min-w-0">
              <p className="text-[14.5px] lg:text-[15px] font-bold text-maroon leading-snug truncate">
                {BRAND_TEXT.name}
              </p>
              <p className="text-xs sm:text-[12.5px] font-medium text-forest leading-tight truncate">
                {BRAND_TEXT.location}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={strings.closeSidebar}
            data-no-translate
            className="md:hidden p-1.5 rounded-lg text-maroon hover:bg-cream-deep"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto" aria-label={strings.mainNav} data-no-translate>
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center px-3 py-2.5 rounded-lg text-[14.5px] md:text-[14px] lg:text-[14.5px] leading-snug transition-all duration-200 hover:translate-x-1 ${
                  isActive
                    ? 'bg-[#F2DFB4] text-maroon font-semibold border border-gold/50'
                    : 'text-[#3D2518] font-medium hover:bg-cream-deep hover:text-maroon'
                }`
              }
              onClick={() => setOpen(false)}
            >
              <span className="mr-3 text-forest shrink-0" aria-hidden="true">
                {TAB_ICONS[item.key]}
              </span>
              <span className="truncate">{TAB_LABELS[item.key][language]}</span>
            </NavLink>
          ))}
          <div className="pt-1.5 mt-1.5 border-t border-gold-light/60">
            <NavLink
              to="/contact"
              className={({ isActive }) =>
                `flex items-center px-3 py-2.5 rounded-lg text-[14.5px] md:text-[14px] lg:text-[14.5px] leading-snug transition-all duration-200 hover:translate-x-1 ${
                  isActive
                    ? 'bg-[#F2DFB4] text-maroon font-semibold border border-gold/50'
                    : 'text-[#3D2518] font-medium hover:bg-cream-deep hover:text-maroon'
                }`
              }
              onClick={() => setOpen(false)}
            >
              <span className="mr-3 text-forest shrink-0" aria-hidden="true">
                <PhoneCall size={20} />
              </span>
              <span className="truncate">
                {language === 'en'
                  ? 'Contact Us'
                  : language === 'hi'
                    ? 'संपर्क करें'
                    : 'संपर्क करा'}
              </span>
            </NavLink>
          </div>
        </nav>

        <div className="px-4 py-3 border-t border-gold-light/60 text-center">
          <p className="text-xs sm:text-[13px] font-semibold text-maroon leading-snug">
            {BRAND_TEXT.greeting}
          </p>
          <p className="text-xs text-[#7A5638] mt-0.5 leading-snug">{BRAND_TEXT.motto}</p>
          <PWAInstallButton variant="sidebar" />
        </div>
      </aside>
    </>
  );
};
