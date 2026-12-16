import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LockKeyhole, LogOut } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { usePinVerification } from '../../contexts/PinVerificationContext';

const routeTitles:Record<string,string>={
 '/dashboard':'डॅशबोर्ड','/income':'जमा व्यवस्थापन','/expenses':'खर्च व्यवस्थापन',
 '/programs':'कार्यक्रम व उत्सव','/members':'सभासद व्यवस्थापन','/reports':'आर्थिक अहवाल',
 '/backup':'Cloud Backup व Export','/settings':'सेटिंग्ज'
};
export const Header:React.FC=()=>{
 const location=useLocation();
 const [email,setEmail]=useState('');
 const {openManagePinModal}=usePinVerification();
 useEffect(()=>{let alive=true;if(!supabase)return;
  supabase.auth.getUser().then(({data})=>{if(alive)setEmail(data.user?.email??'');});
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>setEmail(session?.user.email??''));
  return()=>{alive=false;data.subscription.unsubscribe();};
 },[]);
 const title=routeTitles[location.pathname]||'श्री सुंदरकांड मंडळ हिशोब व्यवस्थापन';
 const signOut=async()=>{if(supabase)await supabase.auth.signOut();};
 return <header className="bg-forest text-white p-4 pl-14 md:pl-4 shadow-md flex justify-between items-center gap-3"><h1 className="text-xl md:text-2xl font-bold">{title}</h1><div className="flex items-center gap-2 sm:gap-3"><span className="hidden sm:block max-w-48 truncate text-xs opacity-90">{email}</span><button type="button" onClick={openManagePinModal} className="inline-flex items-center gap-1.5 rounded border border-white/30 px-2.5 py-2 text-xs sm:text-sm hover:bg-white/10" aria-label="माझा सुरक्षा PIN"><LockKeyhole className="h-4 w-4"/><span>माझा PIN</span></button><button onClick={signOut} className="inline-flex items-center gap-2 rounded border border-white/30 px-3 py-2 text-sm hover:bg-white/10" aria-label="Sign out"><LogOut className="h-4 w-4"/><span className="hidden sm:inline">Sign out</span></button></div></header>;
};
