"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Download, Calendar, ChevronLeft, ChevronRight, FileText, RefreshCw, Scale } from "lucide-react";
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

interface BalanceSheetLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  amount: number;
}

interface BalanceSheetResult {
  assets: BalanceSheetLine[];
  liabilities: BalanceSheetLine[];
  equity: BalanceSheetLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  isBalanced: boolean;
}

export default function BalanceSheetPage() {
  const [report, setReport] = useState<BalanceSheetResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [includeZeroBalances, setIncludeZeroBalances] = useState(false);

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        asOfDate,
        includeZeroBalances: String(includeZeroBalances),
      });
      const res = await fetch(`/api/reports/balance-sheet?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load Balance Sheet.");
      setReport(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Balance Sheet.");
      setReport(null);
    } finally {
      setIsLoading(false);
    }
  }, [asOfDate, includeZeroBalances]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    const rows = [
      ["Balance Sheet", "", ""],
      ["As of", asOfDate, ""],
      ["", "", ""],
      ["ASSETS", "", ""],
      ["Account Code", "Account Name", "Amount"],
      ...report.assets.map((l) => [
        l.accountCode,
        l.accountName,
        formatCurrency(l.amount),
      ]),
      ["", "Total Assets", formatCurrency(report.totalAssets)],
      ["", "", ""],
      ["LIABILITIES", "", ""],
      ["Account Code", "Account Name", "Amount"],
      ...report.liabilities.map((l) => [
        l.accountCode,
        l.accountName,
        formatCurrency(l.amount),
      ]),
      ["", "Total Liabilities", formatCurrency(report.totalLiabilities)],
      ["", "", ""],
      ["EQUITY", "", ""],
      ["Account Code", "Account Name", "Amount"],
      ...report.equity.map((l) => [
        l.accountCode,
        l.accountName,
        formatCurrency(l.amount),
      ]),
      ["", "Total Equity", formatCurrency(report.totalEquity)],
      ["", "", ""],
      ["Total Liabilities & Equity", "", formatCurrency(report.totalLiabilities + report.totalEquity)],
      ["", report.isBalanced ? "BALANCED ✓" : "OUT OF BALANCE ✗", ""],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `balance-sheet-${asOfDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftDate = (days: number) => {
    const d = new Date(asOfDate);
    d.setDate(d.getDate() + days);
    setAsOfDate(d.toISOString().slice(0, 10));
  };

  const renderSection = (
    title: string,
    lines: BalanceSheetLine[],
    total: number,
    colorClass: string,
    bgClass: string
  ) => {
    return (
      <div className="border border-border rounded bg-card overflow-hidden" key={title}>
        <div className={`${bgClass} border-b border-border px-4 py-2 flex items-center justify-between`}>
          <span className="font-semibold">{title}</span>
          <span className="text-right">
            <span className="font-mono tabular-nums">{formatCurrency(total)}</span>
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
              {lines.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-3 py-6 text-center text-muted-foreground text-xs">
                    No {title.toLowerCase()} accounts with balances
                  </td>
                </tr>
              ) : (
                lines.map((line) => (
                  <tr key={line.accountId} className="border-b border-border/50 hover:bg-muted/30">
                    <td className="px-3 py-2 font-mono text-[12px]">{line.accountCode}</td>
                    <td className="px-3 py-2 text-[13px]">{line.accountName}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-[13px]">
                      {formatCurrency(line.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Balance Sheet"
        description="Assets, Liabilities, and Equity as of a specific date."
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
                <Label htmlFor="bs-date" className="text-xs">As of Date</Label>
                <Input
                  id="bs-date"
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

          <label className="flex items-center gap-1.5 cursor-pointer ml-2 border-l border-border pl-2">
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
            <Badge
              variant="outline"
              className={report.isBalanced ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-destructive/10 text-destructive border-destructive/30"}
            >
              {report.isBalanced ? (
                <>
                  <Scale className="size-3 mr-1" /> Balanced
                </>
              ) : (
                <>
                  <Scale className="size-3 mr-1" /> Out of Balance
                </>
              )}
            </Badge>
            <span>Assets: <strong className="text-foreground">{formatCurrency(report.totalAssets)}</strong></span>
            <span>Liab.+Equity: <strong className="text-foreground">{formatCurrency(report.totalLiabilities + report.totalEquity)}</strong></span>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Unable to load Balance Sheet" message={error} onRetry={loadReport} />
      ) : isLoading ? (
        <LoadingState rows={10} />
      ) : !report ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No data</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {renderSection("Assets", report.assets, report.totalAssets, "text-blue-800", "bg-blue-50 border-blue-200")}
            {renderSection("Liabilities", report.liabilities, report.totalLiabilities, "text-purple-800", "bg-purple-50 border-purple-200")}
          </div>
          {renderSection("Equity", report.equity, report.totalEquity, "text-indigo-800", "bg-indigo-50 border-indigo-200")}

          {/* Balance Check */}
          <div className={`border border-border rounded p-4 ${report.isBalanced ? "bg-emerald-50 border-emerald-200" : "bg-rose-50 border-rose-200"}`}>
            <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <div className="flex items-center gap-3">
                <Scale className={report.isBalanced ? "text-emerald-600" : "text-rose-600"} size={20} />
                <div>
                  <p className="font-semibold">
                    {report.isBalanced ? "Balance Sheet Balances ✓" : "Balance Sheet Out of Balance ✗"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Total Assets: {formatCurrency(report.totalAssets)} | Total Liabilities + Equity: {formatCurrency(report.totalLiabilities + report.totalEquity)}
                    {report.isBalanced ? "" : ` | Difference: ${formatCurrency(Math.abs(report.totalAssets - (report.totalLiabilities + report.totalEquity)))}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <span>Assets: <strong>{formatCurrency(report.totalAssets)}</strong></span>
                <span>Liabilities: <strong>{formatCurrency(report.totalLiabilities)}</strong></span>
                <span>Equity: <strong>{formatCurrency(report.totalEquity)}</strong></span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}