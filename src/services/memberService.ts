// src/services/memberService.ts
import { Member } from '../types/Transaction';
import { getItem, setItem } from './storage';

const MEMBERS_KEY = 'members';

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof (crypto as any).randomUUID === 'function') {
    return (crypto as any).randomUUID();
  }
  return Math.random().toString(36).substring(2, 15);
}

function normalizeMember(raw: any): Member {
  const now = new Date().toISOString();
  return {
    id: String(raw?.id || generateId()),
    name: String(raw?.name ?? '').trim(),
    role: raw?.role ? String(raw.role).trim() : 'सदस्य',
    phone: raw?.phone ? String(raw.phone).trim() : undefined,
    email: raw?.email ? String(raw.email).trim() : undefined,
    address: raw?.address ? String(raw.address).trim() : undefined,
    joinedDate: raw?.joinedDate ? String(raw.joinedDate).trim() : undefined,
    active: typeof raw?.active === 'boolean' ? raw.active : true,
    notes: raw?.notes ? String(raw.notes).trim() : undefined,
    createdAt: raw?.createdAt || now,
    updatedAt: raw?.updatedAt || now,
  };
}

export function getMembers(): Member[] {
  const stored = getItem<any[]>(MEMBERS_KEY);
  if (!Array.isArray(stored)) return [];
  return stored.filter((m) => m && typeof m === 'object').map(normalizeMember);
}

export function getMemberById(id: string): Member | undefined {
  return getMembers().find((m) => m.id === id);
}

function validateMemberInput(data: {
  name: string;
  phone?: string;
  email?: string;
  joinedDate?: string;
}): string[] {
  const errors: string[] = [];
  if (!data.name?.trim()) {
    errors.push('सभासदाचे नाव आवश्यक आहे.');
  }
  if (data.phone && data.phone.trim()) {
    const cleaned = data.phone.replace(/[\s\-+]/g, '');
    if (!/^\d{10,13}$/.test(cleaned)) {
      errors.push('कृपया वैध १० ते १३ अंकी मोबाईल क्रमांक टाका.');
    }
  }
  if (data.email && data.email.trim()) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) {
      errors.push('कृपया वैध ईमेल पत्ता टाका.');
    }
  }
  if (data.joinedDate && data.joinedDate.trim()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data.joinedDate.trim()) || isNaN(Date.parse(data.joinedDate))) {
      errors.push('कृपया वैध नोंदणी दिनांक निवडा.');
    }
  }
  return errors;
}

export function addMember(data: {
  name: string;
  role?: string;
  phone?: string;
  email?: string;
  address?: string;
  joinedDate?: string;
  active?: boolean;
  notes?: string;
}): Member | { errors: string[] } {
  const errors = validateMemberInput(data);
  if (errors.length) return { errors };

  const all = getMembers();
  const normalizedName = data.name.trim().toLowerCase();
  const normalizedPhone = data.phone?.trim() || '';

  const duplicate = all.some((m) => {
    const sameName = m.name.toLowerCase() === normalizedName;
    if (!sameName) return false;
    if (normalizedPhone && m.phone) {
      return m.phone === normalizedPhone;
    }
    return !normalizedPhone && !m.phone;
  });
  if (duplicate) {
    return { errors: ['हा सभासद आधीच नोंदवलेला आहे.'] };
  }

  const now = new Date().toISOString();
  const member: Member = {
    id: generateId(),
    name: data.name.trim(),
    role: data.role?.trim() || 'सदस्य',
    phone: data.phone?.trim() || undefined,
    email: data.email?.trim() || undefined,
    address: data.address?.trim() || undefined,
    joinedDate: data.joinedDate?.trim() || undefined,
    active: data.active ?? true,
    notes: data.notes?.trim() || undefined,
    createdAt: now,
    updatedAt: now,
  };

  all.push(member);
  setItem(MEMBERS_KEY, all);
  return member;
}

export function editMember(
  id: string,
  updates: Partial<Omit<Member, 'id' | 'createdAt' | 'updatedAt'>>
): Member | { errors: string[] } {
  const all = getMembers();
  const idx = all.findIndex((m) => m.id === id);
  if (idx === -1) {
    return { errors: ['सभासद सापडला नाही.'] };
  }

  const original = all[idx];
  const merged: Member = {
    ...original,
    ...updates,
    id: original.id,
    createdAt: original.createdAt,
    name: updates.name !== undefined ? updates.name.trim() : original.name,
    role: updates.role !== undefined ? (updates.role.trim() || 'सदस्य') : original.role,
    phone: updates.phone !== undefined ? (updates.phone.trim() || undefined) : original.phone,
    email: updates.email !== undefined ? (updates.email.trim() || undefined) : original.email,
    address: updates.address !== undefined ? (updates.address.trim() || undefined) : original.address,
    joinedDate: updates.joinedDate !== undefined ? (updates.joinedDate.trim() || undefined) : original.joinedDate,
    notes: updates.notes !== undefined ? (updates.notes.trim() || undefined) : original.notes,
    active: updates.active !== undefined ? updates.active : original.active,
    updatedAt: new Date().toISOString(),
  };

  const errors = validateMemberInput(merged);
  if (errors.length) return { errors };

  const duplicate = all.some((m) => {
    if (m.id === id) return false;
    const sameName = m.name.toLowerCase() === merged.name.toLowerCase();
    if (!sameName) return false;
    if (merged.phone && m.phone) return m.phone === merged.phone;
    return !merged.phone && !m.phone;
  });
  if (duplicate) {
    return { errors: ['याच नावाचा / मोबाईल क्रमांकाचा इतर सभासद आधीच अस्तित्वात आहे.'] };
  }

  all[idx] = merged;
  setItem(MEMBERS_KEY, all);
  return merged;
}

export function toggleMemberStatus(id: string): Member | { errors: string[] } {
  const existing = getMemberById(id);
  if (!existing) {
    return { errors: ['सभासद सापडला नाही.'] };
  }
  return editMember(id, { active: !existing.active });
}
