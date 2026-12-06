"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Ban,
  ArrowRightLeft,
  CheckCircle2,
  Wallet,
  IndianRupee,
} from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/formatters";

export type PaymentsWorkspaceMode =
  | "INVOICE_PAYMENT"
  | "CUSTOMER_ADVANCE"
  | "BILL_PAYMENT"
  | "VENDOR_ADVANCE";

interface PartyOption {
  id: string;
  name: string;
  gstin?: string | null;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
  subType?: string | null;
}

interface OpenDocOption {
  id: string;
  documentNumber: string;
  issueDate: string;
  dueDate: string | null;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  status: string;
}

interface AllocationDto {
  id: string;
  transactionId: string;
  documentNumber: string;
  transactionType: string;
  transactionDate: string;
  transactionTotal: number;
  transactionBalanceDue: number;
  transactionStatus: string;
  amount: number;
  allocatedAt: string;
  notes: string | null;
  status: "POSTED" | "VOID";
  journal: { id: string; journalNumber: string; status: string } | null;
}

interface PaymentDto {
  id: string;
  paymentNumber: string;
  direction: "INCOMING" | "OUTGOING";
  kind: PaymentsWorkspaceMode;
  method:
    | "CASH"
    | "BANK_TRANSFER"
    | "UPI"
    | "CHEQUE"
    | "DEMAND_DRAFT"
    | "PAYMENT_LINK";
  paymentDate: string;
  amount: number;
  allocatedAmount: number;
  unallocatedAmount: number;
  referenceNumber: string | null;
  chequeDate: string | null;
  bankName: string | null;
  notes: string | null;
  status: "POSTED" | "VOID";
  party: { id: string; name: string; gstin: string | null };
  settlementAccount: { id: string; code: string; name: string };
  journal: { id: string; journalNumber: string; status: string } | null;
  allocations: AllocationDto[];
}

const METHOD_LABELS: Record<PaymentDto["method"], string> = {
  CASH: "Cash",
  BANK_TRANSFER: "Bank Transfer (NEFT/RTGS/IMPS)",
  UPI: "UPI",
  CHEQUE: "Cheque",
  DEMAND_DRAFT: "Demand Draft",
  PAYMENT_LINK: "Payment Link",
};

const MODE_CONFIG: Record<
  PaymentsWorkspaceMode,
  {
    title: string;
    description: string;
    singular: string;
    partyRole: "CUSTOMER" | "SUPPLIER";
    partyLabel: string;
    txType: "SALES_INVOICE" | "PURCHASE_BILL";
    txLabel: string;
    isAdvance: boolean;
    direction: "INCOMING" | "OUTGOING";
  }
> = {
  INVOICE_PAYMENT: {
    title: "Customer Payments",
    description:
      "Record incoming payments against Sales Invoices (supports partial payments, multi-invoice split, and GL settlement).",
    singular: "Customer Payment",
    partyRole: "CUSTOMER",
    partyLabel: "Customer",
    txType: "SALES_INVOICE",
    txLabel: "Sales Invoice",
    isAdvance: false,
    direction: "INCOMING",
  },
  CUSTOMER_ADVANCE: {
    title: "Customer Advances",
    description:
      "Collect advance receipts before invoicing (tracked as Advance Liability 2120) and apply them to Sales Invoices later.",
    singular: "Customer Advance",
    partyRole: "CUSTOMER",
    partyLabel: "Customer",
    txType: "SALES_INVOICE",
    txLabel: "Sales Invoice",
    isAdvance: true,
    direction: "INCOMING",
  },
  BILL_PAYMENT: {
    title: "Vendor Payments",
    description:
      "Record outgoing payments against Purchase Bills (reduces Accounts Payable 2110 and Cash/Bank automatically).",
    singular: "Vendor Payment",
    partyRole: "SUPPLIER",
    partyLabel: "Vendor",
    txType: "PURCHASE_BILL",
    txLabel: "Purchase Bill",
    isAdvance: false,
    direction: "OUTGOING",
  },
  VENDOR_ADVANCE: {
    title: "Vendor Advances",
    description:
      "Record advances paid to suppliers before billing (tracked as Advance Asset 1150) and apply them to Vendor Bills later.",
    singular: "Vendor Advance",
    partyRole: "SUPPLIER",
    partyLabel: "Vendor",
    txType: "PURCHASE_BILL",
    txLabel: "Purchase Bill",
    isAdvance: true,
    direction: "OUTGOING",
  },
};

