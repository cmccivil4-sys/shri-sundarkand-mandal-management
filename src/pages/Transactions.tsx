import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, PlusCircle, List, Calendar } from 'lucide-react';
import { CollapsibleSection } from '../components/common/CollapsibleSection';
import { IncomeForm } from '../components/income/IncomeForm';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { CloudLedgerTable } from '../components/ledger/CloudLedgerTable';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { getRolePermissions } from '../utils/rolePermissions';

type MainAccountingSection = 'income' | 'expense' | null;
type SubPanel = 'add' | 'list' | null;

const Transactions: React.FC = () => {
  const [refreshKey, setRefreshKey] = useState(0);
  const [canAddIncome, setCanAddIncome] = useState(false);
  const [loadingRole, setLoadingRole] = useState(true);
  const [roleError, setRoleError] = useState('');

  const [openSection, setOpenSection] = useState<MainAccountingSection>(null);
  const [incomeSub, setIncomeSub] = useState<SubPanel>(null);
  const [expenseSub, setExpenseSub] = useState<SubPanel>(null);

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

  const toggleMain = (section: Exclude<MainAccountingSection, null>) => {
    setOpenSection((prev) => (prev === section ? null : section));
  };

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
        नियमित मंडळ आणि कार्यक्रम खाती पूर्णपणे स्वतंत्र ठेवली आहेत. या टॅबमध्ये फक्त <strong>नियमित मंडळ (REGULAR)</strong> व्यवहार दिसतात; कार्यक्रमांचे जमा-खर्च व्यवहार फक्त <strong>कार्यक्रम व्यवस्थापन</strong> टॅबमध्ये नोंदवले व पाहिले जातात.
      </p>

      {/* Expandable Income Section */}
      <CollapsibleSection
        id="accounting-income-section"
        title="जमा व्यवस्थापन (नियमित)"
        subtitle="नियमित देणगी, वर्गणी व दानपेटी जमा नोंदी जोडा, शोधा आणि पावत्या शेअर करा."
        icon={<ArrowDownLeft className="h-5 w-5 text-emerald-700 shrink-0" />}
        isOpen={openSection === 'income'}
        onToggle={() => toggleMain('income')}
      >
        <div className="space-y-4">
          <CollapsibleSection
            id="accounting-income-add"
            title="नवीन नियमित जमा नोंद जोडा"
            subtitle={canAddIncome ? 'नियमित देणगी, वर्गणी किंवा इतर जमा नोंद प्रविष्ट करा.' : 'जमा नोंद अधिकाराची माहिती'}
            icon={<PlusCircle className="h-4 w-4 text-forest shrink-0" />}
            isOpen={incomeSub === 'add'}
            onToggle={() => setIncomeSub((prev) => (prev === 'add' ? null : 'add'))}
          >
            {loadingRole ? (
              <p className="text-sm text-gray-500">प्रवेश तपासत आहे…</p>
            ) : roleError ? (
              <p role="alert" className="text-sm text-red-700">{roleError}</p>
            ) : canAddIncome ? (
              <IncomeForm lockScope="REGULAR" onSuccess={handleRefresh} />
            ) : (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                नवीन जमा नोंद करण्याचा अधिकार फक्त मुख्य प्रशासकाला (Admin) आहे. Co-Admin जमा नोंदी पाहू, संपादित करू व पावत्या शेअर करू शकतात.
              </p>
            )}
          </CollapsibleSection>

          <CollapsibleSection
            id="accounting-income-list"
            title="नियमित जमा नोंदी यादी"
            subtitle="फक्त नियमित मंडळ खात्यातील जमा व्यवहार व अधिकृत पावती शेअरिंग"
            icon={<List className="h-4 w-4 text-forest shrink-0" />}
            isOpen={incomeSub === 'list'}
            onToggle={() => setIncomeSub((prev) => (prev === 'list' ? null : 'list'))}
          >
            <CloudLedgerTable key={`inc-${refreshKey}`} kind="INCOME" scopeFilter="REGULAR" onRefresh={handleRefresh} />
          </CollapsibleSection>
        </div>
      </CollapsibleSection>

      {/* Expandable Expense Section */}
      <CollapsibleSection
        id="accounting-expense-section"
        title="खर्च व्यवस्थापन (नियमित)"
        subtitle="नियमित खर्च सादर करा, मंजुरी प्रक्रिया पूर्ण करा आणि व्हाउचर/पावती शेअर करा."
        icon={<ArrowUpRight className="h-5 w-5 text-red-700 shrink-0" />}
        isOpen={openSection === 'expense'}
        onToggle={() => toggleMain('expense')}
      >
        <div className="space-y-4">
          <CollapsibleSection
            id="accounting-expense-add"
            title="नवीन नियमित खर्च नोंद सादर करा"
            subtitle="नियमित मंडळ खर्चाची नोंद सादर करा."
            icon={<PlusCircle className="h-4 w-4 text-forest shrink-0" />}
            isOpen={expenseSub === 'add'}
            onToggle={() => setExpenseSub((prev) => (prev === 'add' ? null : 'add'))}
          >
            <ExpenseForm lockScope="REGULAR" onSuccess={handleRefresh} />
          </CollapsibleSection>

          <CollapsibleSection
            id="accounting-expense-list"
            title="नियमित खर्च नोंदी यादी व मंजुरी"
            subtitle="फक्त नियमित मंडळ खात्यातील खर्च व्यवहार व प्रलंबित मंजुरी"
            icon={<List className="h-4 w-4 text-forest shrink-0" />}
            isOpen={expenseSub === 'list'}
            onToggle={() => setExpenseSub((prev) => (prev === 'list' ? null : 'list'))}
          >
            <CloudLedgerTable key={`exp-${refreshKey}`} kind="EXPENSE" scopeFilter="REGULAR" onRefresh={handleRefresh} />
          </CollapsibleSection>
        </div>
      </CollapsibleSection>
    </div>
  );
};

export default Transactions;
