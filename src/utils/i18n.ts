import type { V2TabKey } from './rolePermissions';
import { EXTRA_PHRASE_TRANSLATIONS } from './i18nExtraPhrases';

export type AppLanguage = 'mr' | 'hi' | 'en';

export const APP_LANGUAGE_STORAGE_KEY = 'mandal_app_language';

export interface AppLanguageOption {
  code: AppLanguage;
  nativeLabel: string;
  shortLabel: string;
  englishName: string;
}

export const APP_LANGUAGE_OPTIONS: ReadonlyArray<AppLanguageOption> = [
  { code: 'mr', nativeLabel: 'मराठी', shortLabel: 'मराठी', englishName: 'Marathi' },
  { code: 'hi', nativeLabel: 'हिंदी', shortLabel: 'हिंदी', englishName: 'Hindi' },
  { code: 'en', nativeLabel: 'English', shortLabel: 'EN', englishName: 'English' },
];

export function normalizeAppLanguage(value: unknown): AppLanguage {
  if (value === 'hi' || value === 'en' || value === 'mr') {
    return value;
  }
  return 'mr';
}


export function getPreferredAppLanguage(userMetadata: unknown): AppLanguage {
  if (!userMetadata || typeof userMetadata !== 'object') return 'mr';
  const preferred = (userMetadata as { preferred_language?: unknown }).preferred_language;
  return normalizeAppLanguage(preferred);
}

export function getCalendarLanguageForApp(lang: AppLanguage): 'mr' | 'en' {
  return lang === 'en' ? 'en' : 'mr';
}

export const TAB_LABELS: Record<V2TabKey, Record<AppLanguage, string>> = {
  dashboard: { mr: 'Dashboard', hi: 'डैशबोर्ड', en: 'Dashboard' },
  transactions: {
    mr: 'जमा-खर्च व्यवस्थापन',
    hi: 'आय-व्यय प्रबंधन',
    en: 'Income & Expense',
  },
  reports: {
    mr: 'मासिक नोंदी आणि अहवाल',
    hi: 'मासिक प्रविष्टियाँ और रिपोर्ट',
    en: 'Monthly Reports',
  },
  programs: {
    mr: 'कार्यक्रम व्यवस्थापन',
    hi: 'कार्यक्रम प्रबंधन',
    en: 'Programs & Booking',
  },
  bhajans: { mr: 'भजन संग्रह', hi: 'भजन संग्रह', en: 'Bhajan Collection' },
  music: { mr: 'संगीत', hi: 'संगीत', en: 'Music' },
  members: { mr: 'सभासद व्यवस्थापन', hi: 'सदस्य प्रबंधन', en: 'Members' },
  settings: { mr: 'Settings', hi: 'सेटिंग्स', en: 'Settings' },
};

const ROUTE_TAB_MAP: Record<string, V2TabKey> = {
  '/dashboard': 'dashboard',
  '/transactions': 'transactions',
  '/income': 'transactions',
  '/expenses': 'transactions',
  '/reports': 'reports',
  '/programs': 'programs',
  '/bhajans': 'bhajans',
  '/music': 'music',
  '/members': 'members',
  '/settings': 'settings',
};

export function getRouteHeaderTitle(pathname: string, lang: AppLanguage): string {
  if (pathname === '/backup') {
    return lang === 'en'
      ? 'Cloud Backup & Export'
      : lang === 'hi'
        ? 'क्लाउड बैकअप और निर्यात'
        : 'Cloud Backup व Export';
  }
  if (pathname === '/notifications') {
    return lang === 'en'
      ? 'Notifications'
      : lang === 'hi'
        ? 'सूचनाएं (Notifications)'
        : 'सूचना (Notifications)';
  }
  if (pathname === '/contact') {
    return lang === 'en'
      ? 'Contact Us'
      : lang === 'hi'
        ? 'संपर्क करें'
        : 'संपर्क करा';
  }
  const tabKey = ROUTE_TAB_MAP[pathname];
  if (tabKey) return TAB_LABELS[tabKey][lang];
  return lang === 'en'
    ? 'Sundarkand Mandal, Urjanagar'
    : lang === 'hi'
      ? 'सुंदरकांड मंडल, ऊर्जानगर'
      : 'सुंदरकांड मंडळ, ऊर्जानगर';
}

export const LANGUAGE_UI_STRINGS: Record<
  AppLanguage,
  {
    selectorAria: string;
    sectionTitle: string;
    sectionSubtitle: string;
    currentLabel: string;
    savedNote: string;
    helpText: string;
    pinButton: string;
    pinAria: string;
    signOut: string;
    openSidebar: string;
    closeSidebar: string;
    mainNav: string;
  }
> = {
  mr: {
    selectorAria: 'भाषा निवडा',
    sectionTitle: 'भाषा (Language)',
    sectionSubtitle: 'संपूर्ण ॲपची भाषा बदला — मराठी, हिंदी किंवा English.',
    currentLabel: 'सध्याची भाषा',
    savedNote: 'निवडलेली भाषा या डिव्हाइसवर लगेच जतन केली जाते.',
    helpText: 'तुम्ही वरील बारमध्ये "माझा PIN" शेजारी किंवा येथे Settings मधून कधीही भाषा बदलू शकता.',
    pinButton: 'माझा PIN',
    pinAria: 'माझा सुरक्षा PIN',
    signOut: 'Sign out',
    openSidebar: 'साइडबार उघडा',
    closeSidebar: 'साइडबार बंद करा',
    mainNav: 'मुख्य नेव्हिगेशन',
  },
  hi: {
    selectorAria: 'भाषा चुनें',
    sectionTitle: 'भाषा (Language)',
    sectionSubtitle: 'पूरे ऐप की भाषा बदलें — मराठी, हिंदी या English।',
    currentLabel: 'वर्तमान भाषा',
    savedNote: 'चुनी गई भाषा इस डिवाइस पर तुरंत सहेजी जाती है।',
    helpText: 'आप ऊपर "मेरा PIN" के पास या यहाँ Settings में कभी भी भाषा बदल सकते हैं।',
    pinButton: 'मेरा PIN',
    pinAria: 'मेरा सुरक्षा PIN',
    signOut: 'लॉग आउट',
    openSidebar: 'साइडबार खोलें',
    closeSidebar: 'साइडबार बंद करें',
    mainNav: 'मुख्य नेविगेशन',
  },
  en: {
    selectorAria: 'Select language',
    sectionTitle: 'Language (भाषा)',
    sectionSubtitle: 'Switch the entire app between Marathi, Hindi, and English.',
    currentLabel: 'Current language',
    savedNote: 'Your language preference is saved immediately on this device.',
    helpText: 'You can change the language anytime beside "My PIN" in the header or here in Settings.',
    pinButton: 'My PIN',
    pinAria: 'My Security PIN',
    signOut: 'Sign out',
    openSidebar: 'Open sidebar',
    closeSidebar: 'Close sidebar',
    mainNav: 'Main navigation',
  },
};

export interface PhraseEntry {
  hi: string;
  en: string;
}

/**
 * Exact Marathi -> Hindi / English dictionary for whole-app UI translation.
 * Keys are trimmed Marathi strings as rendered in components.
 */
