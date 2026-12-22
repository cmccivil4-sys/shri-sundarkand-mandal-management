import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, X, Home, Wallet, FileText, Calendar, Users, BarChart2, Download, Settings } from 'lucide-react';
import { useMandalRole } from '../../hooks/useMandalRole';
import { BRAND_TEXT, MandalLogo } from '../common/BrandAssets';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  adminOnly?: boolean;
  accountManagerOnly?: boolean;
}

const navItems: NavItem[] = [
  { to: '/dashboard', label: 'डॅशबोर्ड', icon: <Home size={20} /> },
  { to: '/income', label: 'जमा व्यवस्थापन', icon: <Wallet size={20} /> },
  { to: '/expenses', label: 'खर्च व्यवस्थापन', icon: <FileText size={20} /> },
  { to: '/programs', label: 'कार्यक्रम व उत्सव', icon: <Calendar size={20} /> },
  { to: '/members', label: 'सभासद व्यवस्थापन', icon: <Users size={20} />, accountManagerOnly: true },
  { to: '/reports', label: 'मासिक नोंदी व अहवाल', icon: <BarChart2 size={20} />, adminOnly: true },
  { to: '/backup', label: 'Cloud Backup व Export', icon: <Download size={20} />, adminOnly: true },
  { to: '/settings', label: 'सेटिंग्ज', icon: <Settings size={20} />, adminOnly: true },
];

export const Sidebar: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { role } = useMandalRole();
  const visibleItems = navItems.filter((item) =>
    item.accountManagerOnly
      ? role === 'admin' || role === 'sub_admin'
      : !item.adminOnly || role === 'admin'
  );

  return (
    <>
      <button
        className="p-2 md:hidden fixed top-2 sm:top-2.5 left-2.5 z-20 text-[#FFF9EC] hover:bg-white/10 rounded-lg"
        onClick={() => setOpen(true)}
        aria-label="साइडबार उघडा"
      >
        <Menu size={24} />
      </button>

      {open && (
        <div
          className="fixed inset-0 bg-black/40 z-20 md:hidden"
          onClick={() => setOpen(false)}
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
            onClick={() => setOpen(false)}
            aria-label="साइडबार बंद करा"
            className="md:hidden p-1.5 rounded-lg text-maroon hover:bg-cream-deep"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {visibleItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center px-3 py-2.5 rounded-lg text-[14.5px] md:text-[14px] lg:text-[14.5px] leading-snug transition-colors ${
                  isActive
                    ? 'bg-[#F2DFB4] text-maroon font-semibold border border-gold/50'
                    : 'text-[#3D2518] font-medium hover:bg-cream-deep hover:text-maroon'
                }`
              }
              onClick={() => setOpen(false)}
            >
              <span className="mr-3 text-forest shrink-0">{item.icon}</span>
              <span className="truncate">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="px-4 py-3 border-t border-gold-light/60 text-center">
          <p className="text-xs sm:text-[13px] font-semibold text-maroon leading-snug">{BRAND_TEXT.greeting}</p>
          <p className="text-xs text-[#7A5638] mt-0.5 leading-snug">{BRAND_TEXT.motto}</p>
        </div>
      </aside>
    </>
  );
};
