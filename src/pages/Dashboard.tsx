import React, { useState, useMemo } from 'react';
import {
  getMonthSummary,
  getRegularSummary,
  getAllProgramSummaries,
  getConsolidatedSummary,
  getProgramSummaryForMonth,
} from '../services/calculationService';
import { getMonthKey } from '../utils/date';
import { getPrograms } from '../services/programService';
import { Calendar, ArrowUpRight, ArrowDownLeft, Scale, Layers, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Summary } from '../types/Transaction';

const Dashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'currentMonth' | 'allTime'>('currentMonth');

  const currentMonthKey = useMemo(() => getMonthKey(new Date()), []);
  const currentMonthData = useMemo(() => getMonthSummary(currentMonthKey), [currentMonthKey]);

  // Lifetime / All-time summaries for toggle tab
  const regularLifetime = useMemo(() => getRegularSummary(), []);
  const programSummaries = useMemo(() => getAllProgramSummaries(), []);
  const programLifetime = useMemo(() => {
    return (Object.values(programSummaries) as Summary[]).reduce(
      (acc, s) => ({
        totalIncome: acc.totalIncome + s.totalIncome,
        totalExpense: acc.totalExpense + s.totalExpense,
        balance: acc.balance + s.balance,
      }),
      { totalIncome: 0, totalExpense: 0, balance: 0 }
    );
  }, [programSummaries]);
  const consolidatedLifetime = useMemo(() => getConsolidatedSummary(), []);

  const programs = useMemo(() => getPrograms(), []);
  const activeMonthProgramIds = useMemo(() => {
    return new Set(
      currentMonthData.transactions
        .filter((t) => t.scope === 'PROGRAM')
        .map((t) => t.programId ?? '')
    );
  }, [currentMonthData.transactions]);
  const hasUnmappedProgramTx = useMemo(() => {
    const knownIds = new Set(programs.map((p) => p.id));
    for (const pid of activeMonthProgramIds) {
      if (!knownIds.has(pid)) return true;
    }
    return false;
  }, [activeMonthProgramIds, programs]);

  // Format month name in Marathi / readable format
  const formatMonthTitle = (mKey: string) => {
    const [y, m] = mKey.split('-');
    const monthNames = [
      'जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून',
      'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'
    ];
    const monthIndex = parseInt(m, 10) - 1;
    return `${monthNames[monthIndex] || mKey} ${y}`;
  };

  return (
    <div className="space-y-6">
      {/* Header and Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">डॅशबोर्ड</h2>
          <p className="text-sm text-gray-500 mt-1">
            {activeTab === 'currentMonth'
              ? `चालू महिना (${formatMonthTitle(currentMonthKey)}) ची आर्थिक स्थिती व व्यवहार`
              : 'मंडळाची आजवरची एकत्रित (सर्वकालीन) आर्थिक स्थिती'}
          </p>
        </div>

        {/* View Switcher Toggle */}
        <div className="flex bg-gray-100 p-1 rounded-lg border">
          <button
            onClick={() => setActiveTab('currentMonth')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-md text-sm font-medium transition ${
              activeTab === 'currentMonth'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>चालू महिना ({currentMonthKey})</span>
          </button>
          <button
            onClick={() => setActiveTab('allTime')}
            className={`flex items-center space-x-2 px-4 py-2 rounded-md text-sm font-medium transition ${
              activeTab === 'allTime'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>एकूण एकत्रित सारांश</span>
          </button>
        </div>
      </div>

      {activeTab === 'currentMonth' ? (
        <div className="space-y-6">
          {/* Section 1: Current Month Regular Mandal Financials */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-gray-700 flex items-center space-x-2">
                <span>नियमित मंडळ हिशोब</span>
                <span className="text-xs px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-normal">
                  चालू महिना: {formatMonthTitle(currentMonthKey)}
                </span>
              </h3>
              <span className="text-xs text-gray-500">
                एकूण व्यवहार: {currentMonthData.regular.transactionCount} (सक्रिय: {currentMonthData.regular.activeCount}, रद्द: {currentMonthData.regular.cancelledCount})
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 bg-white rounded-xl shadow-xs border border-green-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-green-700">नियमित जमा (Income)</span>
                  <ArrowDownLeft className="w-4 h-4 text-green-600" />
                </div>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  ₹{currentMonthData.regular.totalIncome.toLocaleString('mr-IN')}
                </p>
                <span className="text-xs text-gray-400">रद्द नोंदी वगळून</span>
              </div>

              <div className="p-4 bg-white rounded-xl shadow-xs border border-red-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-red-700">नियमित खर्च (Expenses)</span>
                  <ArrowUpRight className="w-4 h-4 text-red-600" />
                </div>
                <p className="mt-2 text-2xl font-bold text-gray-900">
                  ₹{currentMonthData.regular.totalExpense.toLocaleString('mr-IN')}
                </p>
                <span className="text-xs text-gray-400">रद्द नोंदी वगळून</span>
              </div>

              <div className="p-4 bg-white rounded-xl shadow-xs border border-blue-200">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-blue-700">नियमित शिल्लक (Balance)</span>
                  <Scale className="w-4 h-4 text-blue-600" />
                </div>
                <p className={`mt-2 text-2xl font-bold ${currentMonthData.regular.balance >= 0 ? 'text-blue-800' : 'text-red-600'}`}>
                  ₹{currentMonthData.regular.balance.toLocaleString('mr-IN')}
                </p>
                <span className="text-xs text-gray-400">जमा − खर्च</span>
              </div>
            </div>
          </div>

          {/* Section 2: Current Month Programs Summary (Segregated) */}
        {programs.map((prog) => {
          const progSummary = getProgramSummaryForMonth(prog.id, currentMonthKey);
          const monthTxs = currentMonthData.transactions.filter(
            (t) => t.scope === 'PROGRAM' && t.programId === prog.id && !(t as any).cancelled,
          );
          const incomeCount = monthTxs.filter((t) => (t as any).receiptRequired !== undefined).length;
          const expenseCount = monthTxs.length - incomeCount;
          return (
            <div key={prog.id} className="mt-6 border border-gray-200 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-lg font-semibold text-gray-800">{prog.name}</h3>
                <span className="text-sm text-gray-500">{prog.date || ''}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-2 bg-purple-50 rounded border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम जमा</span>
                  <p className="mt-1 text-xl font-bold text-gray-800">
                    ₹{progSummary.totalIncome.toLocaleString('mr-IN')}
                  </p>
                  <span className="text-xs text-gray-400">व्यवहार: {incomeCount}</span>
                </div>
                <div className="p-2 bg-purple-50 rounded border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम खर्च</span>
                  <p className="mt-1 text-xl font-bold text-gray-800">
                    ₹{progSummary.totalExpense.toLocaleString('mr-IN')}
                  </p>
                  <span className="text-xs text-gray-400">व्यवहार: {expenseCount}</span>
                </div>
                <div className="p-2 bg-purple-50 rounded border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम शिल्लक</span>
                  <p className="mt-1 text-xl font-bold text-gray-800">
                    ₹{progSummary.balance.toLocaleString('mr-IN')}
                  </p>
                </div>
              </div>
            </div>
          );
        })}

          {currentMonthData.program.transactionCount > 0 && (activeMonthProgramIds.size > 1 || hasUnmappedProgramTx) && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-gray-700">कार्यक्रम / सण हिशोब (चालू महिना)</h3>
                <span className="text-xs text-gray-500">
                  व्यवहार संख्या: {currentMonthData.program.transactionCount}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम जमा</span>
                  <p className="mt-2 text-xl font-bold text-gray-800">
                    ₹{currentMonthData.program.totalIncome.toLocaleString('mr-IN')}
                  </p>
                </div>
                <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम खर्च</span>
                  <p className="mt-2 text-xl font-bold text-gray-800">
                    ₹{currentMonthData.program.totalExpense.toLocaleString('mr-IN')}
                  </p>
                </div>
                <div className="p-4 bg-purple-50/50 rounded-xl border border-purple-200">
                  <span className="text-xs font-medium text-purple-700">कार्यक्रम शिल्लक</span>
                  <p className="mt-2 text-xl font-bold text-gray-800">
                    ₹{currentMonthData.program.balance.toLocaleString('mr-IN')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Section 3: Current Month Transactions Details */}
          <div className="bg-white rounded-xl border shadow-xs overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-800">चालू महिन्यातील सर्व व्यवहार तपशील</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  एकूण {currentMonthData.transactions.length} नोंदी (रद्द केलेल्या नोंदींसह)
                </p>
              </div>
              <div className="flex space-x-2">
                <Link
                  to="/income"
                  className="inline-flex items-center text-xs font-medium text-blue-600 hover:text-blue-800 bg-blue-50 px-2.5 py-1.5 rounded"
                >
                  <span>जमा नोंदवा</span>
                  <ChevronRight className="w-3 h-3 ml-1" />
                </Link>
                <Link
                  to="/expenses"
                  className="inline-flex items-center text-xs font-medium text-red-600 hover:text-red-800 bg-red-50 px-2.5 py-1.5 rounded"
                >
                  <span>खर्च नोंदवा</span>
                  <ChevronRight className="w-3 h-3 ml-1" />
                </Link>
              </div>
            </div>

            <div className="overflow-x-auto">
              {currentMonthData.transactions.length === 0 ? (
                <div className="p-8 text-center text-gray-500">
                  चालू महिन्यात अद्याप कोणतेही व्यवहार नोंदवलेले नाहीत.
                </div>
              ) : (
                <table className="min-w-full text-sm">
                  <thead className="bg-gray-50 text-gray-600 text-xs">
                    <tr>
                      <th className="p-3 text-left">तारीख</th>
                      <th className="p-3 text-left">प्रकार</th>
                      <th className="p-3 text-left">खाते</th>
                      <th className="p-3 text-left">वर्ग</th>
                      <th className="p-3 text-left">वर्णन</th>
                      <th className="p-3 text-right">रक्कम (₹)</th>
                      <th className="p-3 text-center">स्थिती</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {currentMonthData.transactions.map((tx) => {
                      const isIncome = (tx as any).receiptRequired !== undefined;
                      const isCancelled = (tx as any).cancelled;
                      const programName =
                        tx.scope === 'PROGRAM'
                          ? programs.find((p) => p.id === tx.programId)?.name ?? 'कार्यक्रम'
                          : 'नियमित';

                      return (
                        <tr
                          key={tx.id}
                          className={isCancelled ? 'bg-red-50/40 text-gray-400' : 'hover:bg-gray-50/50'}
                        >
                          <td className="p-3 whitespace-nowrap">{tx.date}</td>
                          <td className="p-3 whitespace-nowrap">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                                isIncome
                                  ? 'bg-green-100 text-green-800'
                                  : 'bg-red-100 text-red-800'
                              }`}
                            >
                              {isIncome ? 'जमा' : 'खर्च'}
                            </span>
                          </td>
                          <td className="p-3 whitespace-nowrap text-xs text-gray-600">{programName}</td>
                          <td className="p-3 whitespace-nowrap">{tx.category}</td>
                          <td className="p-3">
                            <div>{tx.description}</div>
                            {isCancelled && (tx as any).cancelReason && (
                              <div className="text-xs text-red-600 mt-0.5">
                                कारण: {(tx as any).cancelReason}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-right font-medium whitespace-nowrap">
                            <span className={isCancelled ? 'line-through text-gray-400' : ''}>
                              ₹{tx.amount.toLocaleString('mr-IN')}
                            </span>
                          </td>
                          <td className="p-3 text-center whitespace-nowrap">
                            {isCancelled ? (
                              <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                                रद्द
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-green-50 text-green-700">
                                सक्रिय
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Section 4: Lifetime / All-time Consolidated Summary (Accessible via tab) */
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">नियमित मंडळ जमा (सर्वकालीन)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{regularLifetime.totalIncome.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">नियमित मंडळ खर्च (सर्वकालीन)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{regularLifetime.totalExpense.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">कार्यक्रम जमा (सर्वकालीन)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{programLifetime.totalIncome.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">कार्यक्रम खर्च (सर्वकालीन)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{programLifetime.totalExpense.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">एकूण जमा (संघटित)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{consolidatedLifetime.totalIncome.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border">
              <h3 className="text-xs font-medium text-gray-500">एकूण खर्च (संघटित)</h3>
              <p className="mt-2 text-2xl font-bold text-gray-900">
                ₹{consolidatedLifetime.totalExpense.toLocaleString('mr-IN')}
              </p>
            </div>
            <div className="p-4 bg-white rounded-xl shadow-xs border border-blue-200 bg-blue-50/20">
              <h3 className="text-xs font-medium text-blue-700">एकूण एकत्रित शिल्लक (सर्वकालीन)</h3>
              <p className="mt-2 text-2xl font-bold text-blue-900">
                ₹{consolidatedLifetime.balance.toLocaleString('mr-IN')}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
