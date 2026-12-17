import React, { useEffect, useState } from 'react';
import { PlusCircle, List } from 'lucide-react';
import { IncomeForm } from '../components/income/IncomeForm';
import { IncomeTable } from '../components/income/IncomeTable';
import { CollapsibleSection } from '../components/common/CollapsibleSection';
import { getActiveMandalContext } from '../services/supabaseLedgerService';

type IncomeSubtab = 'add' | 'list';

const Income: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<IncomeSubtab | null>(null);

  useEffect(() => {
    let active = true;
    getActiveMandalContext()
      .then((ctx) => {
        if (active) setIsAdmin(ctx.role === 'admin');
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'वापरकर्ता भूमिका तपासता आली नाही.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = () => setRefreshKey((k) => k + 1);
  const toggleTab = (tab: IncomeSubtab) => setActiveTab((prev) => (prev === tab ? null : tab));

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b">
        <h2 className="text-2xl font-bold text-gray-800">जमा व्यवस्थापन</h2>
        <p className="text-sm text-gray-500 mt-1">खालीलपैकी आवश्यक विभागावर क्लिक करून उघडा.</p>
      </div>

      <CollapsibleSection
        id="income-add"
        title="नवीन जमा नोंद जोडा"
        subtitle={isAdmin ? 'देणगी, वर्गणी व कार्यक्रम जमा नोंद प्रविष्ट करा.' : 'जमा नोंद अधिकाराची माहिती'}
        icon={<PlusCircle className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeTab === 'add'}
        onToggle={() => toggleTab('add')}
      >
        {loading ? (
          <p className="text-sm text-gray-500">प्रवेश तपासत आहे…</p>
        ) : error ? (
          <p role="alert" className="text-red-700">{error}</p>
        ) : isAdmin ? (
          <IncomeForm onSuccess={handleRefresh} />
        ) : (
          <p className="rounded border bg-amber-50 p-3 text-sm text-amber-800">
            जमा नोंद करण्याचा अधिकार फक्त प्रशासकाला आहे. आपण जमा नोंदी पाहू शकता.
          </p>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        id="income-list"
        title="जमा नोंदी यादी"
        subtitle="नोंदवलेल्या सर्व जमा व्यवहारांची यादी व शोध"
        icon={<List className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeTab === 'list'}
        onToggle={() => toggleTab('list')}
      >
        <IncomeTable key={refreshKey} onRefresh={handleRefresh} />
      </CollapsibleSection>
    </div>
  );
};

export default Income;
