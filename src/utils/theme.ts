import type { AppLanguage } from './i18n';

export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'mandal_theme_preference_v1';
export const LIGHT_THEME_COLOR = '#6B1D1D';
export const DARK_THEME_COLOR = '#120E0C';

export interface ThemeCopy {
  rowLabel: string;
  sectionTitle: string;
  sectionSubtitle: string;
  lightLabel: string;
  lightSubtitle: string;
  darkLabel: string;
  darkSubtitle: string;
  activeBadge: string;
  previewVerseHeading: string;
  previewVerseBody: string;
  quickToggleLabel: string;
  modeOn: string;
  modeOff: string;
}

export function normalizeThemePreference(raw: unknown): AppTheme {
  return raw === 'dark' ? 'dark' : 'light';
}

export function getNextTheme(current: AppTheme): AppTheme {
  return current === 'dark' ? 'light' : 'dark';
}

export function loadThemePreference(
  storage?: Pick<Storage, 'getItem'> | null
): AppTheme {
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!store) return 'light';
    return normalizeThemePreference(store.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'light';
  }
}

export function saveThemePreference(
  theme: AppTheme,
  storage?: Pick<Storage, 'setItem'> | null
): AppTheme {
  const normalized = normalizeThemePreference(theme);
  try {
    const store =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    store?.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota / private browsing errors
  }
  return normalized;
}

export function applyThemeToDocument(theme: AppTheme, doc?: Document | null): void {
  const targetDoc =
    doc !== undefined ? doc : typeof document !== 'undefined' ? document : null;
  if (!targetDoc?.documentElement) return;

  const normalized = normalizeThemePreference(theme);
  const root = targetDoc.documentElement;
  root.dataset.theme = normalized;
  root.classList.toggle('dark', normalized === 'dark');
  root.style.colorScheme = normalized;

  const themeMeta = targetDoc.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute(
      'content',
      normalized === 'dark' ? DARK_THEME_COLOR : LIGHT_THEME_COLOR
    );
  }
}

export function getThemeCopy(language: AppLanguage): ThemeCopy {
  if (language === 'en') {
    return {
      rowLabel: 'Dark Theme (Night Reading)',
      sectionTitle: 'Reading Theme',
      sectionSubtitle:
        'Switch to a high-contrast dark theme designed for comfortable late-night Sundarkand and Bhajan reading.',
      lightLabel: 'Daylight Warm',
      lightSubtitle: 'Classic ivory paper surface with deep maroon and gold accents.',
      darkLabel: 'High-Contrast Night',
      darkSubtitle: 'Deep charcoal canvas with crisp ivory text and soft gold highlights.',
      activeBadge: 'Active',
      previewVerseHeading: 'दोहा — वाचन नमुना',
      previewVerseBody: 'जय हनुमान ज्ञान गुन सागर। जय कपीस तिहुँ लोक उजागर॥',
      quickToggleLabel: 'Toggle high-contrast dark theme',
      modeOn: 'Dark',
      modeOff: 'Light',
    };
  }

  if (language === 'hi') {
    return {
      rowLabel: 'डार्क थीम (रात्रि वाचन)',
      sectionTitle: 'वाचन थीम',
      sectionSubtitle:
        'रात में सुंदरकांड और भजन के आरामदायक पाठ के लिए उच्च-कॉन्ट्रास्ट डार्क थीम चुनें।',
      lightLabel: 'दिन का उजला',
      lightSubtitle: 'पारंपरिक हल्का क्रीम बैकग्राउंड और गहरे मैरून व सुनहरे रंग।',
      darkLabel: 'हाई-कॉन्ट्रास्ट रात्रि थीम',
      darkSubtitle: 'गहरा चारकोल बैकग्राउंड, साफ़ सफेद देवनागरी अक्षर और सौम्य सुनहरे रंग।',
      activeBadge: 'सक्रिय',
      previewVerseHeading: 'दोहा — पाठ नमूना',
      previewVerseBody: 'जय हनुमान ज्ञान गुन सागर। जय कपीस तिहुँ लोक उजागर॥',
      quickToggleLabel: 'हाई-कॉन्ट्रास्ट डार्क थीम चालू या बंद करें',
      modeOn: 'डार्क',
      modeOff: 'लाइट',
    };
  }

  return {
    rowLabel: 'डार्क थीम (रात्रीचे वाचन)',
    sectionTitle: 'वाचन थीम',
    sectionSubtitle:
      'रात्री सुंदरकांड व भजन वाचनासाठी डोळ्यांना आराम देणारी उच्च-कॉन्ट्रास्ट डार्क थीम निवडा.',
    lightLabel: 'दिवसाची उजळ थीम',
    lightSubtitle: 'पारंपरिक सौम्य क्रीम पार्श्वभूमी आणि गडद मरून व सोनेरी रंगसंगती.',
    darkLabel: 'हाय-कॉन्ट्रास्ट रात्रीची थीम',
    darkSubtitle: 'गडद कोळसा-तपकिरी पार्श्वभूमी, स्पष्ट पांढरे देवनागरी अक्षर व सोनेरी ठळकपणा.',
    activeBadge: 'सक्रिय',
    previewVerseHeading: 'दोहा — वाचन नमुना',
    previewVerseBody: 'जय हनुमान ज्ञान गुन सागर। जय कपीस तिहुँ लोक उजागर॥',
    quickToggleLabel: 'हाय-कॉन्ट्रास्ट डार्क थीम सुरू किंवा बंद करा',
    modeOn: 'डार्क',
    modeOff: 'लाइट',
  };
}
