import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LockKeyhole, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { usePinVerification } from '../../contexts/PinVerificationContext';
import { MandalLogo } from '../common/BrandAssets';
import { useLanguage, AppLanguage } from '../../contexts/LanguageContext';

const routeTitles: Record<string, string> = {
  '/dashboard': 'डॅशबोर्ड',
  '/income': 'जमा व्यवस्थापन',
  '/expenses': 'खर्च व्यवस्थापन',
  '/programs': 'कार्यक्रम व उत्सव',
  '/members': 'सभासद व्यवस्थापन',
  '/reports': 'आर्थिक अहवाल',
  '/backup': 'Cloud Backup व Export',
  '/settings': 'सेटिंग्ज',
};

export const Header: React.FC = () => {
  const location = useLocation();
  const [email, setEmail] = useState('');
  const { openManagePinModal } = usePinVerification();
  const { language, setLanguage, t } = useLanguage();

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

  const title = routeTitles[location.pathname] ? t(routeTitles[location.pathname]) : 'सुंदरकांड मंडळ, ऊर्जानगर';
  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
  };

  return (
    <header className="bg-maroon text-[#FFF9EC] border-b-2 border-gold px-4 py-3 pl-14 md:pl-5 shadow-sm flex justify-between items-center gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <MandalLogo size="sm" className="hidden sm:block" />
        <h1 className="text-lg md:text-2xl font-bold tracking-tight truncate whitespace-nowrap">
          {routeTitles[location.pathname] ? title : <span data-no-translate>{title}</span>}
        </h1>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <span className="hidden lg:block max-w-52 truncate text-xs text-[#F3E2B8]">
          {email}
        </span>
        <label className="inline-flex items-center gap-1 rounded-lg border border-gold-light/50 bg-maroon-dark/50 px-2 py-2 text-xs text-[#FFF9EC]" aria-label={t('अॅपची भाषा')}>
          <span className="hidden sm:inline">{t('भाषा')}</span>
          <select value={language} onChange={(e) => { void setLanguage(e.target.value as AppLanguage).catch(() => window.alert(t('भाषा जतन करता आली नाही.'))); }} className="max-w-[92px] bg-transparent text-[#FFF9EC] outline-none" aria-label={t('भाषा निवडा')}>
            <option className="text-gray-900" value="mr">मराठी</option><option className="text-gray-900" value="hi">हिंदी</option><option className="text-gray-900" value="en">English</option>
          </select>
        </label>
        <button
          type="button"
          onClick={openManagePinModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light/50 bg-maroon-dark/50 px-3 py-2 text-xs sm:text-sm font-medium text-[#FFF9EC] hover:bg-maroon-dark transition whitespace-nowrap shrink-0"
          aria-label={t('माझा सुरक्षा PIN')}
        >
          <LockKeyhole className="h-4 w-4 text-gold-light" />
          <span>{t('माझा PIN')}</span>
        </button>
        <button
          onClick={signOut}
          className="inline-flex items-center gap-2 rounded-lg border border-gold-light/50 bg-forest px-3 py-2 text-xs sm:text-sm font-medium text-white hover:bg-saffron-deep transition whitespace-nowrap shrink-0"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">{t('Sign out')}</span>
        </button>
      </div>
    </header>
  );
};
