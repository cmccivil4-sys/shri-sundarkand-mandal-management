import React from 'react';
import { Link } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useLanguage } from '../../contexts/LanguageContext';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { language } = useLanguage();

  if (isOnline) return null;

  const label =
    language === 'en'
      ? 'Offline mode — showing saved data'
      : language === 'hi'
        ? 'ऑफ़लाइन मोड — सहेजा गया डेटा दिख रहा है'
        : 'ऑफलाइन मोड — जतन केलेली माहिती दाखवत आहे';

  return (
    <Link
      to="/settings?section=offline"
      role="status"
      aria-live="polite"
      data-no-translate
      data-testid="offline-indicator"
      className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-lg border border-gold-light/70 bg-maroon px-3 py-2 text-xs font-medium text-[#FFF9EC] shadow-lg transition hover:bg-maroon-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-gold-light" aria-hidden="true" />
      <span>{label}</span>
    </Link>
  );
};
