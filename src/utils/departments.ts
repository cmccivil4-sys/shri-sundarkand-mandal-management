import type { AccountingScope, DepartmentKey } from '../types/Transaction';

export interface DepartmentDefinition {
  key: DepartmentKey;
  label: string;
  description: string;
  color: string;
  incomeCategories: readonly string[];
  expenseCategories: readonly string[];
}

export const DEPARTMENTS: readonly DepartmentDefinition[] = [
  {
    key: 'PUJA',
    label: 'पूजेचे पैसे विभाग',
    description: 'पूजा, आरती आणि पूजासाहित्याशी संबंधित जमा-खर्च',
    color: 'amber',
    incomeCategories: ['पूजा देणगी', 'आरती देणगी', 'इतर पूजा जमा'],
    expenseCategories: ['आरती/साहित्य', 'फुले-हार', 'नारळ-धूप', 'तेल/तूप', 'इतर पूजा'],
  },
  {
    key: 'MAHAPRASAD',
    label: 'महाप्रसाद विभाग',
    description: 'महाप्रसाद, भोजन आणि अन्नव्यवस्थेचा हिशेब',
    color: 'orange',
    incomeCategories: ['महाप्रसाद देणगी'],
    expenseCategories: ['शिधा/किराणा', 'भाजीपाला', 'गॅस/इंधन', 'पत्रावळी/डिस्पोजेबल', 'आचारी/वाढप', 'इतर महाप्रसाद'],
  },
  {
    key: 'KARYAKRAM_UTSAV',
    label: 'कार्यक्रम व उत्सव विभाग',
    description: 'नियमित उत्सव तसेच कार्यक्रम व्यवस्थापनातील व्यवहारांचा विभागीय सारांश',
    color: 'violet',
    incomeCategories: ['उत्सव वर्गणी/देणगी', 'कार्यक्रम देणगी'],
    expenseCategories: ['मंडप/सजावट', 'ध्वनी व्यवस्था', 'विद्युत/रोषणाई', 'छपाई/बॅनर', 'प्रवास', 'इतर उत्सव'],
  },
  {
    key: 'HARIPATH',
    label: 'हरिपाठ विभाग',
    description: 'हरिपाठ, भजन आणि संबंधित साहित्याचा हिशेब',
    color: 'blue',
    incomeCategories: ['हरिपाठ देणगी/वर्गणी'],
    expenseCategories: ['भजनी साहित्य', 'वाद्य दुरुस्ती', 'चहा/नाष्टा', 'पुस्तक/पोथी छपाई', 'इतर हरिपाठ'],
  },
  {
    key: 'OTHER',
    label: 'इतर विभाग',
    description: 'इतर सर्व जमा आणि खर्च',
    color: 'slate',
    incomeCategories: ['वर्गणी', 'दानपेटी', 'सदस्य योगदान', 'व्याज', 'इतर जमा'],
    expenseCategories: ['वीज/पाणी', 'देणगी वितरण', 'इतर जमा/खर्च'],
  },
] as const;

export const DEFAULT_DEPARTMENT: DepartmentKey = 'OTHER';

export function getDepartment(key: DepartmentKey | null | undefined): DepartmentDefinition {
  return DEPARTMENTS.find((department) => department.key === key) ?? DEPARTMENTS[4];
}


export function resolveTransactionDepartment(
  scope: AccountingScope,
  department?: DepartmentKey | null
): DepartmentKey {
  return scope === 'PROGRAM' ? 'KARYAKRAM_UTSAV' : (department ?? DEFAULT_DEPARTMENT);
}

export function getDepartmentLabel(key: DepartmentKey | null | undefined): string {
  return getDepartment(key).label;
}

export function isDepartmentKey(value: unknown): value is DepartmentKey {
  return typeof value === 'string' && DEPARTMENTS.some((department) => department.key === value);
}