export function PaymentsWorkspace({ mode }: { mode: PaymentsWorkspaceMode }) {
  const cfg = MODE_CONFIG[mode];

  const [items, setItems] = useState<PaymentDto[]>([]);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [cashBankAccounts, setCashBankAccounts] = useState<AccountOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [partyId, setPartyId] = useState("");
  const [method, setMethod] = useState<PaymentDto["method"]>("BANK_TRANSFER");
  const [settlementAccountId, setSettlementAccountId] = useState("");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [chequeDate, setChequeDate] = useState("");
  const [bankName, setBankName] = useState("");
  const [notes, setNotes] = useState("");

  // Open docs for allocation during direct payment creation
  const [openDocs, setOpenDocs] = useState<OpenDocOption[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = useState(false);
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});

  // Apply advance modal state
  const [applyTarget, setApplyTarget] = useState<PaymentDto | null>(null);
  const [applyOpenDocs, setApplyOpenDocs] = useState<OpenDocOption[]>([]);
  const [isLoadingApplyDocs, setIsLoadingApplyDocs] = useState(false);
  const [applyAllocMap, setApplyAllocMap] = useState<Record<string, string>>({});
  const [applyDate, setApplyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [applyNotes, setApplyNotes] = useState("");
  const [isApplying, setIsApplying] = useState(false);

  // Void confirmation
  const [voidTarget, setVoidTarget] = useState<PaymentDto | null>(null);

  const fetchWorkspaceData = useCallback(async () => {
    const params = new URLSearchParams({
      kind: mode,
      status: statusFilter,
      pageSize: "50",
    });

    const [payRes, partyRes, accRes] = await Promise.all([
      fetch(`/api/payments?${params.toString()}`, { cache: "no-store" }),
      fetch(`/api/contacts?role=${cfg.partyRole}&status=ACTIVE&pageSize=100`, {
        cache: "no-store",
      }),
      fetch(`/api/accounting/accounts?type=ASSET&status=ACTIVE`, { cache: "no-store" }),
    ]);

    const [payJson, partyJson, accJson] = await Promise.all([
      payRes.json().catch(() => null),
      partyRes.json().catch(() => null),
      accRes.json().catch(() => null),
    ]);

    if (!payRes.ok) {
      throw new Error(payJson?.error?.message || `Failed to load ${cfg.title.toLowerCase()}.`);
    }

    const filteredAccounts = accRes.ok
      ? ((accJson?.data ?? []) as AccountOption[]).filter(
          (a) => a.subType === "CASH" || a.subType === "BANK"
        )
      : null;

    return {
      payments: (payJson?.data ?? []) as PaymentDto[],
      parties: partyRes.ok ? ((partyJson?.data ?? []) as PartyOption[]) : null,
      accounts: filteredAccounts,
    };
  }, [mode, statusFilter, cfg.partyRole, cfg.title]);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchWorkspaceData();
      setItems(result.payments);
      if (result.parties) setParties(result.parties);
      if (result.accounts) {
        setCashBankAccounts(result.accounts);
        const defaultBank =
          result.accounts.find((a) => a.code === "1120") ?? result.accounts[0];
        if (defaultBank) {
          setSettlementAccountId((prev) => prev || defaultBank.id);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `Unable to load ${cfg.title.toLowerCase()}.`
      );
    } finally {
      setIsLoading(false);
    }
  }, [fetchWorkspaceData, cfg.title]);

  useEffect(() => {
    let active = true;
    fetchWorkspaceData()
      .then((result) => {
        if (!active) return;
        setItems(result.payments);
        if (result.parties) setParties(result.parties);
        if (result.accounts) {
          setCashBankAccounts(result.accounts);
          const defaultBank =
            result.accounts.find((a) => a.code === "1120") ?? result.accounts[0];
          if (defaultBank) {
            setSettlementAccountId((prev) => prev || defaultBank.id);
          }
        }
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : `Unable to load ${cfg.title.toLowerCase()}.`
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchWorkspaceData, cfg.title]);

  const fetchOpenDocsForParty = useCallback(
    async (selectedPartyId: string) => {
      if (!selectedPartyId) return [];
      const [postedRes, partialRes] = await Promise.all([
        fetch(
          `/api/transactions?type=${cfg.txType}&partyId=${selectedPartyId}&status=POSTED&pageSize=50`,
          { cache: "no-store" }
        ),
        fetch(
          `/api/transactions?type=${cfg.txType}&partyId=${selectedPartyId}&status=PARTIAL&pageSize=50`,
          { cache: "no-store" }
        ),
      ]);
      const [postedJson, partialJson] = await Promise.all([
        postedRes.json().catch(() => null),
        partialRes.json().catch(() => null),
      ]);
      const combined = [
        ...((postedJson?.data ?? []) as OpenDocOption[]),
        ...((partialJson?.data ?? []) as OpenDocOption[]),
      ];
      return combined.filter((d) => d.balanceDue > 0);
    },
    [cfg.txType]
  );

  const handlePartyChange = (nextPartyId: string) => {
    setPartyId(nextPartyId);
    setOpenDocs([]);
    setAllocMap({});
    if (cfg.isAdvance || !nextPartyId) return;
    setIsLoadingDocs(true);
    fetchOpenDocsForParty(nextPartyId)
      .then((docs) => {
        setOpenDocs(docs);
      })
      .finally(() => {
        setIsLoadingDocs(false);
      });
  };

  const handleMethodChange = (nextMethod: PaymentDto["method"]) => {
    setMethod(nextMethod);
    const preferredCode = nextMethod === "CASH" ? "1110" : "1120";
    const match = cashBankAccounts.find((a) => a.code === preferredCode);
    if (match) setSettlementAccountId(match.id);
  };

  const stats = useMemo(() => {
    const active = items.filter((i) => i.status === "POSTED");
    return {
      count: active.length,
      total: active.reduce((sum, i) => sum + i.amount, 0),
      allocated: active.reduce((sum, i) => sum + i.allocatedAmount, 0),
      unallocated: active.reduce((sum, i) => sum + i.unallocatedAmount, 0),
    };
  }, [items]);

  const createAllocatedTotal = useMemo(() => {
    return Object.values(allocMap).reduce((sum, val) => sum + (Number(val) || 0), 0);
  }, [allocMap]);

  const applyAllocatedTotal = useMemo(() => {
    return Object.values(applyAllocMap).reduce((sum, val) => sum + (Number(val) || 0), 0);
  }, [applyAllocMap]);

  const handleAutoAllocateCreate = () => {
    let remaining = Number(amount) || 0;
    if (remaining <= 0 && openDocs.length > 0) {
      // If payment amount isn't entered yet, sum open balances up to all open docs
      const totalOpen = openDocs.reduce((s, d) => s + d.balanceDue, 0);
      setAmount(totalOpen.toFixed(2));
      remaining = totalOpen;
    }
    const next: Record<string, string> = {};
    for (const doc of openDocs) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, doc.balanceDue);
      if (take > 0) {
        next[doc.id] = take.toFixed(2);
        remaining = Number((remaining - take).toFixed(4));
      }
    }
    setAllocMap(next);
  };

  const handleAutoAllocateApply = () => {
    if (!applyTarget) return;
    let remaining = applyTarget.unallocatedAmount;
    const next: Record<string, string> = {};
    for (const doc of applyOpenDocs) {
      if (remaining <= 0) break;
      const take = Math.min(remaining, doc.balanceDue);
      if (take > 0) {
        next[doc.id] = take.toFixed(2);
        remaining = Number((remaining - take).toFixed(4));
      }
    }
    setApplyAllocMap(next);
  };

  const resetCreateForm = () => {
    setPartyId("");
    setMethod("BANK_TRANSFER");
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setAmount("");
    setReferenceNumber("");
    setChequeDate("");
    setBankName("");
    setNotes("");
    setOpenDocs([]);
    setAllocMap({});
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!partyId) {
      toast.error(`Select a ${cfg.partyLabel.toLowerCase()}.`);
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("Enter a valid positive amount.");
      return;
    }

    const allocations = Object.entries(allocMap)
      .map(([transactionId, val]) => ({
        transactionId,
        amount: Number(val) || 0,
      }))
      .filter((a) => a.amount > 0);

    const allocSum = allocations.reduce((s, a) => s + a.amount, 0);
    if (allocSum - numericAmount > 0.0001) {
      toast.error("Allocated total cannot exceed payment amount.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: mode,
          partyId,
          method,
          settlementAccountId: settlementAccountId || undefined,
          paymentDate,
          amount: numericAmount,
          referenceNumber: referenceNumber.trim() || undefined,
          chequeDate: method === "CHEQUE" && chequeDate ? chequeDate : undefined,
          bankName: bankName.trim() || undefined,
          notes: notes.trim() || undefined,
          allocations,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || `Failed to save ${cfg.singular.toLowerCase()}.`);
        return;
      }

      toast.success(
        `${cfg.singular} ${json.data.paymentNumber} posted to General Ledger (${json.data.journal?.journalNumber ?? "Posted"}).`
      );
      setIsCreateOpen(false);
      resetCreateForm();
      loadData();
    } catch {
      toast.error(`Unable to save ${cfg.singular.toLowerCase()}.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const openApplyDialog = async (payment: PaymentDto) => {
    setApplyTarget(payment);
    setApplyAllocMap({});
    setApplyDate(new Date().toISOString().slice(0, 10));
    setApplyNotes("");
    setIsLoadingApplyDocs(true);
    try {
      const docs = await fetchOpenDocsForParty(payment.party.id);
      setApplyOpenDocs(docs);
    } catch {
      setApplyOpenDocs([]);
    } finally {
      setIsLoadingApplyDocs(false);
    }
  };

  const handleApplySubmit = async () => {
    if (!applyTarget) return;
    const allocations = Object.entries(applyAllocMap)
      .map(([transactionId, val]) => ({
        transactionId,
        amount: Number(val) || 0,
      }))
      .filter((a) => a.amount > 0);

    if (allocations.length === 0) {
      toast.error(`Enter an amount for at least one ${cfg.txLabel.toLowerCase()}.`);
      return;
    }

    setIsApplying(true);
    try {
      const res = await fetch(`/api/payments/${applyTarget.id}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          allocationDate: applyDate,
          notes: applyNotes.trim() || undefined,
          allocations,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to apply advance.");
        return;
      }

      toast.success(
        `Applied ${formatCurrency(applyAllocatedTotal)} from ${applyTarget.paymentNumber} to ${cfg.txLabel.toLowerCase()}(s).`
      );
      setApplyTarget(null);
      loadData();
    } catch {
      toast.error("Unable to apply advance.");
    } finally {
      setIsApplying(false);
    }
  };

  const handleConfirmVoid = async () => {
    if (!voidTarget) return;
    try {
      const res = await fetch(`/api/payments/${voidTarget.id}/void`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to void record.");
        return;
      }
      toast.success(
        `${voidTarget.paymentNumber} voided; GL entries reversed & balances restored.`
      );
      setVoidTarget(null);
      loadData();
    } catch {
      toast.error("Unable to void record.");
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={cfg.title}
        description={cfg.description}
        actions={
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New {cfg.singular}</span>
          </Button>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-card border border-border rounded p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Posted Records
          </p>
          <p className="text-xl font-semibold tabular-nums mt-1">{stats.count}</p>
        </div>
        <div className="bg-card border border-border rounded p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Total Amount
          </p>
          <p className="text-xl font-semibold tabular-nums mt-1">
            {formatCurrency(stats.total)}
          </p>
        </div>
        <div className="bg-card border border-border rounded p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Allocated / Settled
          </p>
          <p className="text-xl font-semibold tabular-nums mt-1 text-emerald-700">
            {formatCurrency(stats.allocated)}
          </p>
        </div>
        <div className="bg-card border border-border rounded p-3.5">
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground font-medium">
            Available Unallocated
          </p>
          <p className="text-xl font-semibold tabular-nums mt-1 text-amber-700">
            {formatCurrency(stats.unallocated)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex items-center justify-between bg-card border border-border rounded p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || "all")}>
          <SelectTrigger className="w-44 h-9 text-[13px] rounded">
            <SelectValue>{statusFilter === "all" ? "All Statuses" : statusFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="POSTED">Posted</SelectItem>
            <SelectItem value="VOID">Void</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-[12px] text-muted-foreground">
          {items.length} record{items.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Table */}
      {isLoading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : items.length === 0 ? (
        <div className="bg-card border border-border rounded p-10 text-center space-y-2">
          <Wallet className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-[14px] font-medium">No {cfg.title.toLowerCase()} recorded yet</p>
          <p className="text-[12.5px] text-muted-foreground">
            Create your first {cfg.singular.toLowerCase()} to update receivables, payables, and the
            General Ledger automatically.
          </p>
        </div>
      ) : (
        <div className="bg-card border border-border rounded overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="text-[12px]">Number</TableHead>
                <TableHead className="text-[12px]">Date</TableHead>
                <TableHead className="text-[12px]">{cfg.partyLabel}</TableHead>
                <TableHead className="text-[12px]">Method / Account</TableHead>
                <TableHead className="text-[12px] text-right">Amount</TableHead>
                <TableHead className="text-[12px] text-right">Allocated</TableHead>
                <TableHead className="text-[12px] text-right">Unallocated</TableHead>
                <TableHead className="text-[12px]">Status</TableHead>
                <TableHead className="text-[12px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="text-[13px] font-medium">
                    <div>{item.paymentNumber}</div>
                    {item.journal && (
                      <div className="text-[11px] text-muted-foreground font-normal">
                        GL: {item.journal.journalNumber}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-[13px] tabular-nums text-muted-foreground">
                    {item.paymentDate}
                  </TableCell>
                  <TableCell className="text-[13px]">
                    <div className="font-medium">{item.party.name}</div>
                    {item.allocations.filter((a) => a.status === "POSTED").length > 0 && (
                      <div className="text-[11px] text-muted-foreground">
                        Applied to:{" "}
                        {item.allocations
                          .filter((a) => a.status === "POSTED")
                          .map((a) => `${a.documentNumber} (${formatCurrency(a.amount)})`)
                          .join(", ")}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-[12.5px]">
                    <div>{METHOD_LABELS[item.method]}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.settlementAccount.code} · {item.settlementAccount.name}
                      {item.referenceNumber ? ` · Ref: ${item.referenceNumber}` : ""}
                    </div>
                  </TableCell>
                  <TableCell className="text-[13px] text-right font-semibold tabular-nums">
                    {formatCurrency(item.amount)}
                  </TableCell>
                  <TableCell className="text-[13px] text-right tabular-nums text-emerald-700">
                    {formatCurrency(item.allocatedAmount)}
                  </TableCell>
                  <TableCell className="text-[13px] text-right tabular-nums text-amber-700">
                    {formatCurrency(item.unallocatedAmount)}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant={item.status === "POSTED" ? "default" : "secondary"}
                      className="text-[11px]"
                    >
                      {item.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {item.status === "POSTED" && item.unallocatedAmount > 0 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => openApplyDialog(item)}
                          className="h-7 px-2 text-[11.5px] gap-1"
                        >
                          <ArrowRightLeft className="size-3.5" />
                          <span>Apply</span>
                        </Button>
                      )}
                      {item.status === "POSTED" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setVoidTarget(item)}
                          className="h-7 px-2 text-[11.5px] text-destructive hover:text-destructive gap-1"
                        >
                          <Ban className="size-3.5" />
                          <span>Void</span>
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Payment / Advance Dialog */}
      <Dialog
        open={isCreateOpen}
        onOpenChange={(open) => {
          setIsCreateOpen(open);
          if (!open) resetCreateForm();
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Record {cfg.singular}</DialogTitle>
            <DialogDescription>
              Posts immediately to your Cash/Bank account and settles{" "}
              {cfg.direction === "INCOMING" ? "Accounts Receivable / Customer Advance" : "Accounts Payable / Vendor Advance"}{" "}
              in the General Ledger.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[12.5px]">{cfg.partyLabel} *</Label>
                <Select value={partyId} onValueChange={(v) => handlePartyChange(v || "")}>
                  <SelectTrigger className="h-9 text-[13px]">
                    <SelectValue placeholder={`Select ${cfg.partyLabel.toLowerCase()}`} />
                  </SelectTrigger>
                  <SelectContent>
                    {parties.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12.5px]">Payment Date *</Label>
                <Input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className="h-9 text-[13px]"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12.5px]">Amount (INR) *</Label>
                <div className="relative">
                  <IndianRupee className="size-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="h-9 pl-8 text-[13px] tabular-nums"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12.5px]">Payment Method *</Label>
                <Select
                  value={method}
                  onValueChange={(v) =>
                    handleMethodChange((v as PaymentDto["method"]) || "BANK_TRANSFER")
                  }
                >
                  <SelectTrigger className="h-9 text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(METHOD_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12.5px]">Cash / Bank Account *</Label>
                <Select
                  value={settlementAccountId}
                  onValueChange={(v) => setSettlementAccountId(v || "")}
                >
                  <SelectTrigger className="h-9 text-[13px]">
                    <SelectValue placeholder="Select settlement account" />
                  </SelectTrigger>
                  <SelectContent>
                    {cashBankAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id}>
                        {acc.code} · {acc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[12.5px]">Reference / UTR / Cheque #</Label>
                <Input
                  placeholder="Optional reference number"
                  value={referenceNumber}
                  onChange={(e) => setReferenceNumber(e.target.value)}
                  className="h-9 text-[13px]"
                />
              </div>

              {method === "CHEQUE" && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-[12.5px]">Cheque Date</Label>
                    <Input
                      type="date"
                      value={chequeDate}
                      onChange={(e) => setChequeDate(e.target.value)}
                      className="h-9 text-[13px]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[12.5px]">Bank Name</Label>
                    <Input
                      placeholder="Issuing bank name"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      className="h-9 text-[13px]"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Open Invoices / Bills allocation section */}
            {!cfg.isAdvance && partyId && (
              <div className="border border-border rounded p-3 space-y-2.5 bg-muted/20">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[13px] font-medium">
                      Allocate to Open {cfg.txLabel}s
                    </p>
                    <p className="text-[11.5px] text-muted-foreground">
                      Any unallocated remainder is automatically tracked as an Advance for future{" "}
                      {cfg.txLabel.toLowerCase()}s.
                    </p>
                  </div>
                  {openDocs.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleAutoAllocateCreate}
                      className="h-7 text-[11.5px]"
                    >
                      Auto-Allocate
                    </Button>
                  )}
                </div>

                {isLoadingDocs ? (
                  <p className="text-[12px] text-muted-foreground py-2">
                    Checking open {cfg.txLabel.toLowerCase()}s...
                  </p>
                ) : openDocs.length === 0 ? (
                  <p className="text-[12px] text-muted-foreground py-1">
                    No open {cfg.txLabel.toLowerCase()}s found for this{" "}
                    {cfg.partyLabel.toLowerCase()}. Full amount will be recorded as an unallocated
                    advance.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {openDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-3 bg-card border border-border rounded px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium">{doc.documentNumber}</p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            Date: {doc.issueDate} · Total: {formatCurrency(doc.totalAmount)} · Due:{" "}
                            <span className="font-medium text-foreground">
                              {formatCurrency(doc.balanceDue)}
                            </span>
                          </p>
                        </div>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          max={doc.balanceDue}
                          placeholder="0.00"
                          value={allocMap[doc.id] ?? ""}
                          onChange={(e) =>
                            setAllocMap((prev) => ({ ...prev, [doc.id]: e.target.value }))
                          }
                          className="w-32 h-8 text-[12.5px] text-right tabular-nums"
                        />
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-[12px]">
                  <span>
                    Allocated:{" "}
                    <strong className="tabular-nums">
                      {formatCurrency(createAllocatedTotal)}
                    </strong>
                  </span>
                  <span>
                    Remaining as Advance:{" "}
                    <strong className="tabular-nums text-amber-700">
                      {formatCurrency(Math.max(0, (Number(amount) || 0) - createAllocatedTotal))}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-[12.5px]">Notes</Label>
              <Input
                placeholder="Optional memo or narration"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="h-9 text-[13px]"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting} className="gap-1.5">
                <CheckCircle2 className="size-4" />
                <span>{isSubmitting ? "Posting..." : `Post ${cfg.singular}`}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Apply Advance Dialog */}
      <Dialog open={Boolean(applyTarget)} onOpenChange={(o) => !o && setApplyTarget(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>
              Apply Advance / Unallocated Balance ({applyTarget?.paymentNumber})
            </DialogTitle>
            <DialogDescription>
              Settle open {cfg.txLabel.toLowerCase()}s for{" "}
              <strong>{applyTarget?.party.name}</strong>. Available balance:{" "}
              <strong className="tabular-nums">
                {formatCurrency(applyTarget?.unallocatedAmount ?? 0)}
              </strong>
              .
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[12px]">Allocation Date</Label>
                <Input
                  type="date"
                  value={applyDate}
                  onChange={(e) => setApplyDate(e.target.value)}
                  className="h-8 text-[12.5px]"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[12px]">Notes</Label>
                <Input
                  placeholder="Optional note"
                  value={applyNotes}
                  onChange={(e) => setApplyNotes(e.target.value)}
                  className="h-8 text-[12.5px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-medium">Open {cfg.txLabel}s</span>
              {applyOpenDocs.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAutoAllocateApply}
                  className="h-7 text-[11.5px]"
                >
                  Auto-Fill FIFO
                </Button>
              )}
            </div>

            {isLoadingApplyDocs ? (
              <p className="text-[12px] text-muted-foreground py-3">
                Loading open {cfg.txLabel.toLowerCase()}s...
              </p>
            ) : applyOpenDocs.length === 0 ? (
              <p className="text-[12.5px] text-muted-foreground py-3 border border-dashed border-border rounded text-center">
                No posted or partially paid {cfg.txLabel.toLowerCase()}s exist for this contact.
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {applyOpenDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex items-center justify-between gap-3 border border-border rounded px-3 py-2"
                  >
                    <div>
                      <p className="text-[13px] font-medium">{doc.documentNumber}</p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        Date: {doc.issueDate} · Balance Due: {formatCurrency(doc.balanceDue)}
                      </p>
                    </div>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max={Math.min(doc.balanceDue, applyTarget?.unallocatedAmount ?? 0)}
                      placeholder="0.00"
                      value={applyAllocMap[doc.id] ?? ""}
                      onChange={(e) =>
                        setApplyAllocMap((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                      className="w-32 h-8 text-[12.5px] text-right tabular-nums"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between text-[12.5px] pt-2 border-t border-border">
              <span>Applying now:</span>
              <strong className="tabular-nums">{formatCurrency(applyAllocatedTotal)}</strong>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setApplyTarget(null)}
              disabled={isApplying}
            >
              Cancel
            </Button>
            <Button
              onClick={handleApplySubmit}
              disabled={isApplying || applyAllocatedTotal <= 0}
            >
              {isApplying ? "Applying..." : "Confirm Allocation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Void Confirm */}
      <ConfirmDialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => !open && setVoidTarget(null)}
        title={`Void ${voidTarget?.paymentNumber ?? "payment"}?`}
        description="This reverses all linked General Ledger entries and restores outstanding balances on any allocated invoices or bills."
        confirmText="Void & Reverse"
        variant="destructive"
        onConfirm={handleConfirmVoid}
      />
    </div>
  );
}
