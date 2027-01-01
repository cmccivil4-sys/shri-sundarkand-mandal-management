import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useLanguage } from '../../contexts/LanguageContext';
import { getRouteHeaderTitle } from '../../utils/i18n';
import { LanguageSelector } from '../common/LanguageSelector';
import { MandalLogo } from '../common/BrandAssets';
import { emitLiveRefreshRequested, getPullRefreshStrings } from '../../utils/pullToRefresh';

export const Header: React.FC = () => {
  const location = useLocation();
  const [email, setEmail] = useState('');
  const { language } = useLanguage();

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
      </div>
    </header>
  );
};
