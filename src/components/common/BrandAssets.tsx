import React, { useState } from 'react';

export const BRAND_LOGO_SRC = '/assets/branding/shri-ram-darbar-logo.png';
export const BRAND_LOGO_WEBP_SRC = '/assets/branding/shri-ram-darbar-logo.webp';
export const BRAND_BANNER_SRC = '/assets/aistudio/IMG-20260820-WA0003.jpg_ae675380.jpeg';
export const BRAND_BANNER_WEBP_SRC = '/assets/branding/mandal-banner.webp';

export const BRAND_TEXT = {
  greeting: '॥ जय श्री राम ॥',
  name: 'सुंदरकांड मंडळ',
  location: 'ऊर्जानगर',
  motto: 'भक्ती • सेवा • समर्पण',
} as const;

interface MandalLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  alt?: string;
}

const SIZE_CLASSES: Record<NonNullable<MandalLogoProps['size']>, string> = {
  xs: 'h-8 w-8',
  sm: 'h-10 w-10',
  md: 'h-12 w-12',
  lg: 'h-16 w-16',
  xl: 'h-20 w-20',
};

export const MandalLogo: React.FC<MandalLogoProps> = ({
  size = 'md',
  className = '',
  alt = 'श्रीराम दरबार — सुंदरकांड मंडळ ऊर्जानगर अधिकृत बोधचिन्ह',
}) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full border-2 border-[#C89B3C] bg-[#FBF6E9] grid place-items-center text-[11px] font-bold text-[#6B1D1D] select-none ${className}`}
      >
        राम
      </div>
    );
  }

  return (
    <picture className={`flex shrink-0 items-center justify-center leading-none ${className}`}>
      <source srcSet={BRAND_LOGO_WEBP_SRC} type="image/webp" />
      <img
        src={BRAND_LOGO_SRC}
        alt={alt}
        width={256}
        height={256}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`block ${SIZE_CLASSES[size]} shrink-0 rounded-full object-contain drop-shadow-sm select-none`}
      />
    </picture>
  );
};
