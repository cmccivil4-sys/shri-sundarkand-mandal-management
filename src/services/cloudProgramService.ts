import { supabase } from '../lib/supabase';
import type { Program } from '../types/Transaction';
import { validateProgramPhotoFile } from '../utils/programPhotos';
import { validateProgramUpdateGuard } from '../utils/programs';
type ProgramRow={id:string;name:string;date:string;description:string|null;abstract:string|null;status:Program['status'];image_url:string|null};
const map=(r:ProgramRow):Program=>({id:r.id,name:r.name,date:r.date,description:r.description??undefined,abstract:r.abstract??undefined,status:r.status,imageUrl:r.image_url??undefined});
async function context(){
 if(!supabase) throw new Error('Supabase configuration is missing.');
 const {data:u,error:ue}=await supabase.auth.getUser(); if(ue||!u.user) throw new Error('Please sign in.');
 const {data:m,error:me}=await supabase.from('mandal_members').select('mandal_id').eq('user_id',u.user.id).eq('is_active',true).single();
 if(me) throw me; return {db:supabase,mandalId:m.mandal_id,userId:u.user.id};
}
export async function listCloudPrograms():Promise<Program[]>{
 const {db,mandalId}=await context(); const {data,error}=await db.from('programs').select('*').eq('mandal_id',mandalId).order('date',{ascending:false});
 if(error) throw error; return (data??[]).map((r:ProgramRow)=>map(r));
}
export async function createCloudProgram(input:Omit<Program,'id'>):Promise<Program>{
 const {db,mandalId,userId}=await context();
 const {data,error}=await db.from('programs').insert({mandal_id:mandalId,name:input.name.trim(),date:input.date,description:input.description?.trim()||null,abstract:input.abstract?.trim()||null,status:input.status,image_url:input.imageUrl||null,created_by:userId})
 .select('*').single(); if(error) throw error; return map(data as ProgramRow);
}
export async function updateCloudProgram(id:string,input:Partial<Omit<Program,'id'>>):Promise<Program>{
 const {db,userId}=await context();
 const {data:currentRow,error:currentErr}=await db.from('programs').select('status,date').eq('id',id).single();
 if(currentErr) throw currentErr;
 const guard=validateProgramUpdateGuard(
  {status:currentRow.status as Program['status'],date:String(currentRow.date)},
  {status:input.status,date:input.date}
 );
 if(!guard.allowed) throw new Error(guard.error);
 const patch:Record<string,unknown>={updated_by:userId};
 if(input.name!==undefined) patch.name=input.name.trim();
 if(input.date!==undefined) patch.date=input.date;
 if(input.description!==undefined) patch.description=input.description.trim()||null;
 if(input.abstract!==undefined) patch.abstract=input.abstract.trim()||null;
 if(input.status!==undefined) patch.status=input.status;
 if(input.imageUrl!==undefined) patch.image_url=input.imageUrl||null;
 const {data,error}=await db.from('programs').update(patch).eq('id',id).select('*').single();
 if(error) throw error; return map(data as ProgramRow);
}
export async function deleteCloudProgram(id:string):Promise<void>{
 const {db}=await context(); const {error}=await db.from('programs').delete().eq('id',id); if(error) throw error;
}


/** Upload a public event image. Storage RLS restricts writes to Admin/Co-Admin. */
export async function uploadProgramImage(file: File): Promise<string> {
 const {db,mandalId}=await context();
 const validation=validateProgramPhotoFile(file);
 if(!validation.valid) throw new Error(validation.error);
 const ext=(file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'');
 const path=mandalId + '/' + crypto.randomUUID() + '.' + ext;
 const {error}=await db.storage.from('program-event-photos').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});
 if(error) throw error;
 const {data}=db.storage.from('program-event-photos').getPublicUrl(path);
 return data.publicUrl;
}
