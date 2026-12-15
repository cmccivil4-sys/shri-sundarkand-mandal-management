import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu, X, Home, Wallet, FileText, Calendar, Users, BarChart2, Download, Settings, Trash } from 'lucide-react';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
}

const navItems: NavItem[] = [
  { to: '/dashboard', label: 'डॅशबोर्ड', icon: <Home size={20} /> },
  { to: '/income', label: 'जमा व्यवस्थापन', icon: <Wallet size={20} /> },
  { to: '/expenses', label: 'खर्च व्यवस्थापन', icon: <FileText size={20} /> },
  { to: '/programs', label: 'कार्यक्रम व उत्सव', icon: <Calendar size={20} /> },
  { to: '/members', label: 'सभासद व्यवस्थापन', icon: <Users size={20} /> },
  { to: '/reports', label: 'मासिक नोंदी व अहवाल', icon: <BarChart2 size={20} /> },
  { to: '/backup', label: 'Backup व Export', icon: <Download size={20} /> },
  { to: '/settings', label: 'सेटिंग्ज', icon: <Settings size={20} /> },
  { to: '/delete-all', label: 'डेटा हटवा', icon: <Trash size={20} className="text-red-600" /> },
];

export const Sidebar: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Mobile drawer button */}
      <button
        className="p-2 md:hidden fixed top-3.5 left-3 z-20 text-white hover:bg-white/10 rounded"
        onClick={() => setOpen(true)}
        aria-label="साइडबार उघडा"
      >
        <Menu size={24} />
      </button>

      {/* Overlay for mobile */}
      {open && (
        <div
          className="fixed inset-0 bg-black bg-opacity-30 z-20 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 md:z-auto w-64 bg-white border-r border-gray-200 p-4 transform ${open ? 'translate-x-0' : '-translate-x-full'} transition-transform duration-200 ease-in-out md:translate-x-0 md:static md:inset-0`}
      >
        <div className="flex items-center justify-between mb-6 md:hidden">
          <h2 className="text-xl font-bold text-gray-800">मेनू</h2>
          <button onClick={() => setOpen(false)} aria-label="साइडबार बंद करा">
            <X size={24} />
          </button>
        </div>
        <nav className="space-y-2">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center p-2 rounded hover:bg-amber-100 ${isActive ? 'bg-amber-200 font-medium' : ''}`
              }
              onClick={() => setOpen(false)}
            >
              <span className="mr-3 text-gray-700">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
};
