import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const LAST_ROUTE_KEY = 'shri_sundarkand_v2:last-route';
const SCROLL_PREFIX = 'shri_sundarkand_v2:scroll:';

function readLastRoute(): string | null {
  try {
    const value = localStorage.getItem(LAST_ROUTE_KEY);
    return value && value.startsWith('/') && !value.startsWith('//') ? value : null;
  } catch {
    return null;
  }
}

/**
 * Keeps route and scroll restoration independent of WebView process lifetime.
 * It never reloads the document or changes routes on foreground/resume events.
 */
export function AppLifecyclePersistence() {
  const location = useLocation();
  const navigate = useNavigate();
  const initialRoute = useRef<string | null>(readLastRoute());
  const restoredInitialRoute = useRef(false);

  useEffect(() => {
    if (restoredInitialRoute.current) return;
    restoredInitialRoute.current = true;
    if (location.pathname === '/' && initialRoute.current && initialRoute.current !== '/') {
      navigate(initialRoute.current, { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const safeParams = new URLSearchParams(location.search);
    ['invite', 'code', 'token', 'token_hash', 'access_token', 'refresh_token', 'type'].forEach((key) => safeParams.delete(key));
    const safeSearch = safeParams.toString();
    const route = `${location.pathname}${safeSearch ? `?${safeSearch}` : ''}`;
    const scrollKey = `${SCROLL_PREFIX}${route}`;
    if (location.pathname !== '/' && location.pathname !== '/update-password') {
      try { localStorage.setItem(LAST_ROUTE_KEY, route); } catch { /* storage may be unavailable */ }
    }

    let lastWriteAt = 0;
    const saveScroll = (force = false) => {
      const now = Date.now();
      if (!force && now - lastWriteAt < 250) return;
      lastWriteAt = now;
      try { localStorage.setItem(scrollKey, String(window.scrollY)); } catch { /* storage may be unavailable */ }
    };
    const restoreScroll = () => {
      try {
        const saved = Number(localStorage.getItem(scrollKey) ?? 0);
        if (Number.isFinite(saved) && saved > 0) window.scrollTo(0, saved);
      } catch { /* storage may be unavailable */ }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') saveScroll(true);
    };
    const onScroll = () => saveScroll();
    const onPageHide = () => saveScroll(true);

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const frame = window.requestAnimationFrame(restoreScroll);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [location.pathname, location.search, location.hash]);

  return null;
}
