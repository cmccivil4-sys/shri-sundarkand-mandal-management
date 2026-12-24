import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LockKeyhole, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { usePinVerification } from '../../contexts/PinVerificationContext';
import { MandalLogo } from '../common/BrandAssets';

const routeTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/transactions': 'जमा-खर्च व्यवस्थापन',
  '/income': 'जमा-खर्च व्यवस्थापन',
  '/expenses': 'जमा-खर्च व्यवस्थापन',
  '/reports': 'मासिक नोंदी आणि अहवाल',
  '/programs': 'कार्यक्रम व्यवस्थापन',
  '/bhajans': 'भजन संग्रह',
  '/music': 'संगीत',
  '/members': 'सभासद व्यवस्थापन',
  '/settings': 'Settings',
  '/backup': 'Cloud Backup व Export',
};

export const Header: React.FC = () => {
  const location = useLocation();
  const [email, setEmail] = useState('');
  const { openManagePinModal } = usePinVerification();

  useEffect(() => {
    let alive = true;
    if (!supabase) return;
    supabase.auth.getUser().then(({ data }) => {
      if (alive) setEmail(data.user?.email ?? '');
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setEmail(session?.user.email ?? '')
    );
    return () => {
      alive = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const title = routeTitles[location.pathname] || 'सुंदरकांड मंडळ, ऊर्जानगर';
  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
  };

  return (
    <header className="bg-maroon text-[#FFF9EC] border-b-2 border-gold px-3.5 sm:px-5 lg:px-6 py-2.5 sm:py-3 pl-14 md:pl-5 shadow-sm flex justify-between items-center gap-2.5 sm:gap-3">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <MandalLogo size="sm" className="hidden sm:block" />
        <h1 className="text-[17px] sm:text-[20px] lg:text-[24px] font-bold leading-snug tracking-[-0.01em] truncate whitespace-nowrap">
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2.5 lg:gap-3 shrink-0">
        <span className="hidden lg:block max-w-56 truncate text-[13px] text-[#F3E2B8]">
          {email}
        </span>
        <button
          type="button"
          onClick={openManagePinModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light/50 bg-maroon-dark/50 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-[13px] lg:text-sm font-medium text-[#FFF9EC] hover:bg-maroon-dark transition whitespace-nowrap shrink-0"
          aria-label="माझा सुरक्षा PIN"
        >
          <LockKeyhole className="h-4 w-4 text-gold-light" />
          <span>माझा PIN</span>
        </button>
        <button
          onClick={signOut}
          className="inline-flex items-center gap-1.5 sm:gap-2 rounded-lg border border-gold-light/50 bg-forest px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-[13px] lg:text-sm font-medium text-white hover:bg-saffron-deep transition whitespace-nowrap shrink-0"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
};