export const PHRASE_TRANSLATIONS: Record<string, PhraseEntry> = {
  // Brand & common
  '॥ जय श्री राम ॥': { hi: '॥ जय श्री राम ॥', en: '|| Jai Shri Ram ||' },
  '॥ श्री गणेशाय नमः ॥': { hi: '॥ श्री गणेशाय नमः ॥', en: '|| Shri Ganeshaya Namah ||' },
  'सुंदरकांड मंडळ': { hi: 'सुंदरकांड मंडल', en: 'Sundarkand Mandal' },
  'श्री सुंदरकांड मंडळ': { hi: 'श्री सुंदरकांड मंडल', en: 'Shri Sundarkand Mandal' },
  'श्री सुंदरकांड मंडळ मंदिर, ऊर्जानगर': {
    hi: 'श्री सुंदरकांड मंडल मंदिर, ऊर्जानगर',
    en: 'Shri Sundarkand Mandal Temple, Urjanagar',
  },
  'सुंदरकांड मंडळ, ऊर्जानगर': {
    hi: 'सुंदरकांड मंडल, ऊर्जानगर',
    en: 'Sundarkand Mandal, Urjanagar',
  },
  ऊर्जानगर: { hi: 'ऊर्जानगर', en: 'Urjanagar' },
  'भक्ती • सेवा • समर्पण': { hi: 'भक्ति • सेवा • समर्पण', en: 'Devotion • Service • Dedication' },
  Dashboard: { hi: 'डैशबोर्ड', en: 'Dashboard' },
  Settings: { hi: 'सेटिंग्स', en: 'Settings' },
  'Sign out': { hi: 'लॉग आउट', en: 'Sign out' },
  'Sign in': { hi: 'साइन इन', en: 'Sign in' },
  'Create account': { hi: 'खाता बनाएं', en: 'Create account' },
  'माझा PIN': { hi: 'मेरा PIN', en: 'My PIN' },
  'माझा सुरक्षा PIN': { hi: 'मेरा सुरक्षा PIN', en: 'My Security PIN' },
  'साइडबार उघडा': { hi: 'साइडबार खोलें', en: 'Open sidebar' },
  'साइडबार बंद करा': { hi: 'साइडबार बंद करें', en: 'Close sidebar' },
  'मुख्य नेव्हिगेशन': { hi: 'मुख्य नेविगेशन', en: 'Main navigation' },

  // Main navigation & headers
  'जमा-खर्च व्यवस्थापन': { hi: 'आय-व्यय प्रबंधन', en: 'Income & Expense' },
  'मासिक नोंदी आणि अहवाल': { hi: 'मासिक प्रविष्टियाँ और रिपोर्ट', en: 'Monthly Reports' },
  'कार्यक्रम व्यवस्थापन': { hi: 'कार्यक्रम प्रबंधन', en: 'Programs & Booking' },
  'भजन संग्रह': { hi: 'भजन संग्रह', en: 'Bhajan Collection' },
  संगीत: { hi: 'संगीत', en: 'Music' },
  'सभासद व्यवस्थापन': { hi: 'सदस्य प्रबंधन', en: 'Members' },
  'Cloud Backup व Export': { hi: 'क्लाउड बैकअप और निर्यात', en: 'Cloud Backup & Export' },

  // Common actions & states
  'मागे जा': { hi: 'वापस जाएं', en: 'Back' },
  मागे: { hi: 'पीछे', en: 'Back' },
  'रद्द करा': { hi: 'रद्द करें', en: 'Cancel' },
  रद्द: { hi: 'रद्द', en: 'Cancel' },
  'जतन करा': { hi: 'सहेजें', en: 'Save' },
  'जतन होत आहे…': { hi: 'सहेजा जा रहा है…', en: 'Saving…' },
  'अपडेट करा': { hi: 'अपडेट करें', en: 'Update' },
  'हटवा': { hi: 'हटाएं', en: 'Delete' },
  'हटवत आहे…': { hi: 'हटाया जा रहा है…', en: 'Deleting…' },
  'संपादित': { hi: 'संपादित करें', en: 'Edit' },
  'संपादित करा': { hi: 'संपादित करें', en: 'Edit' },
  'बंद करा': { hi: 'बंद करें', en: 'Close' },
  बंद: { hi: 'बंद', en: 'Closed' },
  'शेअर करा': { hi: 'शेयर करें', en: 'Share' },
  शेअर: { hi: 'शेयर', en: 'Share' },
  'पूर्ण तपशील': { hi: 'पूरा विवरण', en: 'Full Details' },
  'तपशील पहा →': { hi: 'विवरण देखें →', en: 'View Details →' },
  'रिफ्रेश करा': { hi: 'रिफ्रेश करें', en: 'Refresh' },
  रीफ्रेश: { hi: 'रिफ्रेश', en: 'Refresh' },
  'माहिती रिफ्रेश करा': { hi: 'जानकारी रिफ्रेश करें', en: 'Refresh Data' },
  'पुन्हा प्रयत्न करा': { hi: 'पुनः प्रयास करें', en: 'Try Again' },
  'लोड होत आहे…': { hi: 'लोड हो रहा है…', en: 'Loading…' },
  'पृष्ठ लोड होत आहे…': { hi: 'पृष्ठ लोड हो रहा है…', en: 'Loading page…' },
  'प्रवेश तपासत आहे…': { hi: 'प्रवेश जांच रहे हैं…', en: 'Checking access…' },
  'प्रक्रिया…': { hi: 'प्रक्रिया चल रही है…', en: 'Processing…' },
  'पाठवत आहे…': { hi: 'भेज रहे हैं…', en: 'Sending…' },
  'कृपया थांबा…': { hi: 'कृपया प्रतीक्षा करें…', en: 'Please wait…' },
  'प्रवेश प्रतिबंधित': { hi: 'प्रवेश प्रतिबंधित', en: 'Access Restricted' },
  'Dashboard वर परत जा': { hi: 'डैशबोर्ड पर वापस जाएं', en: 'Back to Dashboard' },
  'पृष्ठ सापडले नाही': { hi: 'पृष्ठ नहीं मिला', en: 'Page not found' },
  'पृष्ठ पुन्हा लोड करा': { hi: 'पृष्ठ पुनः लोड करें', en: 'Reload Page' },
  'शोध...': { hi: 'खोजें...', en: 'Search...' },
  '-- निवडा --': { hi: '-- चुनें --', en: '-- Select --' },
  'सर्व निवडा': { hi: 'सभी चुनें', en: 'Select All' },
  'निवड काढा': { hi: 'चयन हटाएं', en: 'Clear Selection' },
  सर्व: { hi: 'सभी', en: 'All' },
  आज: { hi: 'आज', en: 'Today' },
  'मागील महिना': { hi: 'पिछला महीना', en: 'Previous Month' },
  'पुढील महिना': { hi: 'अगला महीना', en: 'Next Month' },
  'खालीलपैकी आवश्यक विभागावर क्लिक करून उघडा.': {
    hi: 'नीचे दिए गए आवश्यक अनुभाग पर क्लिक करके खोलें।',
    en: 'Click a section below to open it.',
  },
  'खालीलपैकी आवश्यक विभागावर क्लिक करून सेटिंग्ज स्वतंत्र पानावर उघडा.': {
    hi: 'नीचे दिए गए अनुभाग पर क्लिक करके सेटिंग्स को अलग पृष्ठ पर खोलें।',
    en: 'Click a section below to open its settings on a separate page.',
  },

  // PIN verification modal
  'सुरक्षा PIN पडताळणी': { hi: 'सुरक्षा PIN सत्यापन', en: 'Security PIN Verification' },
  '६ अंकी PIN सेट करा': { hi: '6 अंकों का PIN सेट करें', en: 'Set 6-Digit PIN' },
  'माझा सुरक्षा PIN बदला': { hi: 'मेरा सुरक्षा PIN बदलें', en: 'Change My Security PIN' },
  'सुरक्षा PIN': { hi: 'सुरक्षा PIN', en: 'Security PIN' },
  'PIN स्थिती तपासत आहे…': { hi: 'PIN स्थिति जांच रहे हैं…', en: 'Checking PIN status…' },
  '६ अंकी PIN *': { hi: '6 अंकों का PIN *', en: '6-Digit PIN *' },
  'सध्याचा ६ अंकी PIN *': { hi: 'वर्तमान 6 अंकों का PIN *', en: 'Current 6-Digit PIN *' },
  'नवीन ६ अंकी PIN *': { hi: 'नया 6 अंकों का PIN *', en: 'New 6-Digit PIN *' },
  'नवीन PIN पुन्हा टाका *': { hi: 'नया PIN दोबारा दर्ज करें *', en: 'Confirm New PIN *' },
  'PIN पडताळा व पुढे जा': { hi: 'PIN सत्यापित करें और आगे बढ़ें', en: 'Verify PIN & Continue' },
  'पडताळत आहे…': { hi: 'सत्यापित कर रहे हैं…', en: 'Verifying…' },
  'PIN बदला': { hi: 'PIN बदलें', en: 'Change PIN' },
  'PIN सेट करा व जतन करा': { hi: 'PIN सेट करें और सहेजें', en: 'Set PIN & Save' },
  'PIN सेट करा': { hi: 'PIN सेट करें', en: 'Set PIN' },
  'सध्याचा PIN नेमका ६ अंकी टाका.': { hi: 'वर्तमान PIN ठीक 6 अंकों का दर्ज करें।', en: 'Enter your exact 6-digit current PIN.' },
  'नवीन PIN नेमका ६ अंकी असावा.': { hi: 'नया PIN ठीक 6 अंकों का होना चाहिए।', en: 'New PIN must be exactly 6 digits.' },
  'पुष्टी PIN नेमका ६ अंकी टाका.': { hi: 'पुष्टि PIN ठीक 6 अंकों का दर्ज करें।', en: 'Confirm PIN must be exactly 6 digits.' },
  'नवीन PIN आणि पुष्टी PIN जुळत नाहीत.': { hi: 'नया PIN और पुष्टि PIN मेल नहीं खाते।', en: 'New PIN and confirm PIN do not match.' },

  // AuthGate
  'हिशोब व्यवस्थापन': { hi: 'हिसाब प्रबंधन', en: 'Accounts Management' },
  'आपल्या खात्यात सुरक्षितपणे प्रवेश करा.': { hi: 'अपने खाते में सुरक्षित रूप से प्रवेश करें।', en: 'Sign in securely to your account.' },
  'मंडळाचे नवीन खाते तयार करा.': { hi: 'मंडल का नया खाता बनाएं।', en: 'Create a new Mandal account.' },
  'प्रवेश (Sign In)': { hi: 'प्रवेश (Sign In)', en: 'Sign In' },
  'नोंदणी (Register)': { hi: 'पंजीकरण (Register)', en: 'Register' },
  'पूर्ण नाव': { hi: 'पूरा नाम', en: 'Full Name' },
  'आपले पूर्ण नाव प्रविष्ट करा': { hi: 'अपना पूरा नाम दर्ज करें', en: 'Enter your full name' },
  ईमेल: { hi: 'ईमेल', en: 'Email' },
  पासवर्ड: { hi: 'पासवर्ड', en: 'Password' },
  'किमान 8 अक्षरांचा पासवर्ड': { hi: 'कम से कम 8 अक्षरों का पासवर्ड', en: 'At least 8 characters' },
  'OTP कोड': { hi: 'OTP कोड', en: 'OTP Code' },
  '6 अंकी OTP कोड प्रविष्ट करा': { hi: '6 अंकों का OTP कोड दर्ज करें', en: 'Enter 6-digit OTP code' },
  'नवीन पासवर्ड': { hi: 'नया पासवर्ड', en: 'New Password' },
  'किमान 8 अक्षरांचा नवीन पासवर्ड': { hi: 'कम से कम 8 अक्षरों का नया पासवर्ड', en: 'New password (min 8 chars)' },
  'नवीन पासवर्ड पुन्हा टाका (Confirm Password)': { hi: 'नया पासवर्ड दोबारा दर्ज करें', en: 'Confirm New Password' },
  'तोच पासवर्ड पुन्हा प्रविष्ट करा': { hi: 'वही पासवर्ड दोबारा दर्ज करें', en: 'Re-enter the same password' },
  'पासवर्ड विसरलात?': { hi: 'पासवर्ड भूल गए?', en: 'Forgot password?' },
  'आधीच OTP मिळाला आहे? येथे प्रविष्ट करा': { hi: 'पहले ही OTP मिल गया? यहाँ दर्ज करें', en: 'Already have an OTP? Enter here' },
  'पुन्हा OTP पाठवा': { hi: 'OTP दोबारा भेजें', en: 'Resend OTP' },
  'OTP पाठवा': { hi: 'OTP भेजें', en: 'Send OTP' },
  'ईमेल OTP Verify करा': { hi: 'ईमेल OTP सत्यापित करें', en: 'Verify Email OTP' },
  'OTP पडताळणी करा': { hi: 'OTP सत्यापित करें', en: 'Verify OTP' },
  'नवीन पासवर्ड जतन करा': { hi: 'नया पासवर्ड सहेजें', en: 'Save New Password' },
  'Sign in कडे परत जा': { hi: 'साइन इन पर वापस जाएं', en: 'Back to Sign in' },
  'नवीन खाते तयार करा': { hi: 'नया खाता बनाएं', en: 'Create new account' },
  'आधीच खाते आहे? Sign in': { hi: 'पहले से खाता है? साइन इन करें', en: 'Already have an account? Sign in' },
  'प्रवेश स्थिती तपासत आहे…': { hi: 'प्रवेश स्थिति जांच रहे हैं…', en: 'Checking access status…' },
  'पदनाम मंजुरी प्रलंबित': { hi: 'पदनाम स्वीकृति लंबित', en: 'Role Approval Pending' },
  'मंजुरी स्थिती तपासा': { hi: 'स्वीकृति स्थिति जांचें', en: 'Check Approval Status' },
  'नोंदणीकृत ईमेलवर पासवर्ड रीसेट OTP कोड पाठवू.': {
    hi: 'पंजीकृत ईमेल पर पासवर्ड रीसेट OTP कोड भेजेंगे।',
    en: 'We will send a password reset OTP to your registered email.',
  },
  'पासवर्ड लपवा': { hi: 'पासवर्ड छिपाएं', en: 'Hide password' },
  'पासवर्ड दाखवा': { hi: 'पासवर्ड दिखाएं', en: 'Show password' },
  'खाते प्रवेश पर्याय': { hi: 'खाता प्रवेश विकल्प', en: 'Account access options' },

  // Settings
  सेटिंग्ज: { hi: 'सेटिंग्स', en: 'Settings' },
  'भाषा (Language)': { hi: 'भाषा (Language)', en: 'Language (भाषा)' },
  'प्रोफाइल': { hi: 'प्रोफ़ाइल', en: 'Profile' },
  'माझे प्रोफाइल': { hi: 'मेरी प्रोफ़ाइल', en: 'My Profile' },
  'नाव, मोबाईल क्रमांक, ईमेल आणि पासवर्ड बदला.': {
    hi: 'नाम, मोबाइल नंबर, ईमेल और पासवर्ड बदलें।',
    en: 'Update your name, mobile number, email, and password.',
  },
  'ॲप अपडेट': { hi: 'ऐप अपडेट', en: 'App Updates' },
  'ॲप आवृत्ती व अपडेट सूचना': { hi: 'ऐप संस्करण और अपडेट सूचना', en: 'App Version & Updates' },
  'सध्याची आवृत्ती व नवीनतम बदलांची माहिती.': {
    hi: 'वर्तमान संस्करण और नवीनतम बदलावों की जानकारी।',
    en: 'Current app version and latest release notes.',
  },
  'व्यवस्थापन दुवे': { hi: 'प्रबंधन लिंक', en: 'Management Links' },
  'व्यवस्थापन दुवे (Co-Admin)': { hi: 'प्रबंधन लिंक (Co-Admin)', en: 'Management Links (Co-Admin)' },
  'मंडळ सेटिंग्ज': { hi: 'मंडल सेटिंग्स', en: 'Mandal Settings' },
  'मंडळ व अहवाल सेटिंग्ज': { hi: 'मंडल और रिपोर्ट सेटिंग्स', en: 'Mandal & Report Settings' },
  'मंडळाची माहिती, डीफॉल्ट पेमेंट मोड/खाते प्रकार आणि PDF/Excel अहवाल पर्याय.': {
    hi: 'मंडल की जानकारी, डिफ़ॉल्ट भुगतान मोड/खाता प्रकार और PDF/Excel रिपोर्ट विकल्प।',
    en: 'Mandal info, default payment mode/account scope, and PDF/Excel export options.',
  },
  'रीसेट / PIN': { hi: 'रीसेट / PIN', en: 'Reset / PIN' },
  'फॅक्टरी डेटा रीसेट व सुरक्षा PIN': { hi: 'फ़ैक्टरी डेटा रीसेट और सुरक्षा PIN', en: 'Factory Reset & Security PIN' },
  'Admin सुरक्षा PIN व्यवस्थापित करा किंवा मंडळ सेटिंग्ज व स्थानिक कॅशे डीफॉल्टवर आणा.': {
    hi: 'Admin सुरक्षा PIN प्रबंधित करें या मंडल सेटिंग्स और स्थानीय कैश रीसेट करें।',
    en: 'Manage Admin security PIN or reset Mandal settings and local cache to defaults.',
  },
  'सेटिंग्ज जतन करा': { hi: 'सेटिंग्स सहेजें', en: 'Save Settings' },
  'डीफॉल्ट पुनर्संचयित करा': { hi: 'डिफ़ॉल्ट पुनर्स्थापित करें', en: 'Restore Defaults' },
  'मंडळाचे नाव (PDF व Excel अहवाल शीर्षकासाठी) *': {
    hi: 'मंडल का नाम (PDF और Excel रिपोर्ट शीर्षक के लिए) *',
    en: 'Mandal Name (for PDF & Excel report header) *',
  },
  'नोंदणी क्रमांक (ऐच्छिक)': { hi: 'पंजीकरण संख्या (वैकल्पिक)', en: 'Registration Number (Optional)' },
  'पत्ता / ठिकाण (ऐच्छिक)': { hi: 'पता / स्थान (वैकल्पिक)', en: 'Address / Location (Optional)' },
  'डीफॉल्ट पेमेंट मोड (नवीन नोंदींसाठी)': {
    hi: 'डिफ़ॉल्ट भुगतान मोड (नई प्रविष्टियों के लिए)',
    en: 'Default Payment Mode (for new entries)',
  },
  'डीफॉल्ट खाते प्रकार (नवीन नोंदींसाठी)': {
    hi: 'डिफ़ॉल्ट खाता प्रकार (नई प्रविष्टियों के लिए)',
    en: 'Default Account Scope (for new entries)',
  },
  'अहवाल व Export पर्याय': { hi: 'रिपोर्ट और निर्यात विकल्प', en: 'Report & Export Options' },
  'PDF व Excel सारांशात पेमेंट मोडनुसार (रोख / बँक / UPI) विभागणी समाविष्ट करा': {
    hi: 'PDF और Excel सारांश में भुगतान मोड (नकद / बैंक / UPI) विभाजन शामिल करें',
    en: 'Include payment mode breakdown (Cash / Bank / UPI) in PDF & Excel exports',
  },
  'सेटिंग्ज लोड होत आहेत…': { hi: 'सेटिंग्स लोड हो रही हैं…', en: 'Loading settings…' },
  'ही मंडळ सेटिंग्ज फक्त प्रशासक बदलू शकतात. आपण सध्याची माहिती पाहू शकता.': {
    hi: 'ये मंडल सेटिंग्स केवल प्रशासक बदल सकते हैं। आप वर्तमान जानकारी देख सकते हैं।',
    en: 'Only Admins can edit Mandal settings. You can view the current values.',
  },
  'सेटिंग्ज व स्थानिक कॅशे रीसेट': { hi: 'सेटिंग्स और स्थानीय कैश रीसेट', en: 'Reset Settings & Local Cache' },
  'सेटिंग्ज व स्थानिक कॅशे रीसेट करा': { hi: 'सेटिंग्स और स्थानीय कैश रीसेट करें', en: 'Reset Settings & Local Cache' },
  'Factory Reset सुरक्षा PIN': { hi: 'फ़ैक्टरी रीसेट सुरक्षा PIN', en: 'Factory Reset Security PIN' },
  'पासवर्ड बदला': { hi: 'पासवर्ड बदलें', en: 'Change Password' },

  // Dashboard
  'डॅशबोर्ड लोड होत आहे…': { hi: 'डैशबोर्ड लोड हो रहा है…', en: 'Loading dashboard…' },
  'डॅशबोर्ड रिफ्रेश करा': { hi: 'डैशबोर्ड रिफ्रेश करें', en: 'Refresh dashboard' },
  'एकूण जमा': { hi: 'कुल आय', en: 'Total Income' },
  'एकूण खर्च': { hi: 'कुल व्यय', en: 'Total Expense' },
  'निव्वळ शिल्लक': { hi: 'शुद्ध शेष', en: 'Net Balance' },
  शिल्लक: { hi: 'शेष', en: 'Balance' },
  'चालू महिना': { hi: 'वर्तमान महीना', en: 'Current Month' },
  सर्वकालीन: { hi: 'सर्वकालिक', en: 'All Time' },
  'आगामी कार्यक्रम (Upcoming Events)': { hi: 'आगामी कार्यक्रम (Upcoming Events)', en: 'Upcoming Events' },
  'व्यवस्थापित करा': { hi: 'प्रबंधित करें', en: 'Manage' },
  'पुढील मंडळ कार्यक्रम': { hi: 'अगला मंडल कार्यक्रम', en: 'Next Mandal Program' },
  'सध्या कोणतेही आगामी कार्यक्रम नोंदवलेले नाहीत.': {
    hi: 'वर्तमान में कोई आगामी कार्यक्रम दर्ज नहीं है।',
    en: 'No upcoming programs scheduled right now.',
  },
  'संक्षिप्त आढावा:': { hi: 'संक्षिप्त विवरण:', en: 'Summary:' },
  'सुंदरकांड पाठ बुकिंग': { hi: 'सुंदरकांड पाठ बुकिंग', en: 'Sundarkand Path Booking' },
  'पाठ बुकिंग करा': { hi: 'पाठ बुकिंग करें', en: 'Book a Path' },
  'जलद व्यवस्थापन (Quick Actions)': { hi: 'त्वरित प्रबंधन (Quick Actions)', en: 'Quick Actions' },
  'स्वतंत्र आर्थिक सारांश': { hi: 'अलग वित्तीय सारांश', en: 'Separate Financial Summary' },
  'कॅलेंडरमध्ये पहा': { hi: 'कैलेंडर में देखें', en: 'View in Calendar' },

  // Accounting / Income / Expenses / Ledger
  'जमा व्यवस्थापन (नियमित)': { hi: 'आय प्रबंधन (नियमित)', en: 'Income Management (Regular)' },
  'खर्च व्यवस्थापन (नियमित)': { hi: 'व्यय प्रबंधन (नियमित)', en: 'Expense Management (Regular)' },
  'जमा व्यवस्थापन': { hi: 'आय प्रबंधन', en: 'Income Management' },
  'खर्च व्यवस्थापन': { hi: 'व्यय प्रबंधन', en: 'Expense Management' },
  'नवीन नियमित जमा नोंद जोडा': { hi: 'नई नियमित आय प्रविष्टि जोड़ें', en: 'Add New Regular Income' },
  'नियमित जमा नोंदी यादी': { hi: 'नियमित आय प्रविष्टियाँ सूची', en: 'Regular Income Ledger' },
  'नवीन नियमित खर्च नोंद सादर करा': { hi: 'नई नियमित व्यय प्रविष्टि जमा करें', en: 'Submit New Regular Expense' },
  'नियमित खर्च नोंदी यादी व मंजुरी': { hi: 'नियमित व्यय सूची और स्वीकृति', en: 'Regular Expense Ledger & Approvals' },
  'नवीन जमा नोंद जोडा': { hi: 'नई आय प्रविष्टि जोड़ें', en: 'Add New Income' },
  'जमा नोंदी यादी': { hi: 'आय प्रविष्टियाँ सूची', en: 'Income Ledger' },
  'नवीन खर्च नोंद सादर करा': { hi: 'नई व्यय प्रविष्टि जमा करें', en: 'Submit New Expense' },
  'खर्च नोंदी यादी व मंजुरी': { hi: 'व्यय सूची और स्वीकृति', en: 'Expense Ledger & Approvals' },
  'नियमित देणगी, वर्गणी व दानपेटी जमा नोंदी जोडा, शोधा आणि पावत्या शेअर करा.': {
    hi: 'नियमित दान, चंदा और दानपेटी आय जोड़ें, खोजें और रसीदें शेयर करें।',
    en: 'Add regular donations, contributions, and box income, search records, and share receipts.',
  },
  'नियमित खर्च सादर करा, मंजुरी प्रक्रिया पूर्ण करा आणि व्हाउचर/पावती शेअर करा.': {
    hi: 'नियमित व्यय जमा करें, स्वीकृति प्रक्रिया पूरी करें और वाउचर/रसीद शेयर करें।',
    en: 'Submit regular expenses, review approvals, and share vouchers or receipts.',
  },
  'कार्यक्रम व्यवहार पहा': { hi: 'कार्यक्रम लेनदेन देखें', en: 'View Program Transactions' },
  जमा: { hi: 'आय', en: 'Income' },
  खर्च: { hi: 'व्यय', en: 'Expense' },
  तारीख: { hi: 'तारीख', en: 'Date' },
  वर्ग: { hi: 'श्रेणी', en: 'Category' },
  वर्णन: { hi: 'विवरण', en: 'Description' },
  रक्कम: { hi: 'राशि', en: 'Amount' },
  'रक्कम (₹)': { hi: 'राशि (₹)', en: 'Amount (₹)' },
  'पेमेंट मोड': { hi: 'भुगतान मोड', en: 'Payment Mode' },
  खाते: { hi: 'खाता', en: 'Account' },
  'खाते प्रकार': { hi: 'खाता प्रकार', en: 'Account Scope' },
  'खाते प्रकार:': { hi: 'खाता प्रकार:', en: 'Account Scope:' },
  कार्यक्रम: { hi: 'कार्यक्रम', en: 'Program' },
  'पावती क्र.': { hi: 'रसीद क्र.', en: 'Receipt No.' },
  'व्हाउचर क्र.': { hi: 'वाउचर क्र.', en: 'Voucher No.' },
  'पावती / व्हाउचर': { hi: 'रसीद / वाउचर', en: 'Receipt / Voucher' },
  पावती: { hi: 'रसीद', en: 'Receipt' },
  मंजुरी: { hi: 'स्वीकृति', en: 'Approval' },
  मंजूर: { hi: 'स्वीकृत', en: 'Approved' },
  नामंजूर: { hi: 'अस्वीकृत', en: 'Rejected' },
  प्रलंबित: { hi: 'लंबित', en: 'Pending' },
  'मंजुरीची प्रतीक्षा': { hi: 'स्वीकृति की प्रतीक्षा', en: 'Awaiting Approval' },
  क्रिया: { hi: 'कार्रवाई', en: 'Actions' },
  स्थिती: { hi: 'स्थिति', en: 'Status' },
  प्रकार: { hi: 'प्रकार', en: 'Type' },
  टीप: { hi: 'टिप्पणी', en: 'Notes' },
  'नियमित मंडळ': { hi: 'नियमित मंडल', en: 'Regular Mandal' },
  'नियमित मंडळ (REGULAR)': { hi: 'नियमित मंडल (REGULAR)', en: 'Regular Mandal (REGULAR)' },
  'कार्यक्रम (PROGRAM)': { hi: 'कार्यक्रम (PROGRAM)', en: 'Program (PROGRAM)' },
  नियमित: { hi: 'नियमित', en: 'Regular' },
  'रोख (CASH)': { hi: 'नकद (CASH)', en: 'Cash (CASH)' },
  'बँक (BANK)': { hi: 'बैंक (BANK)', en: 'Bank (BANK)' },
  'सर्व वर्ग': { hi: 'सभी श्रेणियाँ', en: 'All Categories' },
  'सर्व पेमेंट मोड': { hi: 'सभी भुगतान मोड', en: 'All Payment Modes' },
  'नोंदी लोड होत आहेत…': { hi: 'प्रविष्टियाँ लोड हो रही हैं…', en: 'Loading entries…' },
  'व्यवहार रद्द करा': { hi: 'लेनदेन रद्द करें', en: 'Cancel Transaction' },
  'रद्दीकरणाचे कारण आवश्यक आहे.': { hi: 'रद्द करने का कारण आवश्यक है।', en: 'Cancellation reason is required.' },
  'देणेकर्ता / दाते': { hi: 'दाता / देने वाला', en: 'Payer / Donor' },
  'संकेत क्रमांक': { hi: 'संदर्भ संख्या', en: 'Reference Number' },
  'रसीद आवश्यक आहे?': { hi: 'रसीद आवश्यक है?', en: 'Receipt Required?' },
  'WhatsApp / SMS पावती पाठवा': { hi: 'WhatsApp / SMS रसीद भेजें', en: 'Share Receipt (WhatsApp / SMS)' },
  देणगी: { hi: 'दान', en: 'Donation' },
  वर्गणी: { hi: 'चंदा', en: 'Contribution' },
  दानपेटी: { hi: 'दानपेटी', en: 'Donation Box' },
  'सदस्य योगदान': { hi: 'सदस्य योगदान', en: 'Member Contribution' },
  'कार्यक्रम देणगी': { hi: 'कार्यक्रम दान', en: 'Program Donation' },
  'पूजा साहित्य': { hi: 'पूजा सामग्री', en: 'Puja Items' },
  'प्रसाद/भोजन': { hi: 'प्रसाद/भोजन', en: 'Prasad / Food' },
  'मंडप/सजावट': { hi: 'मंडप/सजावट', en: 'Stage / Decoration' },
  'ध्वनी व्यवस्था': { hi: 'ध्वनि व्यवस्था', en: 'Sound System' },
  'वीज/पाणी': { hi: 'बिजली/पानी', en: 'Electricity / Water' },
  छपाई: { hi: 'छपाई', en: 'Printing' },
  प्रवास: { hi: 'यात्रा', en: 'Travel' },
  'देणगी वितरण': { hi: 'दान वितरण', en: 'Donation Distribution' },
  'इतर जमा': { hi: 'अन्य आय', en: 'Other Income' },
  'इतर खर्च': { hi: 'अन्य व्यय', en: 'Other Expense' },
  व्याज: { hi: 'ब्याज', en: 'Interest' },

  // Reports
  'मासिक व ऐतिहासिक अहवाल': { hi: 'मासिक और ऐतिहासिक रिपोर्ट', en: 'Monthly & Historical Reports' },
  'वर्ष व महिना निवडा, एकत्रित आणि विभागवार जमा-खर्च सारांश पहा.': {
    hi: 'वर्ष और महीना चुनें, समेकित और विभागवार आय-व्यय सारांश देखें।',
    en: 'Select year and month to view consolidated and section-wise income/expense summaries.',
  },
  'नियमित मंडळ व कार्यक्रम विभागवार तपशील': {
    hi: 'नियमित मंडल और कार्यक्रम विभागवार विवरण',
    en: 'Regular Mandal & Program Breakdown',
  },
  'नियमित मंडळ आणि कार्यक्रम खात्याची स्वतंत्र जमा, खर्च व शिल्लक.': {
    hi: 'नियमित मंडल और कार्यक्रम खाते की अलग आय, व्यय और शेष।',
    en: 'Separate income, expense, and balance for Regular Mandal and Program accounts.',
  },
  'अहवाल लोड होत आहेत…': { hi: 'रिपोर्ट लोड हो रही हैं…', en: 'Loading reports…' },
  'या महिन्यात सक्रिय नोंदी नाहीत.': { hi: 'इस महीने में कोई सक्रिय प्रविष्टि नहीं है।', en: 'No active entries for this month.' },
  'एकूण रद्द व्यवहार': { hi: 'कुल रद्द लेनदेन', en: 'Total Cancelled Transactions' },
  'रद्द कारण': { hi: 'रद्द कारण', en: 'Cancel Reason' },
  'रद्द व्यवहार विभाग': { hi: 'रद्द लेनदेन अनुभाग', en: 'Cancelled Transactions Section' },
  'व्यवहार प्रकार': { hi: 'लेनदेन प्रकार', en: 'Transaction Type' },
  वर्ष: { hi: 'वर्ष', en: 'Year' },
  महिना: { hi: 'महिना', en: 'Month' },

  // Programs & Path Booking & Panchang Calendar
  'कार्यक्रम यादी': { hi: 'कार्यक्रम सूची', en: 'Programs List' },
  'पंचांग दिनदर्शिका': { hi: 'पंचांग कैलेंडर', en: 'Panchang Calendar' },
  'पाठ बुकिंग': { hi: 'पाठ बुकिंग', en: 'Path Booking' },
  'आगामी कार्यक्रम': { hi: 'आगामी कार्यक्रम', en: 'Upcoming Programs' },
  'मंडळाचे आगामी कार्यक्रम': { hi: 'मंडल के आगामी कार्यक्रम', en: 'Upcoming Mandal Programs' },
  'बंद झालेले कार्यक्रम': { hi: 'पूर्ण / बंद कार्यक्रम', en: 'Closed Programs' },
  'बंद (अंतिम)': { hi: 'बंद (अंतिम)', en: 'Closed (Final)' },
  'नवीन कार्यक्रम जोडा': { hi: 'नया कार्यक्रम जोड़ें', en: 'Add New Program' },
  'कार्यक्रम संपादित करा': { hi: 'कार्यक्रम संपादित करें', en: 'Edit Program' },
  'कार्यक्रम हटवा': { hi: 'कार्यक्रम हटाएं', en: 'Delete Program' },
  'कार्यक्रम पूर्ण / बंद करा': { hi: 'कार्यक्रम पूर्ण / बंद करें', en: 'Complete / Close Program' },
  'एकूण कार्यक्रम बेरीज': { hi: 'कुल कार्यक्रम योग', en: 'Total Programs Summary' },
  'शनिवार मंदिर बुकिंग': { hi: 'शनिवार मंदिर बुकिंग', en: 'Saturday Temple Booking' },
  'इतर दिवशी पाठ बुकिंग': { hi: 'अन्य दिन पाठ बुकिंग', en: 'Other-Day Path Booking' },
  'शनिवार मंदिर सुंदरकांड बुकिंग': {
    hi: 'शनिवार मंदिर सुंदरकांड बुकिंग',
    en: 'Saturday Mandir Sundarkand Booking',
  },
  'सक्रिय शनिवारचा पाठ निवडा': { hi: 'सक्रिय शनिवार पाठ चुनें', en: 'Select Active Saturday Path' },
  'इतर दिवसाचा पाठ निवडा': { hi: 'अन्य दिन का पाठ चुनें', en: 'Select Other-Day Path' },
  'बुकिंग करण्यासाठी उपलब्ध तारखेवर क्लिक करा.': {
    hi: 'बुकिंग करने के लिए उपलब्ध तारीख पर क्लिक करें।',
    en: 'Click an available date to start your booking.',
  },
  'मंजूर करा': { hi: 'स्वीकृत करें', en: 'Approve' },
  'वेळ बदला': { hi: 'समय बदलें', en: 'Change Time' },
  नाकारा: { hi: 'अस्वीकार करें', en: 'Reject' },
  'WhatsApp पावती': { hi: 'WhatsApp रसीद', en: 'WhatsApp Receipt' },
  'शेअर / कॉपी': { hi: 'शेयर / कॉपी', en: 'Share / Copy' },
  'बुकिंग प्रकार बदला': { hi: 'बुकिंग प्रकार बदलें', en: 'Change Booking Type' },
  'नाव, मोबाईल किंवा तारीख शोधा…': { hi: 'नाम, मोबाइल या तारीख खोजें…', en: 'Search name, mobile, or date…' },
  'उपलब्ध': { hi: 'उपलब्ध', en: 'Available' },
  'बुक': { hi: 'बुक', en: 'Booked' },
  'तिथी': { hi: 'तिथि', en: 'Tithi' },
  'नक्षत्र': { hi: 'नक्षत्र', en: 'Nakshatra' },
  'पक्ष': { hi: 'पक्ष', en: 'Paksha' },
  'मराठी महिना': { hi: 'हिंदू मास', en: 'Marathi Month' },
  'चंद्रोदय': { hi: 'चंद्रोदय', en: 'Moonrise' },
  'उत्सव': { hi: 'त्यौहार', en: 'Festival' },
  'एकादशी': { hi: 'एकादशी', en: 'Ekadashi' },
  'पौर्णिमा': { hi: 'पूर्णिमा', en: 'Purnima' },
  'अमावस्या': { hi: 'अमावस्या', en: 'Amavasya' },
  'संकष्टी': { hi: 'संकष्टी', en: 'Sankashti' },
  'प्रदोष': { hi: 'प्रदोष', en: 'Pradosh' },
  'यादी': { hi: 'सूची', en: 'List' },
  'बुक झालेली तारीख': { hi: 'बुक की गई तारीख', en: 'Already Booked' },
  'उपलब्ध तारीख (बुकिंगसाठी खुली)': { hi: 'उपलब्ध तारीख (बुकिंग हेतु खुली)', en: 'Available Date (Open for Booking)' },
  'उपलब्ध शनिवार': { hi: 'उपलब्ध शनिवार', en: 'Open Saturday' },
  'बंद / मागील तारीख': { hi: 'बंद / बीती तारीख', en: 'Closed / Past Date' },
  'प्रमाणित पंचांग': { hi: 'प्रमाणित पंचांग', en: 'Verified Panchang' },
  'या तारखेचा धार्मिक उत्सव / तिथी': { hi: 'इस तारीख का धार्मिक उत्सव / तिथि', en: 'Religious Festival / Tithi on This Date' },
  'या तारखेची बुकिंग माहिती': { hi: 'इस तारीख की बुकिंग जानकारी', en: 'Existing Bookings on This Date' },
  'या महिन्यातील प्रमुख नोंदी': { hi: 'इस महीने के प्रमुख आयोजन', en: 'Key Highlights This Month' },
  'या तारखेसाठी कोणताही कार्यक्रम किंवा धार्मिक उत्सव नोंदलेला नाही.': {
    hi: 'इस तारीख के लिए कोई कार्यक्रम या धार्मिक उत्सव दर्ज नहीं है।',
    en: 'No festival or Mandal program recorded for this date.',
  },
  'ठिकाण': { hi: 'स्थान', en: 'Location' },
  'वेळ': { hi: 'समय', en: 'Time' },

  // Bhajan Collection & Music
  'सुंदरकांड वाचक, भजन-आरती संग्रह, पहिली ओळ/भाषा/वर्गानुसार शोध व ऑफलाइन वाचन सुविधा.': {
    hi: 'सुंदरकांड पाठक, भजन-आरती संग्रह, पहली पंक्ति/भाषा/श्रेणी से खोज और ऑफ़लाइन पाठ सुविधा।',
    en: 'Sundarkand reader, bhajan-aarti archive with search by first line, language, or category.',
  },
  'नवीन भजन / फाइल जोडा': { hi: 'नया भजन / फ़ाइल जोड़ें', en: 'Add Bhajan / File' },
  'भजन, आरती व स्तोत्र दस्तऐवज': { hi: 'भजन, आरती और स्तोत्र दस्तावेज़', en: 'Bhajan, Aarti & Stotra Documents' },
  'शीर्षक, पहिली ओळ किंवा शब्दानुसार शोधा…': {
    hi: 'शीर्षक, पहली पंक्ति या शब्द से खोजें…',
    en: 'Search by title, first line, or keyword…',
  },
  'सर्व भाषा': { hi: 'सभी भाषाएँ', en: 'All Languages' },
  'भजन संग्रह लोड होत आहे…': { hi: 'भजन संग्रह लोड हो रहा है…', en: 'Loading bhajans…' },
  वाचा: { hi: 'पढ़ें', en: 'Read' },
  भाषा: { hi: 'भाषा', en: 'Language' },
  भजन: { hi: 'भजन', en: 'Bhajan' },
  सुंदरकांड: { hi: 'सुंदरकांड', en: 'Sundarkand' },
  कीर्तन: { hi: 'कीर्तन', en: 'Kirtan' },
  'भजन, सुंदरकांड आणि कीर्तन प्लेलिस्ट. YouTube वर आधारित सुरक्षित (privacy-enhanced) प्लेअर.': {
    hi: 'भजन, सुंदरकांड और कीर्तन प्लेलिस्ट। YouTube पर आधारित सुरक्षित प्लेयर।',
    en: 'Bhajan, Sundarkand, and Kirtan playlist with privacy-enhanced YouTube player.',
  },
  'YouTube ट्रॅक जोडा': { hi: 'YouTube ट्रैक जोड़ें', en: 'Add YouTube Track' },
  'नवीन YouTube ट्रॅक जोडा': { hi: 'नया YouTube ट्रैक जोड़ें', en: 'Add New YouTube Track' },
  'संगीत प्लेलिस्ट लोड होत आहे…': { hi: 'संगीत प्लेलिस्ट लोड हो रही है…', en: 'Loading playlist…' },
  'सध्या या प्लेलिस्टमध्ये कोणताही भजन किंवा कीर्तन ट्रॅक नाही.': {
    hi: 'इस प्लेलिस्ट में अभी कोई भजन या कीर्तन ट्रैक नहीं है।',
    en: 'No bhajan or kirtan tracks in this playlist yet.',
  },
  'YouTube वर उघडा': { hi: 'YouTube पर खोलें', en: 'Open on YouTube' },
  'शीर्षक *': { hi: 'शीर्षक *', en: 'Title *' },
  'गायक / मंडळ (ऐच्छिक)': { hi: 'गायक / मंडल (वैकल्पिक)', en: 'Singer / Group (Optional)' },
  'YouTube लिंक किंवा व्हिडिओ ID *': { hi: 'YouTube लिंक या वीडियो ID *', en: 'YouTube Link or Video ID *' },
  'कालावधी (ऐच्छिक)': { hi: 'अवधि (वैकल्पिक)', en: 'Duration (Optional)' },

  // Members & Backup
  'सभासद निर्देशिका (Member Directory)': { hi: 'सदस्य निर्देशिका (Member Directory)', en: 'Member Directory' },
  'ॲप प्रवेशासाठी सदस्य आमंत्रित करा': { hi: 'ऐप प्रवेश के लिए सदस्य आमंत्रित करें', en: 'Invite Member to App' },
  'आगामी वाढदिवस यादी': { hi: 'आगामी जन्मदिन सूची', en: 'Upcoming Birthdays' },
  'आमंत्रण इतिहास': { hi: 'आमंत्रण इतिहास', en: 'Invitation History' },
  'सदस्याचा ईमेल पत्ता': { hi: 'सदस्य का ईमेल पता', en: 'Member Email Address' },
  'तयार झालेली आमंत्रण लिंक': { hi: 'तैयार आमंत्रण लिंक', en: 'Generated Invite Link' },
  सदस्य: { hi: 'सदस्य', en: 'Member' },
  सक्रिय: { hi: 'सक्रिय', en: 'Active' },
  निष्क्रिय: { hi: 'निष्क्रिय', en: 'Inactive' },
  स्वीकारले: { hi: 'स्वीकृत', en: 'Accepted' },
  कालबाह्य: { hi: 'समाप्त', en: 'Expired' },
  वैधता: { hi: 'वैधता', en: 'Expiry' },
  'सभासद (Member)': { hi: 'सदस्य (Member)', en: 'Member' },
  'वापरकर्ता (User)': { hi: 'उपयोगकर्ता (User)', en: 'User' },
  'सध्याचा डेटा डाउनलोड करा': { hi: 'वर्तमान डेटा डाउनलोड करें', en: 'Download Current Data' },
  'नाव बदला': { hi: 'नाम बदलें', en: 'Rename' },
  'Verified Backup हटवा': { hi: 'सत्यापित बैकअप हटाएं', en: 'Delete Verified Backup' },

  // Months & Weekdays (for calendars & reports)
  जानेवारी: { hi: 'जनवरी', en: 'January' },
  फेब्रुवारी: { hi: 'फरवरी', en: 'February' },
  मार्च: { hi: 'मार्च', en: 'March' },
  एप्रिल: { hi: 'अप्रैल', en: 'April' },
  मे: { hi: 'मई', en: 'May' },
  जून: { hi: 'जून', en: 'June' },
  जुलै: { hi: 'जुलाई', en: 'July' },
  ऑगस्ट: { hi: 'अगस्त', en: 'August' },
  सप्टेंबर: { hi: 'सितंबर', en: 'September' },
  ऑक्टोबर: { hi: 'अक्टूबर', en: 'October' },
  नोव्हेंबर: { hi: 'नवंबर', en: 'November' },
  डिसेंबर: { hi: 'दिसंबर', en: 'December' },
  रविवार: { hi: 'रविवार', en: 'Sunday' },
  सोमवार: { hi: 'सोमवार', en: 'Monday' },
  मंगळवार: { hi: 'मंगलवार', en: 'Tuesday' },
  बुधवार: { hi: 'बुधवार', en: 'Wednesday' },
  गुरुवार: { hi: 'गुरुवार', en: 'Thursday' },
  शुक्रवार: { hi: 'शुक्रवार', en: 'Friday' },
  शनिवार: { hi: 'शनिवार', en: 'Saturday' },
  मंगळ: { hi: 'मंगल', en: 'Tue' },
  शनि: { hi: 'शनि', en: 'Sat' },
  रवि: { hi: 'रवि', en: 'Sun' },
  सोम: { hi: 'सोम', en: 'Mon' },
  बुध: { hi: 'बुध', en: 'Wed' },
  गुरु: { hi: 'गुरु', en: 'Thu' },
  शुक्र: { hi: 'शुक्र', en: 'Fri' },
  'सार्वजनिक': { hi: 'सार्वजनिक', en: 'Public' },
  'अंतर्गत': { hi: 'आंतरिक', en: 'Internal' },
  'आगामी': { hi: 'आगामी', en: 'Upcoming' },
  'सुरू': { hi: 'जारी', en: 'Ongoing' },
  'नोंदणी क्रमांक': { hi: 'पंजीकरण संख्या', en: 'Registration No.' },
  'मंडळाचे नाव': { hi: 'मंडल का नाम', en: 'Mandal Name' },
  पत्ता: { hi: 'पता', en: 'Address' },
  नाव: { hi: 'नाम', en: 'Name' },
  विभाग: { hi: 'विभाग', en: 'Section' },
  'निर्मिती दिनांक': { hi: 'निर्माण तिथि', en: 'Created Date' },
  'सक्रिय नोंदी': { hi: 'सक्रिय प्रविष्टियाँ', en: 'Active Entries' },
};

