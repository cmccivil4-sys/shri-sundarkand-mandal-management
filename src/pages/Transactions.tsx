import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, List, Calendar } from 'lucide-react';
import { SectionOverviewCard, SectionPageFrame } from '../components/common/SectionPageView';
import { IncomeForm } from '../components/income/IncomeForm';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { CloudLedgerTable } from '../components/ledger/CloudLedgerTable';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';
import type { DepartmentKey } from '../types/Transaction';
import { getDepartmentLabel, isDepartmentKey } from '../utils/departments';
import { DepartmentOverview } from '../components/transactions/DepartmentOverview';

type MainAccountingSection = 'income' | 'expense';
type SubPanel = 'add' | 'list';

const isMainSection = (v: string | null): v is MainAccountingSection =>
  v === 'income' || v === 'expense';
const isSubPanel = (v: string | null): v is SubPanel =>
  v === 'add' || v === 'list';

const Transactions: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [refreshKey, setRefreshKey] = useState(0);
  const [canAddIncome, setCanAddIncome] = useState(false);
  const [loadingRole, setLoadingRole] = useState(true);
  const [roleError, setRoleError] = useState('');

  const rawDepartment = searchParams.get('dept');
  const activeDepartment: DepartmentKey | null = isDepartmentKey(rawDepartment) ? rawDepartment : null;
  const rawSection = searchParams.get('section');
  const activeSection: MainAccountingSection | null = isMainSection(rawSection) ? rawSection : null;
  const rawSub = searchParams.get('sub');
  const activeSub: SubPanel | null = isSubPanel(rawSub) ? rawSub : null;

  useEffect(() => {
    let active = true;
    getActiveMandalContext()
      .then((ctx) => {
        if (active) {
          const perms = getRolePermissions(ctx.role);
          setCanAddIncome(perms.canAddIncome);
        }
      })
      .catch((e) => {
        if (active) {
          setRoleError(e instanceof Error ? e.message : 'वापरकर्ता भूमिका तपासता आली नाही.');
        }
      })
      .finally(() => {
        if (active) setLoadingRole(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  const navigateDepartment = (department: DepartmentKey | null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (department) next.set('dept', department);
      else next.delete('dept');
      next.delete('section');
      next.delete('sub');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateSection = (section: MainAccountingSection | null, sub: SubPanel | null = null) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (section) next.set('section', section);
      else next.delete('section');
      if (section && sub) next.set('sub', sub);
      else next.delete('sub');
      return next;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Legacy REGULAR accounting remains scopeFilter="REGULAR"; only KARYAKRAM_UTSAV views opt into PROGRAM rows.
  const mainTabs = [
    { key: 'income' as const, label: 'जमा व्यवस्थापन' },
    { key: 'expense' as const, label: 'खर्च व्यवस्थापन' },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-gold-light bg-cream px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="min-w-0">
          <h2 className="page-title text-maroon">जमा-खर्च व्यवस्थापन</h2>
          <p className="mt-1 body-copy text-[#6B4E3B]">
            नियमित मंडळ खात्यातील जमा आणि खर्च स्वतंत्रपणे व्यवस्थापित करा. पावती क्रमांक व WhatsApp/SMS पावती शेअरिंग येथे उपलब्ध आहे.
          </p>
        </div>
        <Link
          to="/programs"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gold-light bg-white px-3.5 py-2 text-sm font-medium text-maroon hover:bg-cream-deep transition whitespace-nowrap"
        >
          <Calendar className="h-4 w-4 text-forest" />
          <span>कार्यक्रम व्यवहार पहा</span>
        </Link>
      </div>

      <p className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs sm:text-[13px] text-amber-900 leading-relaxed">
        {activeDepartment === 'KARYAKRAM_UTSAV'
          ? <>कार्यक्रम व उत्सव विभागात नियमित उत्सव व्यवहार आणि <strong>कार्यक्रम व्यवस्थापनातील PROGRAM व्यवहार</strong> एकत्रित दिसतात; मात्र दोन्ही खाते प्रकार स्वतंत्र राहतात. नवीन कार्यक्रम व्यवहार कार्यक्रम व्यवस्थापनातून नोंदवा.</>
          : <>नियमित मंडळ आणि कार्यक्रम खाती स्वतंत्र आहेत. येथे <strong>REGULAR</strong> व्यवहार दिसतात; कार्यक्रमांचे जमा-खर्च व्यवहार <strong>कार्यक्रम व्यवस्थापन</strong> टॅबमध्ये नोंदवले जातात.</>}
      </p>

      {activeSection === 'income' ? (
        <SectionPageFrame
          id="accounting-income-section"
          parentLabel={activeDepartment ? getDepartmentLabel(activeDepartment) : "जमा-खर्च व्यवस्थापन"}
          activeKey="income"
          activeLabel={activeDepartment ? `${getDepartmentLabel(activeDepartment)} · ${activeSub === 'add' ? 'नवीन जमा' : activeSub === 'list' ? 'जमा नोंदी' : 'जमा व्यवस्थापन'}` : activeSub === 'add' ? 'नवीन नियमित जमा नोंद' : activeSub === 'list' ? 'नियमित जमा नोंदी यादी' : 'जमा व्यवस्थापन (नियमित)'}
          activeSubtitle={activeDepartment ? 'निवडलेल्या विभागातील जमा नोंदी व्यवस्थापित करा.' : 'नियमित देणगी, वर्गणी व दानपेटी जमा नोंदी जोडा, शोधा आणि पावत्या शेअर करा.'}
          activeIcon={<ArrowDownLeft className="h-5 w-5 text-emerald-700 shrink-0" />}
          tabs={mainTabs}
          onBack={() => (activeSub ? navigateSection('income', null) : activeDepartment ? navigateDepartment(null) : navigateSection(null))}
          onSelectTab={(key) => navigateSection(key, null)}
        >
          {activeSub === 'add' ? (
            <div className="space-y-4">
              {loadingRole ? (
                <p className="text-sm text-gray-500">प्रवेश तपासत आहे…</p>
              ) : roleError ? (
                <p role="alert" className="text-sm text-red-700">{roleError}</p>
              ) : canAddIncome ? (
                <IncomeForm lockScope="REGULAR" defaultDepartment={activeDepartment ?? undefined} onSuccess={handleRefresh} />
              ) : (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  नवीन जमा नोंद करण्याचा अधिकार फक्त मुख्य प्रशासकाला (Admin) आहे. Co-Admin जमा नोंदी पाहू, संपादित करू व पावत्या शेअर करू शकतात.
                </p>
              )}
            </div>
          ) : activeSub === 'list' ? (
            <CloudLedgerTable key={`inc-${refreshKey}-${activeDepartment ?? "all"}`} kind="INCOME" scopeFilter={activeDepartment === "KARYAKRAM_UTSAV" ? "ALL" : "REGULAR"} departmentFilter={activeDepartment ?? undefined} onRefresh={handleRefresh} />
          ) : (
            <div className="space-y-3">
              <SectionOverviewCard
                id="accounting-income-add"
                title={activeDepartment === "KARYAKRAM_UTSAV" ? "नवीन नियमित उत्सव जमा नोंद" : "नवीन नियमित जमा नोंद जोडा"}
                subtitle={canAddIncome ? (activeDepartment === 'KARYAKRAM_UTSAV' ? 'नियमित उत्सव जमा नोंद; कार्यक्रम जमा कार्यक्रम व्यवस्थापनातून नोंदवा.' : 'नियमित देणगी, वर्गणी किंवा इतर जमा नोंद प्रविष्ट करा.') : 'जमा नोंद अधिकाराची माहिती'}
                icon={<PlusCircle className="h-5 w-5 text-forest shrink-0" />}
                onClick={() => navigateSection('income', 'add')}
              />
              <SectionOverviewCard
                id="accounting-income-list"
                title="नियमित जमा नोंदी यादी"
                subtitle={activeDepartment === "KARYAKRAM_UTSAV" ? "नियमित उत्सव आणि कार्यक्रम व्यवस्थापनातील जमा व्यवहार व पावत्या." : "फक्त नियमित मंडळ खात्यातील जमा व्यवहार व अधिकृत पावती शेअरिंग"}
                icon={<List className="h-5 w-5 text-forest shrink-0" />}
                onClick={() => navigateSection('income', 'list')}
              />
            </div>
          )}
        </SectionPageFrame>
      ) : activeSection === 'expense' ? (
        <SectionPageFrame
          id="accounting-expense-section"
          parentLabel={activeDepartment ? getDepartmentLabel(activeDepartment) : "जमा-खर्च व्यवस्थापन"}
          activeKey="expense"
          activeLabel={activeDepartment ? `${getDepartmentLabel(activeDepartment)} · ${activeSub === 'add' ? 'नवीन खर्च' : activeSub === 'list' ? 'खर्च नोंदी' : 'खर्च व्यवस्थापन'}` : activeSub === 'add' ? 'नवीन नियमित खर्च नोंद' : activeSub === 'list' ? 'नियमित खर्च नोंदी यादी' : 'खर्च व्यवस्थापन (नियमित)'}
          activeSubtitle={activeDepartment ? 'निवडलेल्या विभागातील खर्च, मंजुरी आणि व्हाउचर व्यवस्थापित करा.' : 'नियमित खर्च सादर करा, मंजुरी प्रक्रिया पूर्ण करा आणि व्हाउचर/पावती शेअर करा.'}
          activeIcon={<ArrowUpRight className="h-5 w-5 text-red-700 shrink-0" />}
          tabs={mainTabs}
          onBack={() => (activeSub ? navigateSection('expense', null) : activeDepartment ? navigateDepartment(null) : navigateSection(null))}
          onSelectTab={(key) => navigateSection(key, null)}
        >
          {activeSub === 'add' ? (
            <ExpenseForm lockScope="REGULAR" defaultDepartment={activeDepartment ?? undefined} onSuccess={handleRefresh} />
          ) : activeSub === 'list' ? (
            <CloudLedgerTable key={`exp-${refreshKey}-${activeDepartment ?? "all"}`} kind="EXPENSE" scopeFilter={activeDepartment === "KARYAKRAM_UTSAV" ? "ALL" : "REGULAR"} departmentFilter={activeDepartment ?? undefined} onRefresh={handleRefresh} />
          ) : (
            <div className="space-y-3">
              <SectionOverviewCard
                id="accounting-expense-add"
                title={activeDepartment === "KARYAKRAM_UTSAV" ? "नवीन नियमित उत्सव खर्च नोंद" : "नवीन नियमित खर्च नोंद सादर करा"}
                subtitle={activeDepartment === "KARYAKRAM_UTSAV" ? "नियमित उत्सव खर्च; कार्यक्रम खर्च कार्यक्रम व्यवस्थापनातून नोंदवा." : "नियमित मंडळ खर्चाची नोंद सादर करा."}
                icon={<PlusCircle className="h-5 w-5 text-forest shrink-0" />}
                onClick={() => navigateSection('expense', 'add')}
              />
              <SectionOverviewCard
                id="accounting-expense-list"
                title="नियमित खर्च नोंदी यादी व मंजुरी"
                subtitle={activeDepartment === "KARYAKRAM_UTSAV" ? "नियमित उत्सव व कार्यक्रम व्यवस्थापनातील खर्च व्यवहार आणि मंजुरी." : "फक्त नियमित मंडळ खात्यातील खर्च व्यवहार व प्रलंबित मंजुरी"}
                icon={<List className="h-5 w-5 text-forest shrink-0" />}
                onClick={() => navigateSection('expense', 'list')}
              />
            </div>
          )}
        </SectionPageFrame>
      ) : activeDepartment ? (
        <SectionPageFrame
          id={`accounting-department-${activeDepartment.toLowerCase()}`}
          parentLabel="जमा-खर्च व्यवस्थापन"
          activeKey="income"
          activeLabel={getDepartmentLabel(activeDepartment)}
          activeSubtitle="या विभागातील जमा, खर्च आणि नोंदी स्वतंत्रपणे व्यवस्थापित करा."
          activeIcon={<ArrowDownLeft className="h-5 w-5 text-emerald-700 shrink-0" />}
          tabs={mainTabs}
          onBack={() => navigateDepartment(null)}
          onSelectTab={(key) => navigateSection(key, null)}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SectionOverviewCard id={`${activeDepartment}-income-add`} title="जमा नोंद जोडा" subtitle="या विभागात नवीन जमा नोंद प्रविष्ट करा." icon={<PlusCircle className="h-5 w-5 text-forest shrink-0" />} onClick={() => navigateSection('income', 'add')} />
            <SectionOverviewCard id={`${activeDepartment}-income-list`} title="जमा नोंदी" subtitle="या विभागातील जमा नोंदी, शोध व पावत्या." icon={<List className="h-5 w-5 text-forest shrink-0" />} onClick={() => navigateSection('income', 'list')} />
            <SectionOverviewCard id={`${activeDepartment}-expense-add`} title="खर्च नोंद जोडा" subtitle="या विभागात नवीन खर्च नोंद सादर करा." icon={<PlusCircle className="h-5 w-5 text-red-700 shrink-0" />} onClick={() => navigateSection('expense', 'add')} />
            <SectionOverviewCard id={`${activeDepartment}-expense-list`} title="खर्च नोंदी व मंजुरी" subtitle="या विभागातील खर्च, मंजुरी आणि व्हाउचर." icon={<List className="h-5 w-5 text-red-700 shrink-0" />} onClick={() => navigateSection('expense', 'list')} />
          </div>
        </SectionPageFrame>
      ) : (
        <div className="space-y-3">
          <DepartmentOverview onSelectDepartment={navigateDepartment} />

        </div>
      )}
    </div>
  );
};

export default Transactions;
