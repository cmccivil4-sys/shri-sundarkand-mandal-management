import React, { useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Wallet } from 'lucide-react';
import type { DepartmentKey } from '../../types/Transaction';
import { DEPARTMENTS } from '../../utils/departments';
import { buildCloudLifetimeSummary, loadCloudFinancialSnapshot } from '../../services/cloudReportingService';

interface Props {
  onSelectDepartment: (department: DepartmentKey) => void;
}

const money = (value: number) => `₹${value.toLocaleString('mr-IN', { maximumFractionDigits: 2 })}`;

export const DepartmentOverview: React.FC<Props> = ({ onSelectDepartment }) => {
  const [summary, setSummary] = useState<ReturnType<typeof buildCloudLifetimeSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadCloudFinancialSnapshot()
      .then((snapshot) => {
        if (active) setSummary(buildCloudLifetimeSummary(snapshot.transactions));
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : 'विभागनिहाय हिशेब लोड करता आला नाही.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  if (loading) return <p className="rounded-lg border bg-white p-4 text-sm text-gray-500">विभागनिहाय हिशेब लोड होत आहे…</p>;
  if (error) return <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!summary) return null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-500">एकूण जमा</p>
          <p className="mt-1 text-xl font-bold text-green-700">{money(summary.consolidated.totalIncome)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-500">एकूण खर्च</p>
          <p className="mt-1 text-xl font-bold text-red-700">{money(summary.consolidated.totalExpense)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-sm text-gray-500">एकूण शिल्लक</p>
          <p className="mt-1 text-xl font-bold text-blue-800">{money(summary.consolidated.balance)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {DEPARTMENTS.map((department) => {
          const item = summary.departments[department.key];
          return (
            <button
              key={department.key}
              type="button"
              onClick={() => onSelectDepartment(department.key)}
              className="rounded-xl border bg-white p-4 text-left shadow-sm transition hover:border-amber-400 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-amber-500"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-gray-900">{department.label}</h3>
                  <p className="mt-1 text-xs text-gray-500">{department.description}</p>
                </div>
                <Wallet className="h-5 w-5 shrink-0 text-amber-700" />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
                <div><p className="text-gray-500">जमा</p><p className="mt-1 font-semibold text-green-700">{money(item.totalIncome)}</p></div>
                <div><p className="text-gray-500">खर्च</p><p className="mt-1 font-semibold text-red-700">{money(item.totalExpense)}</p></div>
                <div><p className="text-gray-500">शिल्लक</p><p className="mt-1 font-semibold text-blue-800">{money(item.balance)}</p></div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-gray-500">
                <span>{item.transactionCount} नोंदी</span>
                {item.pendingCount > 0 && <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-800">प्रलंबित खर्च: {item.pendingCount}</span>}
                <span className="ml-auto inline-flex items-center gap-1 text-forest">तपशील पहा <ArrowDownLeft className="h-3.5 w-3.5" /></span>
              </div>
            </button>
          );
        })}
      </div>
      <p className="text-xs text-gray-500">ही सर्वकालीन विभागनिहाय माहिती आहे. निवडलेल्या महिन्याचा अचूक जमा-खर्च अहवाल “मासिक नोंदी व अहवाल” टॅबमध्ये उपलब्ध आहे.</p>
    </div>
  );
};
