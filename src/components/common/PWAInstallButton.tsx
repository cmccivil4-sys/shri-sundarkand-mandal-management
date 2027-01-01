import React, { useState } from 'react';
import { Download, Share, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAnimatedPresence } from '../../hooks/useAnimatedPresence';

interface PWAInstallButtonProps {
  variant?: 'default' | 'sidebar' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'default' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { language } = useLanguage();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const { shouldRender: shouldRenderIOSGuide, dataState: iosGuideState } =
    useAnimatedPresence(showIOSGuide, 200);

  const t = {
    installBtn:
      language === 'en'
        ? 'Install App'
        : language === 'hi'
          ? 'ऐप इंस्टॉल करें'
          : 'ॲप इंस्टॉल करा',
    installedNote:
      language === 'en'
        ? 'App is already installed on this device.'
        : language === 'hi'
          ? 'ऐप इस डिवाइस पर पहले से इंस्टॉल है।'
          : 'हे ॲप या डिव्हाइसवर आधीच इंस्टॉल केलेले आहे.',
    iosBtn:
      language === 'en'
        ? 'Install on iPhone / iPad'
        : language === 'hi'
          ? 'iPhone / iPad पर इंस्टॉल करें'
          : 'iPhone / iPad वर इंस्टॉल करा',
    iosTitle:
      language === 'en'
        ? 'Install on iPhone / iPad'
        : language === 'hi'
          ? 'iPhone / iPad पर इंस्टॉल करें'
          : 'iPhone / iPad वर इंस्टॉल करा',
    iosStep1:
      language === 'en'
        ? 'Tap the Share button in the Safari toolbar.'
        : language === 'hi'
          ? 'Safari टूलबार में Share बटन पर टैप करें।'
          : 'Safari टूलबारमधील Share बटनावर टॅप करा.',
    iosStep2:
      language === 'en'
        ? 'Scroll down and tap "Add to Home Screen".'
        : language === 'hi'
          ? 'नीचे स्क्रॉल करें और "Add to Home Screen" चुनें।'
          : 'खाली स्क्रॉल करून "Add to Home Screen" निवडा.',
    close: language === 'en' ? 'Close' : language === 'hi' ? 'बंद करें' : 'बंद करा',
    unavailableHint:
      language === 'en'
        ? 'Open this app in Chrome or Edge to install it to your home screen or desktop.'
        : language === 'hi'
          ? 'इसे होम स्क्रीन या डेस्कटॉप पर इंस्टॉल करने के लिए Chrome या Edge में खोलें।'
          : 'हे ॲप होम स्क्रीन किंवा डेस्कटॉपवर इंस्टॉल करण्यासाठी Chrome किंवा Edge ब्राउझरमध्ये उघडा.',
  };

  if (isInstalled) {
    if (variant !== 'settings') return null;
    return (
      <div
        data-no-translate
        className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
      >
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
        <span>{t.installedNote}</span>
      </div>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        data-no-translate
        className={
          variant === 'sidebar'
            ? 'mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/60 bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-maroon-dark'
            : 'inline-flex items-center gap-2 rounded-lg bg-maroon px-4 py-2 text-sm font-semibold text-[#FFF9EC] shadow-sm transition hover:bg-maroon-dark'
        }
      >
        <Download className="h-4 w-4 shrink-0 text-gold-light" aria-hidden="true" />
        <span>{t.installBtn}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          data-no-translate
          className={
            variant === 'sidebar'
              ? 'mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-gold/60 bg-[#F2DFB4] px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-[#EAD197]'
              : 'inline-flex items-center gap-2 rounded-lg border border-gold bg-[#F7EED6] px-4 py-2 text-sm font-semibold text-maroon transition hover:bg-[#F2DFB4]'
          }
        >
          <Share className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.iosBtn}</span>
        </button>

        {shouldRenderIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.iosTitle}
            data-state={iosGuideState}
            className="mandal-dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              data-no-translate
              data-state={iosGuideState}
              className="mandal-dialog-panel w-full max-w-sm rounded-2xl border border-gold-light bg-[#FFFDF8] p-6 shadow-[0_24px_64px_rgba(36,25,20,0.22)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-bold text-maroon">{t.iosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t.close}
                  className="rounded-lg p-1 text-[#6B4F39] hover:bg-cream"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#3D2518]">
                <li>{t.iosStep1}</li>
                <li>{t.iosStep2}</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-maroon py-2 text-sm font-semibold text-[#FFF9EC] transition hover:bg-maroon-dark"
              >
                {t.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  if (variant === 'settings') {
    return (
      <p data-no-translate className="text-xs leading-relaxed text-[#6B4F39]">
        {t.unavailableHint}
      </p>
    );
  }

  return null;
};
