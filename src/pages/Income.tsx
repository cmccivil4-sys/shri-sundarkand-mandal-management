import React, { useEffect, useState } from 'react';
import { IncomeForm } from '../components/income/IncomeForm';
import { IncomeTable } from '../components/income/IncomeTable';
import { getActiveMandalContext } from '../services/supabaseLedgerService';

const Income: React.FC = () => {
  const [refreshKey,setRefreshKey]=useState(0);
  const [isAdmin,setIsAdmin]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{let active=true;
    getActiveMandalContext().then(ctx=>{if(active)setIsAdmin(ctx.role==='admin');})
      .catch(e=>{if(active)setError(e instanceof Error?e.message:'वापरकर्ता भूमिका तपासता आली नाही.');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[]);
  const handleRefresh=()=>setRefreshKey(k=>k+1);
  return <div className="space-y-6">
    <h2 className="text-xl font-semibold text-gray-800">जमा व्यवस्थापन</h2>
    {loading?<p className="text-sm text-gray-500">प्रवेश तपासत आहे…</p>:error?<p role="alert" className="text-red-700">{error}</p>:isAdmin?<IncomeForm onSuccess={handleRefresh}/>:<p className="rounded border bg-amber-50 p-3 text-sm text-amber-800">जमा नोंद करण्याचा अधिकार फक्त प्रशासकाला आहे. आपण जमा नोंदी पाहू शकता.</p>}
    <IncomeTable key={refreshKey} onRefresh={handleRefresh}/>
  </div>;
};
export default Income;
