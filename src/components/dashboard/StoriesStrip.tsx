import React from 'react';
import { Link } from 'react-router-dom';
import {
  BellRing,
  BookOpen,
  CalendarClock,
  CalendarDays,
  Instagram,
  Music2,
  PhoneCall,
} from 'lucide-react';
import type { AppLanguage } from '../../utils/i18n';

interface StoriesStripProps {
  language: AppLanguage;
  upcomingEventCount: number;
  unreadNoticeCount: number;
}

interface StoryItem {
  id: string;
  label: string;
  to?: string;
  href?: string;
  badgeCount?: number;
  accentRing: boolean;
  icon: React.ReactNode;
  iconBg: string;
}

export const StoriesStrip: React.FC<StoriesStripProps> = ({
  language,
  upcomingEventCount,
  unreadNoticeCount,
}) => {
  const isEn = language === 'en';
  const isHi = language === 'hi';

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const items: Array<StoryItem & { scrollTargetId?: string }> = [
    {
      id: 'path',
      label: isEn ? 'Path Booking' : isHi ? 'पाठ बुकिंग' : 'पाठ बुकिंग',
      to: '/programs#path-booking',
      accentRing: true,
      iconBg: 'bg-[#FFF5E4] text-[#8B251E]',
      icon: <CalendarClock className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'notices',
      label: isEn ? 'Notices' : isHi ? 'सूचनाएँ' : 'सूचना',
      scrollTargetId: 'dashboard-box-notifications',
      badgeCount: unreadNoticeCount > 0 ? unreadNoticeCount : undefined,
      accentRing: unreadNoticeCount > 0,
      iconBg: 'bg-[#FDF0ED] text-[#9A2A1D]',
      icon: <BellRing className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'events',
      label: isEn ? 'Events' : isHi ? 'कार्यक्रम' : 'कार्यक्रम',
      scrollTargetId: 'dashboard-box-events',
      badgeCount: upcomingEventCount > 0 ? upcomingEventCount : undefined,
      accentRing: upcomingEventCount > 0,
      iconBg: 'bg-[#F4F7F2] text-[#285943]',
      icon: <CalendarDays className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'music',
      label: isEn ? 'Music' : isHi ? 'संगीत' : 'संगीत',
      to: '/music',
      accentRing: true,
      iconBg: 'bg-[#FFF7E6] text-[#9E4A08]',
      icon: <Music2 className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'bhajans',
      label: isEn ? 'Bhajans' : isHi ? 'भजन' : 'भजन संग्रह',
      to: '/bhajans',
      accentRing: false,
      iconBg: 'bg-[#F8F3EB] text-[#6E1A1D]',
      icon: <BookOpen className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'contact',
      label: isEn ? 'Contact' : isHi ? 'संपर्क' : 'संपर्क',
      to: '/contact',
      accentRing: false,
      iconBg: 'bg-[#F5F2ED] text-[#4A3B32]',
      icon: <PhoneCall className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
    {
      id: 'instagram',
      label: 'Instagram',
      href: 'https://www.instagram.com/sundarkand_mandal_urjanagar/',
      accentRing: true,
      iconBg: 'bg-gradient-to-br from-[#833AB4] via-[#C13584] to-[#F77737] text-white',
      icon: <Instagram className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />,
    },
  ];

  const renderInner = (item: StoryItem) => (
    <>
      <div
        className={`relative rounded-full p-[2.5px] transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${
          item.accentRing ? 'ig-story-ring' : 'ig-story-ring-muted'
        }`}
      >
        <div className="rounded-full bg-white p-[2.5px]">
          <div
            className={`flex h-[54px] w-[54px] items-center justify-center rounded-full sm:h-[62px] sm:w-[62px] ${item.iconBg}`}
          >
            {item.icon}
          </div>
        </div>
        {item.badgeCount !== undefined && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[20px] items-center justify-center rounded-full bg-maroon px-1.5 py-0.5 text-[10px] font-bold leading-none text-white ring-2 ring-white tabular-nums">
            {item.badgeCount > 9 ? '9+' : item.badgeCount}
          </span>
        )}
      </div>
      <span className="max-w-[74px] truncate text-[11.5px] font-medium leading-tight text-[#3D2E25] group-hover:text-maroon sm:max-w-[82px] sm:text-xs">
        {item.label}
      </span>
    </>
  );

  return (
    <section
      aria-label={isEn ? 'Quick Highlights' : isHi ? 'मुख्य शॉर्टकट' : 'प्रमुख झलक'}
      data-testid="dashboard-stories-strip"
      data-no-translate
      className="-mx-3 border-b border-[#EAE2D3] bg-white px-3 py-3.5 sm:mx-0 sm:rounded-2xl sm:border sm:px-5 sm:py-4"
    >
      <div className="no-scrollbar flex items-start gap-4 overflow-x-auto pb-0.5 sm:gap-5">
        {items.map((item) => {
          const commonCls =
            'group flex shrink-0 flex-col items-center gap-1.5 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-maroon/40 focus-visible:rounded-xl';

          if (item.href) {
            return (
              <a
                key={item.id}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={commonCls}
              >
                {renderInner(item)}
              </a>
            );
          }

          if (item.scrollTargetId) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.scrollTargetId!)}
                className={commonCls}
              >
                {renderInner(item)}
              </button>
            );
          }

          return (
            <Link key={item.id} to={item.to ?? '/dashboard'} className={commonCls}>
              {renderInner(item)}
            </Link>
          );
        })}
      </div>
    </section>
  );
};
