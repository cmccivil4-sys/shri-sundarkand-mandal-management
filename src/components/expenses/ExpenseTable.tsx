import React from 'react';
import { CloudLedgerTable } from '../ledger/CloudLedgerTable';
export const ExpenseTable: React.FC<{onRefresh?:()=>void}> = ({onRefresh}) => <CloudLedgerTable kind="EXPENSE" onRefresh={onRefresh}/>;