const ALL_PHRASES: Record<string, PhraseEntry> = {
  ...PHRASE_TRANSLATIONS,
  ...EXTRA_PHRASE_TRANSLATIONS,
};

const SORTED_PHRASE_KEYS = Object.keys(ALL_PHRASES).sort((a, b) => b.length - a.length);
const EXACT_SHORT_WORDS = new Set([
  'जमा',
  'खर्च',
  'वर्ग',
  'नाव',
  'वेळ',
  'टीप',
  'खाते',
  'रद्द',
  'बंद',
  'सर्व',
  'सुरू',
  'आज',
  'वर्ष',
  'महिना',
  'भाषा',
  'वाचा',
  'हटवा',
  'पाठ',
  'बुक',
  'मे',
  'जून',
  'जुलै',
  'रवि',
  'सोम',
  'मंगळ',
  'बुध',
  'गुरु',
  'शुक्र',
  'शनि',
  'यादी',
  'क्रिया',
  'पत्ता',
  'प्रकार',
  'स्थिती',
  'रक्कम',
  'तारीख',
  'वर्णन',
  'तिथी',
  'नक्षत्र',
  'पक्ष',
  'उत्सव',
  'ठिकाण',
  'सक्रिय',
  'निष्क्रिय',
]);

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function translateSingleSegment(rawSegment: string, targetLang: 'hi' | 'en'): string {
  const leadingMatch = rawSegment.match(/^\s*/);
  const trailingMatch = rawSegment.match(/\s*$/);
  const leading = leadingMatch ? leadingMatch[0] : '';
  const trailing = trailingMatch ? trailingMatch[0] : '';
  const trimmed = rawSegment.trim();

  if (!trimmed) return rawSegment;

  const exact = ALL_PHRASES[trimmed];
  if (exact) {
    return `${leading}${exact[targetLang]}${trailing}`;
  }

  // Handle common trailing punctuation variants (e.g. "तारीख *", "नाव:", "लोड होत आहे...")
  const suffixMatch = trimmed.match(/^(.*?)(\s*[*:]|\s*…|\s*\.\.\.|\s*।|\s*\?|\s*→)$/);
  if (suffixMatch) {
    const base = suffixMatch[1].trim();
    const suffix = suffixMatch[2];
    const baseEntry = ALL_PHRASES[base];
    if (baseEntry) {
      return `${leading}${baseEntry[targetLang]}${suffix}${trailing}`;
    }
  }

  // Handle trailing parenthetical count or tag like "सक्रिय (5)" or "एकूण जमा (₹)"
  const parenMatch = trimmed.match(/^(.*?)(\s*\([^)]+\))$/);
  if (parenMatch) {
    const base = parenMatch[1].trim();
    const paren = parenMatch[2];
    const baseEntry = ALL_PHRASES[base];
    if (baseEntry) {
      return `${leading}${baseEntry[targetLang]}${paren}${trailing}`;
    }
  }

  // Only perform safe substring replacement if Devanagari characters are present
  if (!/[\u0900-\u097F]/.test(trimmed)) {
    return rawSegment;
  }

  let replaced = trimmed;
  let changed = false;

  for (const key of SORTED_PHRASE_KEYS) {
    if (!replaced.includes(key)) continue;
    if (key.length < 4 && !EXACT_SHORT_WORDS.has(key)) continue;

    if (key.length < 4 || EXACT_SHORT_WORDS.has(key)) {
      // Safe Devanagari word-boundary replacement so short words never corrupt longer words
      const pattern = new RegExp(`(?<![\\u0900-\\u097F])${escapeRegExp(key)}(?![\\u0900-\\u097F])`, 'g');
      const next = replaced.replace(pattern, ALL_PHRASES[key][targetLang]);
      if (next !== replaced) {
        replaced = next;
        changed = true;
      }
    } else {
      const next = replaced.split(key).join(ALL_PHRASES[key][targetLang]);
      if (next !== replaced) {
        replaced = next;
        changed = true;
      }
    }
  }

  return changed ? `${leading}${replaced}${trailing}` : rawSegment;
}

