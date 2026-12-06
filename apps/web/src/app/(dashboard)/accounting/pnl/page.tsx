"use client";

import React, { useCallback, useEffect, useState } from "react";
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

interface PnlLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  amount: number;
}

interface PnlResult {
  revenue: PnlLine[];
  expenses: PnlLine[];
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
}

export default function ProfitAndLossPage() {
  const [report, setReport] = useState<PnlResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(0);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [includeZeroBalances, setIncludeZeroBalances] = useState(false);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        fromDate,
        toDate,
        includeZeroBalances: String(includeZeroBalances),
      });
      const res = await fetch(`/api/reports/pnl?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load Profit & Loss.");
      setReport(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Profit & Loss.");
      setReport(null);
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, toDate, includeZeroBalances]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    const rows = [
      ["Profit & Loss Statement", "", ""],
      ["Period", fromDate, `to ${toDate}`],
      ["", "", ""],
      ["REVENUE", "", ""],
      ["Account Code", "Account Name", "Amount"],
      ...report.revenue.map((l) => [
        l.accountCode,
        l.accountName,
        formatCurrency(l.amount),
      ]),
      ["", "Total Revenue", formatCurrency(report.totalRevenue)],
      ["", "", ""],
      ["EXPENSES", "", ""],
      ["Account Code", "Account Name", "Amount"],
      ...report.expenses.map((l) => [
        l.accountCode,
        l.accountName,
        formatCurrency(l.amount),
      ]),
      ["", "Total Expenses", formatCurrency(report.totalExpenses)],
      ["", "", ""],
      ["NET PROFIT / (LOSS)", "", formatCurrency(report.netProfit)],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pnl-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftPeriod = (months: number) => {
    const from = new Date(fromDate);
    const to = new Date(toDate);
    from.setMonth(from.getMonth() + months);
    to.setMonth(to.getMonth() + months);
    // Set to first day of month for from, last day for to
    from.setDate(1);
    to.setDate(0); // Last day of previous month
    setFromDate(from.toISOString().slice(0, 10));
    setToDate(to.toISOString().slice(0, 10));
  };

  const presetPeriods = [
    { label: "This Month", months: 0 },
    { label: "Last Month", months: -1 },
    { label: "This Quarter", months: -3 },
    { label: "This Year", months: -12 },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Profit & Loss"
        description="Revenue, expenses, and net profit for the selected period."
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
        <div className="flex flex-wrap items-center gap-3">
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
                  <Label htmlFor="pnl-from" className="text-xs">From</Label>
                  <Input
                    id="pnl-from"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="pnl-to" className="text-xs">To</Label>
                  <Input
                    id="pnl-to"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="icon-sm" onClick={() => shiftPeriod(-1)} title="Previous period">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => shiftPeriod(1)} title="Next period">
            <ChevronRight className="size-4" />
          </Button>

          <div className="flex items-center gap-1 ml-2 border-l border-border pl-2">
            {presetPeriods.map((p) => (
              <Button
                key={p.label}
                variant="ghost"
                size="xs"
                onClick={() => {
                  const now = new Date();
                  const from = new Date(now);
                  const to = new Date(now);
                  from.setMonth(from.getMonth() + p.months);
                  from.setDate(1);
                  to.setDate(0); // last day of previous month
                  if (p.months === 0) {
                    // This month
                    setFromDate(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10));
                    setToDate(new Date().toISOString().slice(0, 10));
                  } else if (p.months === -1) {
                    // Last month
                    setFromDate(new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10));
                    setToDate(new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10));
                  } else {
                    setFromDate(from.toISOString().slice(0, 10));
                    setToDate(to.toISOString().slice(0, 10));
                  }
                }}
                className="h-7 text-[12px] px-2"
              >
                {p.label}
              </Button>
            ))}
          </div>

          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={includeZeroBalances}
              onChange={(e) => setIncludeZeroBalances(e.target.checked)}
              className="size-4 rounded border-border"
            />
            <span className="text-xs text-muted-foreground">Include zero balances</span>
          </label>
        </div>

        {report && (
          <div className="flex items-center gap-4 text-xs">
            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
              Revenue: {formatCurrency(report.totalRevenue)}
            </Badge>
            <Badge variant="outline" className="bg-rose-50 text-rose-700 border-rose-200">
              Expenses: {formatCurrency(report.totalExpenses)}
            </Badge>
            <Badge
              variant="outline"
              className={report.netProfit >= 0 ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-rose-50 text-rose-700 border-rose-200"}
            >
              Net: {formatCurrency(report.netProfit)}
            </Badge>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Unable to load Profit & Loss" message={error} onRetry={loadReport} />
      ) : isLoading ? (
        <LoadingState rows={10} />
      ) : !report ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No data</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Revenue Section */}
          <div className="border border-border rounded bg-card overflow-hidden">
            <div className="bg-emerald-50 border-b border-border px-4 py-2 flex items-center justify-between">
              <span className="font-semibold text-emerald-800">Revenue</span>
              <span className="text-right">
                <span className="font-mono tabular-nums text-emerald-800">{formatCurrency(report.totalRevenue)}</span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="px-3 py-2 text-left w-28 font-mono">Code</th>
                    <th className="px-3 py-2 text-left">Account Name</th>
                    <th className="px-3 py-2 text-right w-32 tabular-nums">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.revenue.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground text-xs">
                        No revenue accounts with balances
                      </td>
                    </tr>
                  ) : (
                    report.revenue.map((line) => (
                      <tr key={line.accountId} className="border-b border-border/50 hover:bg-muted/30">
                        <td className="px-3 py-2 font-mono text-[12px]">{line.accountCode}</td>
                        <td className="px-3 py-2 text-[13px]">{line.accountName}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[13px] text-emerald-700">
                          {formatCurrency(line.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Expenses Section */}
          <div className="border border-border rounded bg-card overflow-hidden">
            <div className="bg-rose-50 border-b border-border px-4 py-2 flex items-center justify-between">
              <span className="font-semibold text-rose-800">Expenses</span>
              <span className="text-right">
                <span className="font-mono tabular-nums text-rose-800">{formatCurrency(report.totalExpenses)}</span>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="px-3 py-2 text-left w-28 font-mono">Code</th>
                    <th className="px-3 py-2 text-left">Account Name</th>
                    <th className="px-3 py-2 text-right w-32 tabular-nums">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {report.expenses.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground text-xs">
                        No expense accounts with balances
                      </td>
                    </tr>
                  ) : (
                    report.expenses.map((line) => (
                      <tr key={line.accountId} className="border-b border-border/50 hover:bg-muted/30">
                        <td className="px-3 py-2 font-mono text-[12px]">{line.accountCode}</td>
                        <td className="px-3 py-2 text-[13px]">{line.accountName}</td>
                        <td className="px-3 py-2 text-right tabular-nums text-[13px] text-rose-700">
                          {formatCurrency(line.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Net Profit Summary */}
          <div className={`border border-border rounded bg-card p-4 ${report.netProfit >= 0 ? "bg-emerald-50 border-emerald-200" : "bg-rose-50 border-rose-200"}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-lg font-semibold">
                  {report.netProfit >= 0 ? "Net Profit" : "Net Loss"}
                </span>
                <Badge
                  variant="outline"
                  className={report.netProfit >= 0 ? "bg-emerald-100 text-emerald-800 border-emerald-300" : "bg-rose-100 text-rose-800 border-rose-300"}
                >
                  {formatCurrency(report.netProfit)}
                </Badge>
              </div>
              <div className="text-xs text-muted-foreground">
                Revenue: {formatCurrency(report.totalRevenue)} | Expenses: {formatCurrency(report.totalExpenses)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}