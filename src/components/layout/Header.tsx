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
    <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[#EAE2D3] bg-[#FFFFFF]/95 px-3 py-2.5 pl-12 text-maroon backdrop-blur-md sm:gap-3 sm:px-5 sm:py-2.5 sm:pl-14 md:pl-5 lg:px-6">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <MandalLogo size="sm" className="hidden sm:block" />
        <h1
          data-no-translate
          className="text-[16px] sm:text-[19px] lg:text-[21px] font-bold leading-snug tracking-[-0.02em] text-[#241914] truncate whitespace-nowrap"
        >
          {title}
        </h1>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2 lg:gap-2.5 shrink-0">
        <span className="hidden xl:block max-w-52 truncate text-[12.5px] text-[#7A6355]" data-no-translate>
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
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#E6DCCB] bg-[#FAF6EE] px-2.5 py-1.5 text-xs sm:text-[13px] font-medium text-[#241914] hover:bg-[#F2EAE0] transition whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 sm:h-4 sm:w-4 text-maroon ${refreshing ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden lg:inline">{refreshStrings.headerLabel}</span>
        </button>
        <LanguageSelector variant="header" />
        <button
          type="button"
          onClick={openManagePinModal}
          data-no-translate
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[#E6DCCB] bg-[#FAF6EE] px-2.5 sm:px-3 py-1.5 text-xs sm:text-[13px] font-medium text-[#241914] hover:bg-[#F2EAE0] transition whitespace-nowrap shrink-0"
          aria-label={strings.pinAria}
        >
          <LockKeyhole className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-maroon" />
          <span className="hidden sm:inline">{strings.pinButton}</span>
          <span className="sm:hidden">PIN</span>
        </button>
        <button
          onClick={signOut}
          data-no-translate
          className="inline-flex min-h-[36px] items-center gap-1.5 sm:gap-2 rounded-full bg-maroon px-3 sm:px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold text-[#FFF9EC] hover:bg-[#5c1618] transition whitespace-nowrap shrink-0"
          aria-label={strings.signOut}
        >
          <LogOut className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">{strings.signOut}</span>
        </button>
      </div>
    </header>
  );
};
