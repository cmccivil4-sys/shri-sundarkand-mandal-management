import React from 'react';
import { Info, Instagram, ShieldCheck, BookOpen } from 'lucide-react';
import { BRAND_TEXT, MandalLogo } from '../common/BrandAssets';
import { CURRENT_APP_RELEASE } from '../../services/appReleaseService';

export const AboutAppSection: React.FC = () => {
  return (
    <section
      aria-labelledby="dashboard-about-heading"
      className="rounded-2xl border border-gold-light/80 bg-[#FFFCF5] p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3 min-w-0">
          <MandalLogo size="sm" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="dashboard-about-heading"
                className="flex items-center gap-1.5 text-base font-bold text-maroon sm:text-lg"
              >
                <Info className="h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
                <span>ॲपबद्दल माहिती</span>
              </h3>
              <span className="rounded-md border border-gold-light bg-white px-2 py-0.5 text-[11px] font-semibold text-maroon tabular-nums">
                v{CURRENT_APP_RELEASE.version}
              </span>
            </div>
            <p className="text-sm font-semibold text-[#512D16]">
              {BRAND_TEXT.name}, {BRAND_TEXT.location}
            </p>
            <p className="text-xs sm:text-[13px] leading-relaxed text-[#6B4E3B]">
              श्री सुंदरकांड मंडळ ऊर्जानगरच्या नियमित जमा-खर्च, कार्यक्रम व्यवस्थापन, पाठ बुकिंग, भजन संग्रह, सुंदरकांड पठण आणि संगीत सेवेचे एकत्रित डिजिटल व्यासपीठ.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:w-64 shrink-0 text-xs text-[#6B4E3B]">
          <div className="flex items-start gap-2 rounded-lg border border-gold-light/70 bg-white px-3 py-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-forest" aria-hidden="true" />
            <span>भूमिका-आधारित सुरक्षित प्रवेश (Admin, Co-Admin, Member, User)</span>
          </div>
          <div className="flex items-start gap-2 rounded-lg border border-gold-light/70 bg-white px-3 py-2">
            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>केवळ मंडळाने मंजूर केलेले धार्मिक साहित्य व पारदर्शक हिशोब</span>
          </div>
          <a
            href="https://www.instagram.com/sundarkand_mandal_urjanagar/"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-lg border border-[#E8B7C8] bg-[#FFF4F7] px-3 py-2 font-medium text-[#87245F] hover:bg-[#FDE8F0] transition"
          >
            <Instagram className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">@sundarkand_mandal_urjanagar</span>
          </a>
        </div>
      </div>
    </section>
  );
};
