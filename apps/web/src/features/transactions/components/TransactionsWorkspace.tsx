"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, CheckCircle2, Ban, FileText } from "lucide-react";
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
import { INDIAN_STATES } from "@/features/customers/constants";
import { formatCurrency } from "@/lib/formatters";

interface PartyOption {
  id: string;
  name: string;
  placeOfSupply: string;
  gstin?: string;
}

interface ProductOption {
  id: string;
  name: string;
  hsnSacCode: string | null;
  gstRate: number;
  purchasePrice: number | null;
  sellingPrice: number | null;
  unit: { id: string; abbreviation: string };
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

interface TransactionDto {
  id: string;
  type: "SALES_INVOICE" | "PURCHASE_BILL" | "CREDIT_NOTE" | "DEBIT_NOTE";
  documentNumber: string;
  issueDate: string;
  dueDate: string | null;
  placeOfSupply: string;
  isInterState: boolean;
  status: "DRAFT" | "POSTED" | "PARTIAL" | "PAID" | "VOID";
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  totalAmount: number;
  amountPaid: number;
  balanceDue: number;
  party: { id: string; name: string; gstin: string | null };
  warehouse: { id: string; name: string; code: string } | null;
  journal: { id: string; journalNumber: string; status: string } | null;
}

interface LineDraft {
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discountAmount: string;
  gstRate: string;
}

interface TransactionsWorkspaceProps {
  mode: "SALES_INVOICE" | "PURCHASE_BILL" | "CREDIT_NOTE" | "DEBIT_NOTE";
}

const STATUS_BADGE: Record<TransactionDto["status"], string> = {
  DRAFT: "bg-amber-50 text-amber-700 border-amber-200",
  POSTED: "bg-blue-50 text-blue-700 border-blue-200",
  PARTIAL: "bg-indigo-50 text-indigo-700 border-indigo-200",
  PAID: "bg-emerald-50 text-emerald-700 border-emerald-200",
  VOID: "bg-slate-100 text-slate-500 border-slate-300",
};

export function TransactionsWorkspace({ mode }: TransactionsWorkspaceProps) {
  const isSalesInvoice = mode === "SALES_INVOICE";
  const isCreditNote = mode === "CREDIT_NOTE";
  const isDebitNote = mode === "DEBIT_NOTE";

  const isSales = isSalesInvoice || isCreditNote;

  const title = isSalesInvoice
    ? "Sales Invoices"
    : isCreditNote
    ? "Credit Notes"
    : isDebitNote
    ? "Debit Notes"
    : "Vendor Bills";

  const singular = isSalesInvoice
    ? "Sales Invoice"
    : isCreditNote
    ? "Credit Note"
    : isDebitNote
    ? "Debit Note"
    : "Vendor Bill";

  const partyLabel = isSales ? "Customer" : "Vendor";
  const partyRole = isSales ? "CUSTOMER" : "SUPPLIER";

  const [docs, setDocs] = useState<TransactionDto[]>([]);
  const [parties, setParties] = useState<PartyOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [warehouses, setWarehouses] = useState<WarehouseOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");

  // Create Dialog
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [partyId, setPartyId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("Karnataka");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([
    { productId: "", description: "", quantity: "1", unitPrice: "0", discountAmount: "0", gstRate: "0" },
  ]);

  // Void Dialog
  const [voidTarget, setVoidTarget] = useState<TransactionDto | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const txParams = new URLSearchParams({ type: mode });
      if (statusFilter !== "all") txParams.set("status", statusFilter);

      const [tRes, cRes, pRes, wRes] = await Promise.all([
        fetch(`/api/transactions?${txParams.toString()}`, { cache: "no-store" }),
        fetch(`/api/contacts?role=${partyRole}&status=active`, { cache: "no-store" }),
        fetch("/api/products?status=ACTIVE", { cache: "no-store" }),
        fetch("/api/inventory/warehouses", { cache: "no-store" }),
      ]);

      const [tJson, cJson, pJson, wJson] = await Promise.all([
        tRes.json(),
        cRes.json(),
        pRes.json(),
        wRes.json(),
      ]);

      if (!tRes.ok) throw new Error(tJson?.error?.message || `Failed to load ${title}.`);

      setDocs(tJson.data ?? []);
      const partyList: PartyOption[] = cJson.data ?? [];
      setParties(partyList);
      setProducts(pJson.data ?? []);
      const whList: WarehouseOption[] = wJson.data ?? [];
      setWarehouses(whList);

      if (!warehouseId && whList[0]) setWarehouseId(whList[0].id);
      if (!partyId && partyList[0]) {
        setPartyId(partyList[0].id);
        setPlaceOfSupply(partyList[0].placeOfSupply || "Karnataka");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load ${title}.`);
    } finally {
      setIsLoading(false);
    }
  }, [mode, partyRole, statusFilter, title, warehouseId, partyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let tax = 0;
    for (const l of lines) {
      const qty = Number(l.quantity) || 0;
      const price = Number(l.unitPrice) || 0;
      const disc = Number(l.discountAmount) || 0;
      const gst = Number(l.gstRate) || 0;
      const taxable = Math.max(0, qty * price - disc);
      subtotal += taxable;
      tax += (taxable * gst) / 100;
    }
    return { subtotal, tax, total: subtotal + tax };
  }, [lines]);

  const updateLine = (idx: number, patch: Partial<LineDraft>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleSelectProduct = (idx: number, prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (!prod) {
      updateLine(idx, { productId: "" });
      return;
    }
    // Credit notes use selling price (like sales invoices), debit notes use purchase price (like purchase bills)
    const defaultRate = isSales ? prod.sellingPrice ?? 0 : prod.purchasePrice ?? 0;
    updateLine(idx, {
      productId: prod.id,
      description: prod.name,
      unitPrice: String(defaultRate),
      gstRate: String(prod.gstRate ?? 0),
    });
  };

  const handlePartyChange = (id: string) => {
    setPartyId(id);
    const matched = parties.find((p) => p.id === id);
    if (matched?.placeOfSupply) {
      setPlaceOfSupply(matched.placeOfSupply);
    }
  };

  const resetForm = () => {
    setIssueDate(new Date().toISOString().slice(0, 10));
    setDueDate("");
    setNotes("");
    setLines([
      { productId: "", description: "", quantity: "1", unitPrice: "0", discountAmount: "0", gstRate: "0" },
    ]);
  };

  const handleSave = async (postImmediately: boolean) => {
    if (!partyId) {
      toast.error(`Please select a ${partyLabel.toLowerCase()}.`);
      return;
    }
    if (lines.some((l) => !l.description.trim() || (Number(l.quantity) || 0) <= 0)) {
      toast.error("Every line item must have a description and positive quantity.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: mode,
          partyId,
          warehouseId: warehouseId || null,
          issueDate,
          dueDate: dueDate || null,
          placeOfSupply,
          notes: notes.trim() || null,
          postImmediately,
          lines: lines.map((l) => ({
            productId: l.productId || null,
            description: l.description.trim(),
            quantity: Number(l.quantity) || 0,
            unitPrice: Number(l.unitPrice) || 0,
            discountAmount: Number(l.discountAmount) || 0,
            gstRate: Number(l.gstRate) || 0,
          })),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || `Failed to save ${singular}.`);
        return;
      }

      toast.success(
        postImmediately
          ? `${singular} ${json.data.documentNumber} posted to Inventory & General Ledger.`
          : `${singular} ${json.data.documentNumber} saved as Draft.`
      );
      setIsCreateOpen(false);
      resetForm();
      loadData();
    } catch {
      toast.error(`Unable to save ${singular}.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostDraft = async (doc: TransactionDto) => {
    try {
      const res = await fetch(`/api/transactions/${doc.id}/post`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || `Failed to post ${doc.documentNumber}.`);
        return;
      }
      toast.success(`${doc.documentNumber} posted to General Ledger.`);
      loadData();
    } catch {
      toast.error("Unable to post transaction.");
    }
  };

  const handleConfirmVoid = async () => {
    if (!voidTarget) return;
    try {
      const res = await fetch(`/api/transactions/${voidTarget.id}/void`, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to void document.");
        return;
      }
      toast.success(`${voidTarget.documentNumber} voided and ledger/stock reversed.`);
      setVoidTarget(null);
      loadData();
    } catch {
      toast.error("Unable to void document.");
    }
  };

  const selectedParty = parties.find((p) => p.id === partyId);
  const selectedWh = warehouses.find((w) => w.id === warehouseId);

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        description={
          isSalesInvoice
            ? "Create GST invoices that automatically deduct inventory and post Receivables, Revenue, GST, and COGS."
            : isCreditNote
            ? "Issue credit notes for sales returns. Automatically restores inventory, reverses Receivables, Revenue, GST, and COGS."
            : isDebitNote
            ? "Issue debit notes for purchase returns. Automatically reduces inventory, reverses Payables, Purchase Expense, ITC, and GST."
            : "Record supplier bills that automatically update weighted-average inventory, Input Tax Credit (ITC), and Payables."
        }
        actions={
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New {singular}</span>
          </Button>
        }
      />

      <div className="flex items-center justify-between bg-card border border-border rounded p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v || "all")}>
          <SelectTrigger className="w-44 h-9 text-[13px] rounded">
            <SelectValue>{statusFilter === "all" ? "All Statuses" : statusFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="POSTED">POSTED</SelectItem>
            <SelectItem value="DRAFT">DRAFT</SelectItem>
            <SelectItem value="PARTIAL">PARTIAL</SelectItem>
            <SelectItem value="PAID">PAID</SelectItem>
            <SelectItem value="VOID">VOID</SelectItem>
          </SelectContent>
        </Select>
        <span className="text-xs text-muted-foreground">
          {docs.length} {docs.length === 1 ? "document" : "documents"}
        </span>
      </div>

      {error ? (
        <ErrorState title={`Unable to load ${title}`} message={error} onRetry={loadData} />
      ) : isLoading ? (
        <LoadingState rows={6} />
      ) : docs.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium">No {title.toLowerCase()} yet</p>
          <Button size="sm" onClick={() => setIsCreateOpen(true)} className="mt-2 h-8 text-xs">
            <Plus className="size-3.5 mr-1" /> New {singular}
          </Button>
        </div>
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead>Number</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>{partyLabel}</TableHead>
                <TableHead>Supply / Tax</TableHead>
                <TableHead>Journal</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Balance Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((doc) => (
                <TableRow key={doc.id}>
                  <TableCell className="font-mono text-xs font-semibold">
                    {doc.documentNumber}
                  </TableCell>
                  <TableCell className="text-xs">{doc.issueDate}</TableCell>
                  <TableCell>
                    <div className="text-[13px] font-medium">{doc.party.name}</div>
                    {doc.warehouse && (
                      <div className="text-[11px] text-muted-foreground">
                        WH: {doc.warehouse.code}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">
                    <div>{doc.placeOfSupply}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {doc.isInterState
                        ? `IGST: ${formatCurrency(doc.igstTotal)}`
                        : `CGST+SGST: ${formatCurrency(doc.cgstTotal + doc.sgstTotal)}`}
                    </div>
                  </TableCell>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    {doc.journal?.journalNumber || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] font-medium">
                    {formatCurrency(doc.totalAmount)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px]">
                    {formatCurrency(doc.balanceDue)}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[11px] ${STATUS_BADGE[doc.status]}`}>
                      {doc.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right space-x-1.5">
                    {doc.status === "DRAFT" && (
                      <Button size="xs" onClick={() => handlePostDraft(doc)} className="gap-1">
                        <CheckCircle2 className="size-3" /> Post
                      </Button>
                    )}
                    {doc.status === "POSTED" && doc.amountPaid === 0 && (
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => setVoidTarget(doc)}
                        className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <Ban className="size-3" /> Void
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Invoice / Bill Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New {singular}</DialogTitle>
            <DialogDescription>
              Posting automatically updates Inventory balances and posts balanced General Ledger entries.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>{partyLabel} *</Label>
                <Select value={partyId} onValueChange={(v) => handlePartyChange(v || "")}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder={`Select ${partyLabel.toLowerCase()}`}>
                      {selectedParty?.name || `Select ${partyLabel.toLowerCase()}`}
                    </SelectValue>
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
                <Label>Warehouse</Label>
                <Select value={warehouseId} onValueChange={(v) => setWarehouseId(v || "")}>
                  <SelectTrigger className="h-9">
                    <SelectValue placeholder="Warehouse">
                      {selectedWh ? `${selectedWh.name} (${selectedWh.code})` : "Select warehouse"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {warehouses.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name} ({w.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Place of Supply *</Label>
                <Select value={placeOfSupply} onValueChange={(v) => setPlaceOfSupply(v || "Karnataka")}>
                  <SelectTrigger className="h-9">
                    <SelectValue>{placeOfSupply}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {INDIAN_STATES.map((s) => (
                      <SelectItem key={s.code} value={s.name}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label>Issue Date *</Label>
                <Input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label>Due Date (Optional)</Label>
                <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label>Notes (Optional)</Label>
                <Input
                  placeholder="Reference / transport / remarks"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="border border-border rounded overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead className="w-44">Item (Optional)</TableHead>
                    <TableHead>Description *</TableHead>
                    <TableHead className="w-24 text-right">Qty</TableHead>
                    <TableHead className="w-28 text-right">Rate (₹)</TableHead>
                    <TableHead className="w-24 text-right">Disc (₹)</TableHead>
                    <TableHead className="w-20 text-right">GST %</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line, idx) => {
                    const matchedProd = products.find((p) => p.id === line.productId);
                    return (
                      <TableRow key={idx}>
                        <TableCell>
                          <Select
                            value={line.productId || "CUSTOM"}
                            onValueChange={(v) =>
                              handleSelectProduct(idx, v === "CUSTOM" || !v ? "" : v)
                            }
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue>
                                {matchedProd ? matchedProd.name : "Custom Line"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="CUSTOM" className="text-xs">
                                Custom Line (No Stock)
                              </SelectItem>
                              {products.map((p) => (
                                <SelectItem key={p.id} value={p.id} className="text-xs">
                                  {p.name} ({p.unit.abbreviation})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="h-8 text-xs"
                            placeholder="Item or service description"
                            value={line.description}
                            onChange={(e) => updateLine(idx, { description: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0.0001"
                            step="any"
                            className="h-8 text-xs text-right tabular-nums"
                            value={line.quantity}
                            onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            className="h-8 text-xs text-right tabular-nums"
                            value={line.unitPrice}
                            onChange={(e) => updateLine(idx, { unitPrice: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            className="h-8 text-xs text-right tabular-nums"
                            value={line.discountAmount}
                            onChange={(e) => updateLine(idx, { discountAmount: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            className="h-8 text-xs text-right tabular-nums"
                            value={line.gstRate}
                            onChange={(e) => updateLine(idx, { gstRate: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            disabled={lines.length <= 1}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="size-3.5 text-muted-foreground" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      productId: "",
                      description: "",
                      quantity: "1",
                      unitPrice: "0",
                      discountAmount: "0",
                      gstRate: "0",
                    },
                  ])
                }
                className="h-8 text-xs"
              >
                <Plus className="size-3.5 mr-1" /> Add Line
              </Button>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="tabular-nums">
                  Subtotal: <strong>{formatCurrency(totals.subtotal)}</strong>
                </span>
                <span className="tabular-nums">
                  GST: <strong>{formatCurrency(totals.tax)}</strong>
                </span>
                <span className="tabular-nums text-sm">
                  Total: <strong className="text-primary">{formatCurrency(totals.total)}</strong>
                </span>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateOpen(false)}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              loading={isSubmitting}
              onClick={() => handleSave(false)}
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              loading={isSubmitting}
              onClick={() => handleSave(true)}
            >
              Post {singular}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => !open && setVoidTarget(null)}
        title={`Void ${voidTarget?.documentNumber ?? singular}?`}
        description="Voiding reverses the General Ledger journal entry and restores/reverses stock movements. This cannot be undone."
        confirmText="Void Document"
        variant="destructive"
        onConfirm={handleConfirmVoid}
      />
    </div>
  );
}
