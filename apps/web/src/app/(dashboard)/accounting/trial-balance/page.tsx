"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Calendar, ChevronLeft, ChevronRight, FileText, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { formatCurrency } from "@/lib/formatters";
import {
  Popover,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface TrialBalanceLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  debitBalance: number;
  creditBalance: number;
}

interface TrialBalanceResult {
  lines: TrialBalanceLine[];
  totalDebit: number;
  totalCredit: number;
  isBalanced: boolean;
}

const TYPE_COLORS: Record<string, string> = {
  ASSET: "bg-blue-50 text-blue-700 border-blue-200",
  LIABILITY: "bg-purple-50 text-purple-700 border-purple-200",
  EQUITY: "bg-indigo-50 text-indigo-700 border-indigo-200",
  INCOME: "bg-emerald-50 text-emerald-700 border-emerald-200",
  EXPENSE: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function TrialBalancePage() {
  const [report, setReport] = useState<TrialBalanceResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountTypeFilter, setAccountTypeFilter] = useState<string>("all");

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        asOfDate,
        ...(accountTypeFilter !== "all" && { accountType: accountTypeFilter }),
      });
      const res = await fetch(`/api/reports/trial-balance?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load Trial Balance.");
      setReport(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Trial Balance.");
      setReport(null);
    } finally {
      setIsLoading(false);
    }
  }, [asOfDate, accountTypeFilter]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    const rows = [
      ["Trial Balance", "", "", ""],
      ["As of Date", asOfDate, "", ""],
      ["", "", "", ""],
      ["Account Code", "Account Name", "Debit", "Credit"],
      ...report.lines.map((l) => [
        l.accountCode,
        l.accountName,
        l.debitBalance > 0 ? formatCurrency(l.debitBalance) : "",
        l.creditBalance > 0 ? formatCurrency(l.creditBalance) : "",
      ]),
      ["", "TOTALS", formatCurrency(report.totalDebit), formatCurrency(report.totalCredit)],
      ["", report.isBalanced ? "BALANCED" : "OUT OF BALANCE", "", ""],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `trial-balance-${asOfDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftDate = (days: number) => {
    const d = new Date(asOfDate);
    d.setDate(d.getDate() + days);
    setAsOfDate(d.toISOString().slice(0, 10));
  };

  const filteredLines = useMemo(() => {
    if (!report) return [];
    return report.lines.filter((l) => l.debitBalance !== 0 || l.creditBalance !== 0);
  }, [report]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Trial Balance"
        description="Account balances as of a specific date. Debits must equal credits."
        actions={
          <div className="flex items-center gap-2">
            {report && (
              <Button variant="outline" size="sm" onClick={handleExport} className="h-9 gap-1.5 text-[13px]">
                <Download className="size-4" />
                Export CSV
              </Button>
            )}
            <Button variant="outline" size="icon-sm" onClick={loadReport} disabled={isLoading} className="h-9">
              <RefreshCw className="size-4" />
            </Button>
          </div>
        }
      />

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card border border-border rounded p-3">
        <div className="flex items-center gap-3">
          <Popover>
            <Button
              variant="outline"
              size="sm"
              className="h-9 w-auto min-w-[160px] justify-start gap-1 text-[13px]"
              onClick={() => {}}
            >
              <Calendar className="size-4" />
              <span>As of: {asOfDate}</span>
            </Button>
            <PopoverContent className="w-auto p-3" align="start">
              <div className="space-y-1.5">
                <Label htmlFor="tb-date" className="text-xs">As of Date</Label>
                <Input
                  id="tb-date"
                  type="date"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="icon-sm" onClick={() => shiftDate(-1)} title="Previous day">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => shiftDate(1)} title="Next day">
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => shiftDate(-30)} title="Previous month">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => shiftDate(30)} title="Next month">
            <ChevronRight className="size-4" />
          </Button>

          <div className="ml-2">
            <Select value={accountTypeFilter} onValueChange={(v) => setAccountTypeFilter(v || "all")}>
              <SelectTrigger className="w-40 h-9 text-[13px] rounded">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                <SelectItem value="ASSET">Asset</SelectItem>
                <SelectItem value="LIABILITY">Liability</SelectItem>
                <SelectItem value="EQUITY">Equity</SelectItem>
                <SelectItem value="INCOME">Income</SelectItem>
                <SelectItem value="EXPENSE">Expense</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {report && (
          <div className="flex items-center gap-4 text-xs">
            <Badge
              variant="outline"
              className={report.isBalanced ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-destructive/10 text-destructive border-destructive/30"}
            >
              {report.isBalanced ? "Balanced ✓" : "Out of Balance ✗"}
            </Badge>
            <span>Total Debit: <strong className="text-foreground">{formatCurrency(report.totalDebit)}</strong></span>
            <span>Total Credit: <strong className="text-foreground">{formatCurrency(report.totalCredit)}</strong></span>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Unable to load Trial Balance" message={error} onRetry={loadReport} />
      ) : isLoading ? (
        <LoadingState rows={8} />
      ) : !report || filteredLines.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No balances found</p>
          <p className="text-xs text-muted-foreground">
            No accounts have non-zero balances as of this date.
          </p>
        </div>
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
                  <th className="px-3 py-2 text-left w-28 font-mono">Code</th>
                  <th className="px-3 py-2 text-left">Account Name</th>
                  <th className="px-3 py-2 text-left w-24">
                    <Badge variant="outline" className="text-[10px]">Type</Badge>
                  </th>
                  <th className="px-3 py-2 text-right w-32 tabular-nums">Debit</th>
                  <th className="px-3 py-2 text-right w-32 tabular-nums">Credit</th>
                </tr>
              </thead>
              <tbody>
                {filteredLines.map((line) => (
                  <tr key={line.accountId} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-[12px]">{line.accountCode}</td>
                    <td className="px-3 py-2 text-[13px]">{line.accountName}</td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className={TYPE_COLORS[line.accountType]}>
                        {line.accountType}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                      {line.debitBalance > 0 ? formatCurrency(line.debitBalance) : "—"}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                      {line.creditBalance > 0 ? formatCurrency(line.creditBalance) : "—"}
                    </td>
                  </tr>
                ))}
                <tr className="bg-muted/40 font-semibold border-t-2 border-border">
                  <td colSpan={3} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">
                    Totals
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                    {formatCurrency(report.totalDebit)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                    {formatCurrency(report.totalCredit)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}