/**
 * Pure translation helper:
 * - Returns original text unchanged for Marathi ('mr').
 * - Checks exact trimmed match first (preserving outer whitespace).
 * - Preserves trailing colons, asterisks, ellipses, arrows, and parenthetical counts.
 * - Splits compound separator strings ("·", "•", "|", "—") segment by segment.
 * - Falls back to original text if no translation matches (never corrupts user/DB data).
 */
export function translateUiText(sourceText: string, targetLang: AppLanguage): string {
  if (targetLang === 'mr' || !sourceText) return sourceText;

  const trimmed = sourceText.trim();
  if (!trimmed) return sourceText;

  // Fast exact match first (avoids splitting phrases that intentionally include "·" or "—")
  const exactDirect = ALL_PHRASES[trimmed];
  if (exactDirect) {
    const leading = sourceText.match(/^\s*/)?.[0] ?? '';
    const trailing = sourceText.match(/\s*$/)?.[0] ?? '';
    return `${leading}${exactDirect[targetLang]}${trailing}`;
  }

  // Segment-by-segment translation for strings joined with separators like " · ", " • ", " | ", " — "
  if (/\s[·•|—]\s/.test(sourceText)) {
    const parts = sourceText.split(/(\s[·•|—]\s)/);
    return parts
      .map((part, idx) => (idx % 2 === 1 ? part : translateSingleSegment(part, targetLang)))
      .join('');
  }

  return translateSingleSegment(sourceText, targetLang);
}
