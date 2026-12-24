import { supabase } from '../lib/supabase';
import type { Program } from '../types/Transaction';
type ProgramRow={id:string;name:string;date:string;description:string|null;status:Program['status']};
const map=(r:ProgramRow):Program=>({id:r.id,name:r.name,date:r.date,description:r.description??undefined,status:r.status});
async function context(){
 if(!supabase) throw new Error('Supabase configuration is missing.');
 const {data:u,error:ue}=await supabase.auth.getUser(); if(ue||!u.user) throw new Error('Please sign in.');
 const {data,error}=await supabase.rpc('get_current_mandal_context');
 if(error) throw error;
 const m=Array.isArray(data)?data[0]:data;
 if(!m?.mandal_id) throw new Error('Mandal access is not approved for this account.');
 return {db:supabase,mandalId:m.mandal_id,userId:u.user.id,role:m.role as string};
}
export async function listCloudPrograms():Promise<Program[]>{
 const {db,mandalId}=await context(); const {data,error}=await db.from('programs').select('*').eq('mandal_id',mandalId).order('date',{ascending:false});
 if(error) throw error; return (data??[]).map((r:ProgramRow)=>map(r));
}
export async function createCloudProgram(input:Omit<Program,'id'>):Promise<Program>{
 const {db,mandalId,userId}=await context();
 const {data,error}=await db.from('programs').insert({mandal_id:mandalId,name:input.name.trim(),date:input.date,description:input.description?.trim()||null,status:input.status,created_by:userId})
 .select('*').single(); if(error) throw error; return map(data as ProgramRow);
}
export async function updateCloudProgram(id:string,input:Partial<Omit<Program,'id'>>):Promise<Program>{
 const {db,userId}=await context(); const patch:Record<string,unknown>={updated_by:userId};
 if(input.name!==undefined) patch.name=input.name.trim(); if(input.date!==undefined) patch.date=input.date;
 if(input.description!==undefined) patch.description=input.description.trim()||null; if(input.status!==undefined) patch.status=input.status;
 const {data,error}=await db.from('programs').update(patch).eq('id',id).select('*').single();
 if(error) throw error; return map(data as ProgramRow);
}
export async function deleteCloudProgram(id:string):Promise<void>{
 const {db}=await context(); const {error}=await db.from('programs').delete().eq('id',id); if(error) throw error;
}
