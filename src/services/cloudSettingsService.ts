import { supabase } from '../lib/supabase';
import type { MandalSettings } from '../types/Transaction';
export const CLOUD_DEFAULT_SETTINGS:MandalSettings={
 mandalName:'श्री सुंदरकांड मंडळ',registrationNumber:'',address:'',
 defaultPaymentMode:'CASH',defaultScope:'REGULAR',showCancelledInReports:true,
 includePaymentBreakdownInExport:true,currencySymbol:'₹',updatedAt:''
};
async function context(){
 if(!supabase) throw new Error('Supabase configuration is missing.');
 const {data:u,error:ue}=await supabase.auth.getUser(); if(ue||!u.user) throw new Error('Please sign in.');
 const {data:m,error:me}=await supabase.from('mandal_members').select('mandal_id').eq('user_id',u.user.id).eq('is_active',true).single();
 if(me) throw me; return {db:supabase,mandalId:m.mandal_id};
}
export async function getCloudSettings():Promise<MandalSettings>{
 const {db,mandalId}=await context();
 const {data,error}=await db.from('mandal_settings').select('*').eq('mandal_id',mandalId).single();
 if(error) throw error;
 return {mandalName:data.mandal_name,registrationNumber:data.registration_number??'',address:data.address??'',
 currencySymbol:data.currency_symbol,defaultPaymentMode:data.default_payment_mode,
 defaultScope:data.default_scope,showCancelledInReports:data.show_cancelled_in_reports,
 includePaymentBreakdownInExport:data.include_payment_breakdown_in_export,updatedAt:data.updated_at};
}
export async function saveCloudSettings(s:MandalSettings):Promise<MandalSettings>{
 const {db,mandalId}=await context();
 const {error}=await db.rpc('upsert_mandal_settings',{p_mandal_id:mandalId,p_mandal_name:s.mandalName,
 p_registration_number:s.registrationNumber||null,p_address:s.address||null,p_currency_symbol:s.currencySymbol,
 p_default_payment_mode:s.defaultPaymentMode,p_default_scope:s.defaultScope,
 p_show_cancelled_in_reports:s.showCancelledInReports,p_include_payment_breakdown_in_export:s.includePaymentBreakdownInExport});
 if(error) throw error;
 return getCloudSettings();
}
