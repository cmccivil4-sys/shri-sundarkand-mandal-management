import React, { useState } from 'react';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { ExpenseTable } from '../components/expenses/ExpenseTable';

const Expenses: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);
  const handleRefresh = () => setRefreshKey(prev => prev + 1);

  return (
    <div className="space-y-4 p-4">
      <h2 className="text-xl font-semibold text-gray-800">खर्च व्यवस्थापन</h2>
      <ExpenseForm onSuccess={handleRefresh} />
      <ExpenseTable key={refreshKey} onRefresh={handleRefresh} />
    </div>
  );
};

export default Expenses;