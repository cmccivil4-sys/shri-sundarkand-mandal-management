import React, { useEffect, useState } from 'react';
import { Sparkles, CheckCircle2, Info, ExternalLink } from 'lucide-react';
import { CollapsibleSection } from '../common/CollapsibleSection';
import {
  CURRENT_APP_RELEASE,
  getAppReleaseInfo,
  type AppReleaseInfo,
} from '../../services/appReleaseService';
import { isSafeExternalUrl } from '../../utils/pathBooking';

interface AppUpdateNoticeSectionProps {
  isOpen: boolean;
  onToggle: () => void;
  embedded?: boolean;
}

export const AppUpdateNoticeSection: React.FC<AppUpdateNoticeSectionProps> = ({
  isOpen,
  onToggle,
  embedded = false,
}) => {
  const [release, setRelease] = useState<AppReleaseInfo>(CURRENT_APP_RELEASE);

  useEffect(() => {
    let active = true;
    getAppReleaseInfo()
      .then((info) => {
        if (active) setRelease(info);
      })
      .catch(() => {
        // Keep bundled release metadata as safe fallback.
      });
    return () => {
      active = false;
    };
  }, []);

  const safeUpdateUrl =
    release.updateUrl && isSafeExternalUrl(release.updateUrl) ? release.updateUrl : null;

  const content = (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold-light/80 bg-cream/70 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-maroon">{release.appName}</p>
          <p className="text-xs text-[#6B4E3B] tabular-nums">
            आवृत्ती: v{release.version} ({release.releaseChannel}) · प्रकाशन दिनांक: {release.releaseDate}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${
            release.updateAvailable
              ? 'border-amber-300 bg-amber-100 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{release.updateAvailable ? 'नवीन अपडेट उपलब्ध' : 'ॲप अद्ययावत आहे'}</span>
        </span>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-gray-800">या आवृत्तीतील मुख्य बदल</h4>
        <ul className="space-y-1.5 text-sm text-gray-700 list-disc list-inside">
          {release.notes.map((note, idx) => (
            <li key={idx} className="leading-relaxed">
              {note}
            </li>
          ))}
        </ul>
      </div>

      {!release.backendConnected && (
        <p className="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-600">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" aria-hidden="true" />
          <span>
            स्वयंचलित ऑनलाइन आवृत्ती तपासणीसाठी backend release API जोडणी प्रलंबित आहे; सध्या स्थानिक आवृत्ती माहिती दर्शवली जात आहे.
          </span>
        </p>
      )}

      {release.updateAvailable && safeUpdateUrl && (
        <a
          href={safeUpdateUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-lg bg-maroon px-4 py-2 text-sm font-medium text-[#FFF9EC] hover:bg-[#5c1618] transition"
        >
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          <span>नवीन आवृत्ती उघडा</span>
        </a>
      )}
    </div>
  );

  if (embedded) {
    return content;
  }

  return (
    <CollapsibleSection
      id="app-update-notice"
      title="ॲप आवृत्ती व अपडेट सूचना"
      subtitle={`सध्याची आवृत्ती: v${release.version} (${release.releaseChannel})`}
      icon={<Sparkles className="h-5 w-5 text-amber-700 shrink-0" />}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {content}
    </CollapsibleSection>
  );
};
