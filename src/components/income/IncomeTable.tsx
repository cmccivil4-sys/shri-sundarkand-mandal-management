import React from 'react';
import { CloudLedgerTable } from '../ledger/CloudLedgerTable';
export const IncomeTable: React.FC<{onRefresh?:()=>void}> = ({onRefresh}) => <CloudLedgerTable kind="INCOME" onRefresh={onRefresh}/>;
