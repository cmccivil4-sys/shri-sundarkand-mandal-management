import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bell } from 'lucide-react';
import { NotificationsPanel } from '../components/notifications/NotificationsPanel';
import { useMandalRole } from '../hooks/useMandalRole';
import { useLanguage } from '../contexts/LanguageContext';
import { canManageNotifications } from '../utils/notifications';

const Notifications: React.FC = () => {
  const { role, loading } = useMandalRole();
  const { language } = useLanguage();
  const canManage = canManageNotifications(role);

  const heading =
    language === 'en'
      ? 'Mandal Notifications'
      : language === 'hi'
        ? 'मंडल सूचनाएं'
        : 'मंडळ सूचना व निवेदने';
  const subtitle = canManage
    ? language === 'en'
      ? 'Admin and Co-Admin can publish, pin, edit, or delete notifications for all members and users.'
      : language === 'hi'
        ? 'Admin और Co-Admin सभी सदस्यों और उपयोगकर्ताओं के लिए सूचनाएं बना, पिन, संपादित या हटा सकते हैं।'
        : 'Admin आणि Co-Admin सर्व सभासद व वापरकर्त्यांसाठी सूचना तयार, पिन, संपादित किंवा हटवू शकतात.'
    : language === 'en'
      ? 'Important announcements posted by Mandal Admin and Co-Admin (read-only).'
      : language === 'hi'
        ? 'मंडल Admin और Co-Admin द्वारा जारी महत्वपूर्ण सूचनाएं (केवल देखने के लिए)।'
        : 'मंडळ Admin व Co-Admin कडून प्रसिद्ध केलेल्या महत्त्वाच्या सूचना (केवळ पाहण्यासाठी).';
  const backLabel =
    language === 'en'
      ? 'Back to Dashboard'
      : language === 'hi'
        ? 'डैशबोर्ड पर वापस जाएं'
        : 'Dashboard वर परत जा';

  return (
    <div data-no-translate className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold-light bg-cream px-4 py-4 sm:px-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-maroon bg-maroon text-[#FFF9EC]">
            <Bell className="h-5 w-5 text-gold-light" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-maroon sm:text-xl">{heading}</h2>
            <p className="mt-0.5 text-xs text-[#6B4E3B] sm:text-sm">{subtitle}</p>
          </div>
        </div>

        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-lg border border-gold-light bg-white px-3 py-1.5 text-xs font-semibold text-maroon transition hover:bg-cream-deep sm:text-sm"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{backLabel}</span>
        </Link>
      </div>

      <section className="rounded-2xl border-2 border-[#D7AD52] bg-gradient-to-r from-[#FFF9EA] via-[#FFFDF7] to-[#FAF0D4] p-4 shadow-sm sm:p-5">
        {loading ? (
          <p className="py-4 text-sm text-[#6B4E3B]">
            {language === 'en' ? 'Loading…' : language === 'hi' ? 'लोड हो रहा है…' : 'लोड होत आहे…'}
          </p>
        ) : (
          <NotificationsPanel role={role} />
        )}
      </section>
    </div>
  );
};

export default Notifications;
