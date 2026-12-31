import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LockKeyhole, LogOut, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { usePinVerification } from '../../contexts/PinVerificationContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { getRouteHeaderTitle } from '../../utils/i18n';
import { LanguageSelector } from '../common/LanguageSelector';
import { MandalLogo } from '../common/BrandAssets';
import { clearOfflineCache } from '../../utils/offlineCache';
import { emitLiveRefreshRequested, getPullRefreshStrings } from '../../utils/pullToRefresh';
import { HeaderOfflineSyncBadge } from './HeaderOfflineSyncBadge';

export const Header: React.FC = () => {
  const location = useLocation();
  const [email, setEmail] = useState('');
  const { openManagePinModal } = usePinVerification();
  const { language, strings } = useLanguage();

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

  const title = getRouteHeaderTitle(location.pathname, language);
  const refreshStrings = getPullRefreshStrings(language);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefreshClick = () => {
    setRefreshing(true);
    emitLiveRefreshRequested();
    window.setTimeout(() => setRefreshing(false), 900);
  };

  const signOut = async () => {
    clearOfflineCache();
    if (supabase) await supabase.auth.signOut();
  };

  return (
    <header className="bg-maroon text-[#FFF9EC] border-b-2 border-gold px-3 sm:px-5 lg:px-6 py-2.5 sm:py-3 pl-12 sm:pl-14 md:pl-5 shadow-sm flex justify-between items-center gap-2 sm:gap-3">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <MandalLogo size="sm" className="hidden sm:block" />
        <h1
          data-no-translate
          className="text-[15.5px] sm:text-[20px] lg:text-[24px] font-bold leading-snug tracking-[-0.01em] truncate whitespace-nowrap"
        >
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
        <span className="hidden xl:block max-w-52 truncate text-[13px] text-[#F3E2B8]" data-no-translate>
          {email}
        </span>
        <HeaderOfflineSyncBadge />
        <button
          type="button"
          onClick={handleRefreshClick}
          data-no-translate
          data-testid="header-refresh-btn"
          aria-label={refreshStrings.headerAria}
          title={refreshStrings.headerAria}
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light/50 bg-maroon-dark/50 px-2 sm:px-2.5 py-1.5 sm:py-2 text-xs sm:text-[13px] lg:text-sm font-medium text-[#FFF9EC] hover:bg-maroon-dark transition whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 sm:h-4 sm:w-4 text-gold-light ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden lg:inline">{refreshStrings.headerLabel}</span>
        </button>
        <LanguageSelector variant="header" />
        <button
          type="button"
          onClick={openManagePinModal}
          data-no-translate
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light/50 bg-maroon-dark/50 px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-[13px] lg:text-sm font-medium text-[#FFF9EC] hover:bg-maroon-dark transition whitespace-nowrap shrink-0"
          aria-label={strings.pinAria}
        >
          <LockKeyhole className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-gold-light" />
          <span className="hidden sm:inline">{strings.pinButton}</span>
          <span className="sm:hidden">PIN</span>
        </button>
        <button
          onClick={signOut}
          data-no-translate
          className="inline-flex items-center gap-1.5 sm:gap-2 rounded-lg border border-gold-light/50 bg-forest px-2 sm:px-3 py-1.5 sm:py-2 text-xs sm:text-[13px] lg:text-sm font-medium text-white hover:bg-saffron-deep transition whitespace-nowrap shrink-0"
          aria-label={strings.signOut}
        >
          <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">{strings.signOut}</span>
        </button>
      </div>
    </header>
  );
};
