import React, { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  Home,
  Wallet,
  BarChart2,
  Calendar,
  CalendarClock,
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
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';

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
  const { shouldRender: shouldRenderBackdrop, dataState: backdropState } =
    useAnimatedPresence(open, 200);
  const { role, loading } = useMandalRole();
  const { language, strings } = useLanguage();

  const location = useLocation();
  const isPathBookingActive =
    location.pathname === '/programs' &&
    (location.hash === '#path-booking' ||
      new URLSearchParams(location.search).get('tab') === 'booking');
  const showPathBookingLink = !loading && canAccessV2Tab('programs', role);

  const visibleItems = loading
    ? V2_MAIN_TABS.filter((tab) => tab.key === 'dashboard' || tab.key === 'settings')
    : V2_MAIN_TABS.filter((tab) => canAccessV2Tab(tab.key, role));

  return (
    <>
      <button
        type="button"
        className="p-2 md:hidden fixed top-2 sm:top-2.5 left-2 z-30 text-[#241914] hover:bg-[#F2EAE0] rounded-full"
        onClick={() => setOpen(true)}
        aria-label={strings.openSidebar}
        data-no-translate
      >
        <Menu size={22} />
      </button>
      {shouldRenderBackdrop && (
        <div
          data-state={backdropState}
          className="mandal-dialog-backdrop fixed inset-0 bg-black/35 backdrop-blur-[1px] z-30 md:hidden"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}
      <aside
        className={`fixed inset-y-3 left-3 z-40 w-64 shrink-0 rounded-3xl border border-[#E4D8C4] bg-[#FFFDF9]/95 shadow-[0_18px_44px_rgba(36,25,20,0.16),0_2px_10px_rgba(110,30,36,0.06)] backdrop-blur-xl flex flex-col transform ${
          open ? 'translate-x-0' : '-translate-x-[calc(100%+1.5rem)]'
        } transition-transform duration-200 ease-in-out md:sticky md:top-3 md:inset-auto md:z-20 md:my-3 md:ml-3 md:h-[calc(100vh-1.5rem)] md:translate-x-0 md:shadow-[0_14px_34px_rgba(36,25,20,0.10),0_2px_8px_rgba(110,30,36,0.05)]`}
      >
        <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-[#EDE4D3]">
          <div className="flex items-center gap-3 min-w-0">
            <MandalLogo size="md" />
            <div className="min-w-0">
              <p className="text-[14.5px] font-bold text-[#241914] leading-snug truncate">
                {BRAND_TEXT.name}
              </p>
              <p className="text-xs font-medium text-[#7A6355] leading-tight truncate">
                {BRAND_TEXT.location}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={strings.closeSidebar}
            data-no-translate
            className="md:hidden p-1.5 rounded-full text-[#241914] hover:bg-[#F5EFE4]"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto no-scrollbar" aria-label={strings.mainNav} data-no-translate>
          {visibleItems.map((item) => {
            const suppressActive = item.key === 'programs' && isPathBookingActive;
            return (
              <React.Fragment key={item.to}>
                <NavLink
                  to={item.to}
                  aria-current={suppressActive ? false : 'page'}
                  className={({ isActive }) => {
                    const active = isActive && !suppressActive;
                    return `flex items-center px-3.5 py-2.5 rounded-xl text-[14.5px] leading-snug transition-colors duration-150 ${
                      active
                        ? 'bg-[#F7EEDB] text-maroon font-bold ring-1 ring-[#E4CB8E]/60'
                        : 'text-[#3D2E25] font-medium hover:bg-[#F4ECE0] hover:text-[#241914]'
                    }`;
                  }}
                  onClick={() => setOpen(false)}
                >
                  {({ isActive }) => {
                    const active = isActive && !suppressActive;
                    return (
                      <>
                        <span
                          className={`mr-3.5 shrink-0 transition-colors ${
                            active ? 'text-maroon' : 'text-[#7A6355]'
                          }`}
                          aria-hidden="true"
                        >
                          {TAB_ICONS[item.key]}
                        </span>
                        <span className="truncate">{TAB_LABELS[item.key][language]}</span>
                      </>
                    );
                  }}
                </NavLink>
                {item.key === 'dashboard' && showPathBookingLink && (
                  <Link
                    to="/programs#path-booking"
                    data-testid="sidebar-path-booking-link"
                    aria-current={isPathBookingActive ? 'page' : undefined}
                    className={`flex items-center px-3.5 py-2.5 rounded-xl text-[14.5px] leading-snug transition-colors duration-150 ${
                      isPathBookingActive
                        ? 'bg-[#F7EEDB] text-maroon font-bold ring-1 ring-[#E4CB8E]/60'
                        : 'text-[#3D2E25] font-medium hover:bg-[#F4ECE0] hover:text-[#241914]'
                    }`}
                    onClick={() => setOpen(false)}
                  >
                    <span
                      className={`mr-3.5 shrink-0 transition-colors ${
                        isPathBookingActive ? 'text-maroon' : 'text-[#7A6355]'
                      }`}
                      aria-hidden="true"
                    >
                      <CalendarClock size={20} />
                    </span>
                    <span className="truncate">
                      {language === 'en' ? 'Path Booking' : 'पाठ बुकिंग'}
                    </span>
                  </Link>
                )}
              </React.Fragment>
            );
          })}
          <div className="pt-2 mt-2 border-t border-[#EDE4D3]">
            <NavLink
              to="/contact"
              className={({ isActive }) =>
                `flex items-center px-3.5 py-2.5 rounded-xl text-[14.5px] leading-snug transition-colors duration-150 ${
                  isActive
                    ? 'bg-[#F7EEDB] text-maroon font-bold ring-1 ring-[#E4CB8E]/60'
                    : 'text-[#3D2E25] font-medium hover:bg-[#F4ECE0] hover:text-[#241914]'
                }`
              }
              onClick={() => setOpen(false)}
            >
              {({ isActive }) => (
                <>
                  <span
                    className={`mr-3.5 shrink-0 transition-colors ${
                      isActive ? 'text-maroon' : 'text-[#7A6355]'
                    }`}
                    aria-hidden="true"
                  >
                    <PhoneCall size={20} />
                  </span>
                  <span className="truncate">
                    {language === 'en'
                      ? 'Contact Us'
                      : language === 'hi'
                        ? 'संपर्क करें'
                        : 'संपर्क करा'}
                  </span>
                </>
              )}
            </NavLink>
          </div>
        </nav>

        <div className="px-4 py-3.5 border-t border-[#EDE4D3] text-center">
          <p className="text-xs font-semibold text-maroon leading-snug">
            {BRAND_TEXT.greeting}
          </p>
          <p className="text-[11px] text-[#7A6355] mt-0.5 leading-snug">{BRAND_TEXT.motto}</p>
          <PWAInstallButton variant="sidebar" />
        </div>
      </aside>
    </>
  );
};
