"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, RotateCcw, CheckCircle2, BookText } from "lucide-react";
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

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface JournalLineDto {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  description: string | null;
  debit: number;
  credit: number;
}

interface JournalDto {
  id: string;
  journalNumber: string;
  entryDate: string;
  sourceType: string;
  memo: string | null;
  status: "DRAFT" | "POSTED" | "REVERSED";
  totalDebit: number;
  totalCredit: number;
  lines: JournalLineDto[];
}

interface DraftLine {
  accountId: string;
  description: string;
  debit: string;
  credit: string;
}

const STATUS_STYLE: Record<JournalDto["status"], string> = {
  DRAFT: "bg-amber-50 text-amber-700 border-amber-200",
  POSTED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REVERSED: "bg-slate-100 text-slate-600 border-slate-300",
};

export default function JournalEntriesPage() {
  const [journals, setJournals] = useState<JournalDto[]>([]);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"all" | "DRAFT" | "POSTED" | "REVERSED">("all");

  // Create Dialog State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [entryDate, setEntryDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<DraftLine[]>([
    { accountId: "", description: "", debit: "", credit: "" },
    { accountId: "", description: "", debit: "", credit: "" },
  ]);

  // Reverse Confirmation Dialog
  const [reverseTarget, setReverseTarget] = useState<JournalDto | null>(null);
  const [isReversing, setIsReversing] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== "all") params.set("status", statusFilter);

      const [jRes, aRes] = await Promise.all([
        fetch(`/api/accounting/journals?${params.toString()}`, { cache: "no-store" }),
        fetch("/api/accounting/accounts", { cache: "no-store" }),
      ]);

      const [jJson, aJson] = await Promise.all([jRes.json(), aRes.json()]);
      if (!jRes.ok) throw new Error(jJson?.error?.message || "Failed to load journals.");
      if (!aRes.ok) throw new Error(aJson?.error?.message || "Failed to load accounts.");

      setJournals(jJson.data ?? []);
      setAccounts(aJson.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load journal entries.");
    } finally {
      setIsLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const totals = useMemo(() => {
    let debit = 0;
    let credit = 0;
    for (const line of lines) {
      debit += Number(line.debit) || 0;
      credit += Number(line.credit) || 0;
    }
    const diff = Math.abs(debit - credit);
    return {
      debit,
      credit,
      diff,
      isBalanced: debit > 0 && diff < 0.0001,
    };
  }, [lines]);

  const updateLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  };

  const addLine = () => {
    setLines((prev) => [...prev, { accountId: "", description: "", debit: "", credit: "" }]);
  };

  const removeLine = (index: number) => {
    if (lines.length <= 2) return;
    setLines((prev) => prev.filter((_, i) => i !== index));
  };

  const resetForm = () => {
    setEntryDate(new Date().toISOString().slice(0, 10));
    setMemo("");
    setLines([
      { accountId: "", description: "", debit: "", credit: "" },
      { accountId: "", description: "", debit: "", credit: "" },
    ]);
  };

  const handleSaveJournal = async (postImmediately: boolean) => {
    if (!totals.isBalanced) {
      toast.error("Journal entry must balance (Total Debit = Total Credit > 0).");
      return;
    }

    const payloadLines = lines.map((l) => ({
      accountId: l.accountId,
      description: l.description.trim() || undefined,
      debit: Number(l.debit) || 0,
      credit: Number(l.credit) || 0,
    }));

    if (payloadLines.some((l) => !l.accountId)) {
      toast.error("Please select an account for every line.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/accounting/journals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryDate,
          memo: memo.trim() || undefined,
          sourceType: "MANUAL",
          postImmediately,
          lines: payloadLines,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to save journal entry.");
        return;
      }

      toast.success(
        postImmediately
          ? `Journal ${json.data.journalNumber} posted to General Ledger.`
          : `Journal ${json.data.journalNumber} saved as Draft.`
      );
      setIsCreateOpen(false);
      resetForm();
      loadData();
    } catch {
      toast.error("Unable to save journal entry right now.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostDraft = async (journal: JournalDto) => {
    try {
      const res = await fetch(`/api/accounting/journals/${journal.id}/post`, {
        method: "POST",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to post draft journal.");
        return;
      }
      toast.success(`Journal ${journal.journalNumber} posted.`);
      loadData();
    } catch {
      toast.error("Unable to post draft journal.");
    }
  };

  const handleConfirmReverse = async () => {
    if (!reverseTarget) return;
    setIsReversing(true);
    try {
      const res = await fetch(`/api/accounting/journals/${reverseTarget.id}/reverse`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Manual reversal from Journal Entries" }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to reverse journal.");
        return;
      }
      toast.success(
        `Reversed ${reverseTarget.journalNumber} with entry ${json.data.journalNumber}.`
      );
      setReverseTarget(null);
      loadData();
    } catch {
      toast.error("Unable to reverse journal.");
    } finally {
      setIsReversing(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Journal Entries"
        description="Immutable double-entry general ledger postings and reversals."
        actions={
          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New Manual Journal</span>
          </Button>
        }
      />

      {/* Filter Bar */}
      <div className="flex items-center justify-between gap-2 bg-card border border-border rounded p-3">
        <div className="flex items-center gap-2">
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter((v as typeof statusFilter) || "all")}
          >
            <SelectTrigger className="w-44 h-9 text-[13px] rounded">
              <SelectValue>
                {statusFilter === "all" ? "All Statuses" : statusFilter}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="POSTED">POSTED</SelectItem>
              <SelectItem value="DRAFT">DRAFT</SelectItem>
              <SelectItem value="REVERSED">REVERSED</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <span className="text-xs text-muted-foreground">
          {journals.length} {journals.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      {error ? (
        <ErrorState title="Unable to load journals" message={error} onRetry={loadData} />
      ) : isLoading ? (
        <LoadingState rows={6} />
      ) : journals.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <BookText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No journal entries yet</p>
          <p className="text-xs text-muted-foreground">
            Create your first manual journal entry or wait for operational postings.
          </p>
          <Button size="sm" onClick={() => setIsCreateOpen(true)} className="mt-2 h-8 text-xs">
            <Plus className="size-3.5 mr-1" /> New Manual Journal
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {journals.map((journal) => (
            <div key={journal.id} className="border border-border rounded bg-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-muted/30 border-b border-border">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-[13px] font-semibold text-foreground">
                    {journal.journalNumber}
                  </span>
                  <span className="text-xs text-muted-foreground">{journal.entryDate}</span>
                  <Badge variant="outline" className="text-[11px]">
                    {journal.sourceType}
                  </Badge>
                  <Badge variant="outline" className={`text-[11px] ${STATUS_STYLE[journal.status]}`}>
                    {journal.status}
                  </Badge>
                  {journal.memo && (
                    <span className="text-xs text-muted-foreground truncate max-w-md">
                      — {journal.memo}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {journal.status === "DRAFT" && (
                    <Button
                      size="xs"
                      onClick={() => handlePostDraft(journal)}
                      className="gap-1"
                    >
                      <CheckCircle2 className="size-3.5" /> Post Entry
                    </Button>
                  )}
                  {journal.status === "POSTED" && (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => setReverseTarget(journal)}
                      className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                    >
                      <RotateCcw className="size-3.5" /> Reverse
                    </Button>
                  )}
                </div>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Code</TableHead>
                    <TableHead>Account</TableHead>
                    <TableHead>Line Description</TableHead>
                    <TableHead className="text-right w-36">Debit</TableHead>
                    <TableHead className="text-right w-36">Credit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {journal.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="font-mono text-xs">{line.accountCode}</TableCell>
                      <TableCell className="text-[13px] font-medium">{line.accountName}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {line.description || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-[13px]">
                        {line.debit > 0 ? formatCurrency(line.debit) : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-[13px]">
                        {line.credit > 0 ? formatCurrency(line.credit) : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/20 font-semibold">
                    <TableCell colSpan={3} className="text-right text-xs uppercase text-muted-foreground">
                      Total
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-[13px]">
                      {formatCurrency(journal.totalDebit)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-[13px]">
                      {formatCurrency(journal.totalCredit)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          ))}
        </div>
      )}

      {/* New Manual Journal Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Manual Journal Entry</DialogTitle>
            <DialogDescription>
              Debits must equal credits. Posted journals are immutable and can only be corrected by reversal.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="j-date">Entry Date *</Label>
                <Input
                  id="j-date"
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="j-memo">Memo / Narration</Label>
                <Input
                  id="j-memo"
                  placeholder="e.g. Owner capital introduction / Petty cash transfer"
                  value={memo}
                  onChange={(e) => setMemo(e.target.value)}
                />
              </div>
            </div>

            <div className="border border-border rounded overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead>Account *</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="w-32 text-right">Debit (₹)</TableHead>
                    <TableHead className="w-32 text-right">Credit (₹)</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lines.map((line, index) => {
                    const selectedAcc = accounts.find((a) => a.id === line.accountId);
                    return (
                      <TableRow key={index}>
                        <TableCell>
                          <Select
                            value={line.accountId}
                            onValueChange={(v) => updateLine(index, { accountId: v || "" })}
                          >
                            <SelectTrigger className="h-8 text-xs">
                              <SelectValue placeholder="Select account">
                                {selectedAcc
                                  ? `${selectedAcc.code} - ${selectedAcc.name}`
                                  : "Select account"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {accounts.map((acc) => (
                                <SelectItem key={acc.id} value={acc.id} className="text-xs">
                                  {acc.code} — {acc.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell>
                          <Input
                            className="h-8 text-xs"
                            placeholder="Line note"
                            value={line.description}
                            onChange={(e) => updateLine(index, { description: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            className="h-8 text-xs text-right tabular-nums"
                            placeholder="0.00"
                            value={line.debit}
                            onChange={(e) =>
                              updateLine(index, {
                                debit: e.target.value,
                                credit: e.target.value ? "" : line.credit,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min="0"
                            step="0.01"
                            className="h-8 text-xs text-right tabular-nums"
                            placeholder="0.00"
                            value={line.credit}
                            onChange={(e) =>
                              updateLine(index, {
                                credit: e.target.value,
                                debit: e.target.value ? "" : line.debit,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            disabled={lines.length <= 2}
                            onClick={() => removeLine(index)}
                            aria-label="Remove line"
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
              <Button type="button" variant="outline" size="sm" onClick={addLine} className="h-8 text-xs">
                <Plus className="size-3.5 mr-1" /> Add Line
              </Button>

              <div className="flex items-center gap-4 text-xs">
                <span className="tabular-nums">
                  Debit: <strong>{formatCurrency(totals.debit)}</strong>
                </span>
                <span className="tabular-nums">
                  Credit: <strong>{formatCurrency(totals.credit)}</strong>
                </span>
                <Badge
                  variant="outline"
                  className={
                    totals.isBalanced
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                  }
                >
                  {totals.isBalanced
                    ? "Balanced"
                    : `Difference: ${formatCurrency(totals.diff)}`}
                </Badge>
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
              disabled={!totals.isBalanced}
              onClick={() => handleSaveJournal(false)}
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              loading={isSubmitting}
              disabled={!totals.isBalanced}
              onClick={() => handleSaveJournal(true)}
            >
              Post Entry
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(reverseTarget)}
        onOpenChange={(open) => !open && !isReversing && setReverseTarget(null)}
        title={`Reverse ${reverseTarget?.journalNumber ?? "Journal"}?`}
        description="Reversing creates an equal and opposite posted journal entry and marks this journal as REVERSED. This preserves the audit trail and cannot be undone."
        confirmText={isReversing ? "Reversing..." : "Reverse Journal"}
        variant="destructive"
        onConfirm={handleConfirmReverse}
      />
    </div>
  );
}
