"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Calendar, ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { formatCurrency } from "@/lib/formatters";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Popover,
  PopoverContent,
} from "@/components/ui/popover";

interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
}

interface GeneralLedgerLine {
  id: string;
  date: string;
  journalNumber: string;
  accountCode: string;
  accountName: string;
  partyName: string | null;
  description: string | null;
  debit: number;
  credit: number;
  runningBalance: number;
  sourceType: string;
}

interface GeneralLedgerResult {
  account: {
    id: string;
    code: string;
    name: string;
    type: string;
  };
  openingBalance: number;
  lines: GeneralLedgerLine[];
  closingBalance: number;
  totalDebit: number;
  totalCredit: number;
}

const TYPE_COLORS: Record<string, string> = {
  ASSET: "bg-blue-50 text-blue-700 border-blue-200",
  LIABILITY: "bg-purple-50 text-purple-700 border-purple-200",
  EQUITY: "bg-indigo-50 text-indigo-700 border-indigo-200",
  INCOME: "bg-emerald-50 text-emerald-700 border-emerald-200",
  EXPENSE: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function GeneralLedgerPage() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [report, setReport] = useState<GeneralLedgerResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [includeOpeningBalance, setIncludeOpeningBalance] = useState(true);

  const loadAccounts = useCallback(async () => {
    try {
      const res = await fetch("/api/accounting/accounts?status=all", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load accounts.");
      setAccounts(json.data ?? []);
      if (json.data?.length > 0 && !selectedAccountId) {
        setSelectedAccountId(json.data[0].id);
      }
    } catch (err) {
      console.error(err);
    }
  }, [selectedAccountId]);

  const loadReport = useCallback(async () => {
    if (!selectedAccountId) return;
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        accountId: selectedAccountId,
        fromDate,
        toDate,
        includeOpeningBalance: String(includeOpeningBalance),
      });
      const res = await fetch(`/api/reports/general-ledger?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load General Ledger.");
      setReport(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load General Ledger.");
      setReport(null);
    } finally {
      setIsLoading(false);
    }
  }, [selectedAccountId, fromDate, toDate, includeOpeningBalance]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    const rows = [
      ["General Ledger", "", "", "", "", "", ""],
      ["Account", report.account.code, report.account.name, "", "", "", ""],
      ["Period", fromDate, "to", toDate, "", "", ""],
      ["Opening Balance", formatCurrency(report.openingBalance), "", "", "", "", ""],
      ["Date", "Journal #", "Description", "Party", "Debit", "Credit", "Balance"],
      ...report.lines.map((l) => [
        l.date,
        l.journalNumber,
        l.description || l.partyName || "—",
        l.partyName || "—",
        l.debit > 0 ? formatCurrency(l.debit) : "",
        l.credit > 0 ? formatCurrency(l.credit) : "",
        formatCurrency(l.runningBalance),
      ]),
      ["", "", "TOTALS", "", formatCurrency(report.totalDebit), formatCurrency(report.totalCredit), ""],
      ["Closing Balance", formatCurrency(report.closingBalance), "", "", "", "", ""],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `general-ledger-${report.account.code}-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftDate = (days: number) => {
    const from = new Date(fromDate);
    const to = new Date(toDate);
    from.setDate(from.getDate() + days);
    to.setDate(to.getDate() + days);
    setFromDate(from.toISOString().slice(0, 10));
    setToDate(to.toISOString().slice(0, 10));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="General Ledger"
        description="Detailed account-wise ledger with running balance."
        actions={
          <div className="flex items-center gap-2">
            {report && (
              <Button variant="outline" size="sm" onClick={handleExport} className="h-9 gap-1.5 text-[13px]">
                <Download className="size-4" />
                Export CSV
              </Button>
            )}
          </div>
        }
      />

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded p-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="gl-account" className="text-xs font-medium text-muted-foreground">
              Account
            </Label>
            <Select value={selectedAccountId} onValueChange={(v) => setSelectedAccountId(v || "")}>
              <SelectTrigger id="gl-account" className="w-72 h-9 text-[13px] rounded">
                <SelectValue placeholder="Select account" />
              </SelectTrigger>
              <SelectContent>
                {accounts.map((acc) => (
                  <SelectItem key={acc.id} value={acc.id} className="text-xs">
                    {acc.code} — {acc.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Popover>
              <Button
                variant="outline"
                size="sm"
                className="h-9 w-auto min-w-[160px] justify-start gap-1 text-[13px]"
                onClick={() => {}}
              >
                <Calendar className="size-4" />
                <span>{fromDate} → {toDate}</span>
              </Button>
              <PopoverContent className="w-auto p-3" align="start">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="gl-from" className="text-xs">From</Label>
                    <Input
                      id="gl-from"
                      type="date"
                      value={fromDate}
                      onChange={(e) => setFromDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="gl-to" className="text-xs">To</Label>
                    <Input
                      id="gl-to"
                      type="date"
                      value={toDate}
                      onChange={(e) => setToDate(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="icon-sm" onClick={() => shiftDate(-30)} title="Previous period">
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => shiftDate(30)} title="Next period">
              <ChevronRight className="size-4" />
            </Button>
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeOpeningBalance}
              onChange={(e) => setIncludeOpeningBalance(e.target.checked)}
              className="size-4 rounded border-border"
            />
            <span className="text-xs text-muted-foreground">Include opening balance</span>
          </label>
        </div>

        {report && (
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <Badge variant="outline" className={TYPE_COLORS[report.account.type]}>
              {report.account.type}
            </Badge>
            <span>Opening: <strong className="text-foreground">{formatCurrency(report.openingBalance)}</strong></span>
            <span>Closing: <strong className="text-foreground">{formatCurrency(report.closingBalance)}</strong></span>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Unable to load General Ledger" message={error} onRetry={loadReport} />
      ) : isLoading ? (
        <LoadingState rows={8} />
      ) : !selectedAccountId ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">Select an account to view its ledger</p>
        </div>
      ) : !report || report.lines.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No entries for this period</p>
          <p className="text-xs text-muted-foreground">
            Try adjusting the date range or check if the account has posted journals.
          </p>
        </div>
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="px-3 py-2 text-left w-24">Date</th>
                  <th className="px-3 py-2 text-left w-28 font-mono">Journal #</th>
                  <th className="px-3 py-2 text-left">Description</th>
                  <th className="px-3 py-2 text-left w-36">Party</th>
                  <th className="px-3 py-2 text-right w-28 tabular-nums">Debit</th>
                  <th className="px-3 py-2 text-right w-28 tabular-nums">Credit</th>
                  <th className="px-3 py-2 text-right w-28 tabular-nums">Balance</th>
                  <th className="px-3 py-2 text-left w-24">Source</th>
                </tr>
              </thead>
              <tbody>
                {report.lines.map((line) => (
                  <tr key={line.id} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-[12px]">{line.date}</td>
                    <td className="px-3 py-2 font-mono text-[12px]">{line.journalNumber}</td>
                    <td className="px-3 py-2 text-[13px] max-w-xs truncate">
                      {line.description || line.partyName || "—"}
                    </td>
                    <td className="px-3 py-2 text-[13px] text-muted-foreground max-w-xs truncate">
                      {line.partyName || "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                      {line.debit > 0 ? formatCurrency(line.debit) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                      {line.credit > 0 ? formatCurrency(line.credit) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px] font-medium">
                      {formatCurrency(line.runningBalance)}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-muted-foreground">{line.sourceType}</td>
                  </tr>
                ))}
                <tr className="bg-muted/40 font-semibold border-t-2 border-border">
                  <td colSpan={4} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">
                    Totals
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                    {formatCurrency(report.totalDebit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                    {formatCurrency(report.totalCredit)}
                  </td>
                  <td colSpan={2} />
                </tr>
                <tr className="bg-card font-semibold border-t border-border">
                  <td colSpan={4} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">
                    Closing Balance
                  </td>
                  <td colSpan={2} />
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                    {formatCurrency(report.closingBalance)}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}