import { supabase } from '../lib/supabase';
import { getActiveMandalContext } from './supabaseLedgerService';

function client() {
  if (!supabase) throw new Error('Supabase configuration is missing.');
  return supabase;
}

export async function getAdminPinStatus(): Promise<boolean> {
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') throw new Error('फक्त सक्रिय Admin ही सुविधा वापरू शकतात.');
  const { data, error } = await client().rpc('get_admin_security_pin_status', { p_mandal_id: mandalId });
  if (error) throw error;
  return data === true;
}

export async function setAdminPin(newPin: string, currentPin?: string): Promise<boolean> {
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') throw new Error('फक्त सक्रिय Admin PIN सेट करू शकतात.');
  const { data, error } = await client().rpc('set_admin_security_pin', {
    p_mandal_id: mandalId, p_new_pin: newPin, p_current_pin: currentPin ?? null,
  });
  if (error) throw error;
  return data === true;
}

export async function verifyAdminPin(pin: string): Promise<boolean> {
  const { mandalId, role } = await getActiveMandalContext();
  if (role !== 'admin') throw new Error('फक्त सक्रिय Admin PIN तपासू शकतात.');
  const { data, error } = await client().rpc('verify_admin_security_pin', {
    p_mandal_id: mandalId, p_pin: pin,
  });
  if (error) throw error;
  return data === true;
}
