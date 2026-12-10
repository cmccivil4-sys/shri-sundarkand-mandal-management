import React, { useState } from 'react';
import { IncomeForm } from '../components/income/IncomeForm';
import { IncomeTable } from '../components/income/IncomeTable';

const Income: React.FC = () => {
  // Simple state to trigger re‑render of the table after a new record is added/edited.
  const [refreshKey, setRefreshKey] = useState(0);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  return (
    <div className="space-y-6">
      <h2 className="text-xl font-semibold text-gray-800">जमा व्यवस्थापन</h2>
      {/* Income entry form */}
      <IncomeForm onSuccess={handleRefresh} />
      {/* Income list table – key forces re‑mount when refreshKey changes */}
      <IncomeTable key={refreshKey} onRefresh={handleRefresh} />
    </div>
  );
};

export default Income;
