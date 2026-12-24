import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';
import { validateNewPasswordPair } from '../utils/passwordRecovery';
import { isValidEmail, normalizePhoneForMessaging } from '../utils/receiptShare';

export interface UserProfileData {
  userId: string;
  email: string;
  pendingEmail: string;
  fullName: string;
  phone: string;
  role: 'admin' | 'sub_admin' | 'member' | 'user' | null;
}

function client() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase;
}

export async function getCurrentUserProfile(): Promise<UserProfileData> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) {
    throw new Error('कृपया पुन्हा Sign in करा.');
  }
  const user = userData.user;

  let role: 'admin' | 'sub_admin' | 'member' | 'user' | null = null;
  try {
    const ctx = await getActiveMandalContext();
    role = ctx.role;
  } catch {
    role = null;
  }

  let profileFullName = '';
  const { data: profileRow } = await db
    .from('profiles')
    .select('full_name')
    .eq('id', user.id)
    .maybeSingle();

  if (profileRow && typeof profileRow.full_name === 'string') {
    profileFullName = profileRow.full_name;
  }

  const metaName =
    typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '';
  const metaPhone =
    typeof user.user_metadata?.phone === 'string' ? user.user_metadata.phone : '';

  return {
    userId: user.id,
    email: user.email ?? '',
    pendingEmail: typeof user.new_email === 'string' ? user.new_email : '',
    fullName: (profileFullName || metaName).trim(),
    phone: metaPhone.trim(),
    role,
  };
}

export async function updateProfileIdentity(input: {
  fullName: string;
  phone: string;
}): Promise<UserProfileData> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) {
    throw new Error('कृपया पुन्हा Sign in करा.');
  }

  const trimmedName = input.fullName.trim();
  if (!trimmedName) {
    throw new Error('पूर्ण नाव आवश्यक आहे.');
  }

  const trimmedPhone = input.phone.trim();
  let normalizedPhone = '';
  if (trimmedPhone) {
    const phoneCheck = normalizePhoneForMessaging(trimmedPhone);
    if (!phoneCheck.valid || !phoneCheck.smsTarget) {
      throw new Error('कृपया वैध १०-अंकी भारतीय (6-9 ने सुरू होणारा) किंवा E.164 मोबाईल क्रमांक प्रविष्ट करा.');
    }
    normalizedPhone = phoneCheck.smsTarget;
  }

  const { error: authError } = await db.auth.updateUser({
    data: {
      full_name: trimmedName,
      phone: normalizedPhone,
    },
  });
  if (authError) throw authError;

  const { error: profileError } = await db
    .from('profiles')
    .upsert({ id: userData.user.id, full_name: trimmedName }, { onConflict: 'id' });
  if (profileError) throw profileError;

  return getCurrentUserProfile();
}

export async function requestProfileEmailChange(newEmail: string): Promise<{
  email: string;
  pendingEmail: string;
}> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user) {
    throw new Error('कृपया पुन्हा Sign in करा.');
  }

  const trimmedEmail = newEmail.trim();
  if (!isValidEmail(trimmedEmail)) {
    throw new Error('कृपया वैध ईमेल पत्ता प्रविष्ट करा.');
  }

  const currentEmail = (userData.user.email ?? '').trim().toLowerCase();
  if (trimmedEmail.toLowerCase() === currentEmail) {
    throw new Error('नवीन ईमेल सध्याच्या ईमेलपेक्षा वेगळा असावा.');
  }

  const emailRedirectTo =
    typeof window !== 'undefined' ? window.location.origin : undefined;

  const { data, error } = await db.auth.updateUser(
    { email: trimmedEmail },
    emailRedirectTo ? { emailRedirectTo } : undefined
  );
  if (error) throw error;

  return {
    email: data.user?.email ?? userData.user.email ?? '',
    pendingEmail:
      typeof data.user?.new_email === 'string' && data.user.new_email
        ? data.user.new_email
        : trimmedEmail,
  };
}

export async function changeProfilePassword(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<void> {
  const db = client();
  const { data: userData, error: userError } = await db.auth.getUser();
  if (userError || !userData.user || !userData.user.email) {
    throw new Error('कृपया पुन्हा Sign in करा.');
  }

  if (!input.currentPassword) {
    throw new Error('कृपया सध्याचा पासवर्ड प्रविष्ट करा.');
  }

  const pairError = validateNewPasswordPair(input.newPassword, input.confirmPassword);
  if (pairError) {
    throw new Error(pairError);
  }

  if (input.newPassword === input.currentPassword) {
    throw new Error('नवीन पासवर्ड सध्याच्या पासवर्डपेक्षा वेगळा असावा.');
  }

  const { error: reauthError } = await db.auth.signInWithPassword({
    email: userData.user.email,
    password: input.currentPassword,
  });
  if (reauthError) {
    throw new Error('सध्याचा पासवर्ड चुकीचा आहे. कृपया पुन्हा तपासा.');
  }

  const { error: updateError } = await db.auth.updateUser({
    password: input.newPassword,
  });
  if (updateError) throw updateError;
}
