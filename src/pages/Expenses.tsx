import React, { useState } from 'react';
import { PlusCircle, List } from 'lucide-react';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { ExpenseTable } from '../components/expenses/ExpenseTable';
import { CollapsibleSection } from '../components/common/CollapsibleSection';

type ExpenseSubtab = 'add' | 'list';

const Expenses: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<ExpenseSubtab | null>(null);
  const handleRefresh = () => setRefreshKey((prev) => prev + 1);
  const toggleTab = (tab: ExpenseSubtab) => setActiveTab((prev) => (prev === tab ? null : tab));

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b">
        <h2 className="text-2xl font-bold text-gray-800">खर्च व्यवस्थापन</h2>
        <p className="text-sm text-gray-500 mt-1">खालीलपैकी आवश्यक विभागावर क्लिक करून उघडा.</p>
      </div>

      <CollapsibleSection
        id="expense-add"
        title="नवीन खर्च नोंद सादर करा"
        subtitle="नियमित किंवा कार्यक्रम खर्चाची नोंद सादर करा."
        icon={<PlusCircle className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeTab === 'add'}
        onToggle={() => toggleTab('add')}
      >
        <ExpenseForm onSuccess={handleRefresh} />
      </CollapsibleSection>

      <CollapsibleSection
        id="expense-list"
        title="खर्च नोंदी यादी व मंजुरी"
        subtitle="खर्च व्यवहारांची यादी व प्रलंबित मंजुरी पहा."
        icon={<List className="w-5 h-5 text-forest shrink-0" />}
        isOpen={activeTab === 'list'}
        onToggle={() => toggleTab('list')}
      >
        <ExpenseTable key={refreshKey} onRefresh={handleRefresh} />
      </CollapsibleSection>
    </div>
  );
};

export default Expenses;