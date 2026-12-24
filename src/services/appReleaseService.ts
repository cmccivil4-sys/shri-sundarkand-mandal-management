export interface AppReleaseInfo {
  appName: string;
  version: string;
  releaseChannel: string;
  releaseDate: string;
  notes: string[];
  updateAvailable: boolean;
  updateUrl?: string | null;
  backendConnected: boolean;
}

export const CURRENT_APP_RELEASE: AppReleaseInfo = {
  appName: 'Shri Sundarkand Mandal Urjanagar',
  version: '2.0.0',
  releaseChannel: 'Frontend Preview',
  releaseDate: '2026-12-23',
  notes: [
    '८ मुख्य टॅब्सची सुटसुटीत मांडणी (Sundarkand Reader हा भजन संग्रहाचा मुख्य भाग).',
    'जमा व खर्च व्यवस्थापनाचे स्वतंत्र विभाजन; कार्यक्रम व्यवहार फक्त कार्यक्रम व्यवस्थापनात.',
    'सर्व ४ मंजूर भूमिकांसाठी (Admin, Co-Admin, Member, User) सुरक्षित भूमिका-आधारित प्रवेश.',
    'पाठ बुकिंग विनंती, कार्यक्रम दिनदर्शिका, भजन संग्रह व संगीत विभागांसाठी सुसज्ज रचना.',
  ],
  updateAvailable: false,
  updateUrl: null,
  backendConnected: false,
};

export async function getAppReleaseInfo(): Promise<AppReleaseInfo> {
  return CURRENT_APP_RELEASE;
}
