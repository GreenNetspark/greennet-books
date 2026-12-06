"use client";

import { TransactionsWorkspace } from "@/features/transactions/components/TransactionsWorkspace";

export default function PurchasesDebitNotesPage() {
  return <TransactionsWorkspace mode="DEBIT_NOTE" />;
}