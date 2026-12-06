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
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";

interface GstSummaryLine {
  gstin: string | null;
  partyName: string;
  placeOfSupply: string;
  isInterState: boolean;
  invoiceCount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
}

interface GstSummaryResult {
  intraState: GstSummaryLine[];
  interState: GstSummaryLine[];
  totals: {
    invoiceCount: number;
    taxableValue: number;
    cgst: number;
    sgst: number;
    igst: number;
    totalTax: number;
  };
}

export default function GstSummaryPage() {
  const [report, setReport] = useState<GstSummaryResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fromDate, setFromDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [toDate, setToDate] = useState(() => new Date().toISOString().slice(0, 10));

  const loadReport = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        fromDate,
        toDate,
      });
      const res = await fetch(`/api/reports/gst-summary?${params.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load GST Summary.");
      setReport(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load GST Summary.");
      setReport(null);
    } finally {
      setIsLoading(false);
    }
  }, [fromDate, toDate]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = () => {
    if (!report) return;
    const rows = [
      ["GST Summary", "", "", "", "", "", ""],
      ["Period", fromDate, "to", toDate, "", "", ""],
      ["", "", "", "", "", "", ""],
      ["INTRA-STATE (CGST + SGST)", "", "", "", "", "", ""],
      ["GSTIN", "Party Name", "Place of Supply", "Invoices", "Taxable Value", "CGST", "SGST"],
      ...report.intraState.map((l) => [
        l.gstin || "UR",
        l.partyName,
        l.placeOfSupply,
        l.invoiceCount,
        formatCurrency(l.taxableValue),
        formatCurrency(l.cgst),
        formatCurrency(l.sgst),
      ]),
      ["", "", "Subtotal", report.totals.invoiceCount, formatCurrency(report.totals.taxableValue), formatCurrency(report.totals.cgst), formatCurrency(report.totals.sgst)],
      ["", "", "", "", "", "", ""],
      ["INTER-STATE (IGST)", "", "", "", "", "", ""],
      ["GSTIN", "Party Name", "Place of Supply", "Invoices", "Taxable Value", "IGST", ""],
      ...report.interState.map((l) => [
        l.gstin || "UR",
        l.partyName,
        l.placeOfSupply,
        l.invoiceCount,
        formatCurrency(l.taxableValue),
        formatCurrency(l.igst),
        "",
      ]),
      ["", "", "Subtotal", report.totals.invoiceCount, formatCurrency(report.totals.taxableValue), formatCurrency(report.totals.igst), ""],
      ["", "", "", "", "", "", ""],
      ["GRAND TOTALS", "", "", report.totals.invoiceCount, formatCurrency(report.totals.taxableValue), formatCurrency(report.totals.totalTax), ""],
    ];
    const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gst-summary-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shiftPeriod = (months: number) => {
    const from = new Date(fromDate);
    const to = new Date(toDate);
    from.setMonth(from.getMonth() + months);
    to.setMonth(to.getMonth() + months);
    from.setDate(1);
    to.setDate(0);
    setFromDate(from.toISOString().slice(0, 10));
    setToDate(to.toISOString().slice(0, 10));
  };

  const renderTable = (lines: GstSummaryLine[], isInterState: boolean, subtotalCgst: number, subtotalSgst: number, subtotalIgst: number) => {
    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
              <th className="px-3 py-2 text-left w-32 font-mono">GSTIN</th>
              <th className="px-3 py-2 text-left">Party Name</th>
              <th className="px-3 py-2 text-left w-36">Place of Supply</th>
              <th className="px-3 py-2 text-center w-20">Invoices</th>
              <th className="px-3 py-2 text-right w-28 tabular-nums">Taxable Value</th>
              {isInterState ? (
                <th className="px-3 py-2 text-right w-28 tabular-nums">IGST</th>
              ) : (
                <>
                  <th className="px-3 py-2 text-right w-28 tabular-nums">CGST</th>
                  <th className="px-3 py-2 text-right w-28 tabular-nums">SGST</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {lines.length === 0 ? (
              <tr>
                <td colSpan={isInterState ? 6 : 7} className="px-3 py-6 text-center text-muted-foreground text-xs">
                  No {isInterState ? "inter-state" : "intra-state"} transactions
                </td>
              </tr>
            ) : (
              lines.map((line) => (
                <tr key={`${line.gstin}-${line.placeOfSupply}-${line.isInterState}`} className="border-b border-border/50 hover:bg-muted/30">
                  <td className="px-3 py-2 font-mono text-[12px]">{line.gstin || "Unregistered"}</td>
                  <td className="px-3 py-2 text-[13px]">{line.partyName}</td>
                  <td className="px-3 py-2 text-[13px] text-muted-foreground">{line.placeOfSupply}</td>
                  <td className="px-3 py-2 text-center tabular-nums text-[13px]">{line.invoiceCount}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px]">{formatCurrency(line.taxableValue)}</td>
                  {isInterState ? (
                    <td className="px-3 py-2 text-right tabular-nums text-[13px] text-purple-700">{formatCurrency(line.igst)}</td>
                  ) : (
                    <>
                      <td className="px-3 py-2 text-right tabular-nums text-[13px] text-blue-700">{formatCurrency(line.cgst)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[13px] text-rose-700">{formatCurrency(line.sgst)}</td>
                    </>
                  )}
                </tr>
              ))
            )}
            <tr className="bg-muted/40 font-semibold border-t-2 border-border">
              <td colSpan={4} className="px-3 py-2 text-right text-xs uppercase text-muted-foreground">Subtotal</td>
              <td className="px-3 py-2 text-right tabular-nums text-[13px]">{formatCurrency(lines.reduce((s, l) => s + l.taxableValue, 0))}</td>
              {isInterState ? (
                <td className="px-3 py-2 text-right tabular-nums text-[13px] text-purple-700">{formatCurrency(subtotalIgst)}</td>
              ) : (
                <>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px] text-blue-700">{formatCurrency(subtotalCgst)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[13px] text-rose-700">{formatCurrency(subtotalSgst)}</td>
                </>
              )}
            </tr>
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="GST Summary"
        description="Intra-state (CGST/SGST) and Inter-state (IGST) tax summary for the period."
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
              <span>{fromDate} → {toDate}</span>
            </Button>
            <PopoverContent className="w-auto p-3" align="start">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label htmlFor="gst-from" className="text-xs">From</Label>
                  <Input
                    id="gst-from"
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gst-to" className="text-xs">To</Label>
                  <Input
                    id="gst-to"
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="icon-sm" onClick={() => shiftPeriod(-1)} title="Previous month">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => shiftPeriod(1)} title="Next month">
            <ChevronRight className="size-4" />
          </Button>
        </div>

        {report && (
          <div className="flex items-center gap-4 text-xs">
            <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
              Taxable: {formatCurrency(report.totals.taxableValue)}
            </Badge>
            <Badge variant="outline" className="bg-purple-50 text-purple-700 border-purple-200">
              Total Tax: {formatCurrency(report.totals.totalTax)}
            </Badge>
            <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-200">
              Invoices: {report.totals.invoiceCount}
            </Badge>
          </div>
        )}
      </div>

      {error ? (
        <ErrorState title="Unable to load GST Summary" message={error} onRetry={loadReport} />
      ) : isLoading ? (
        <LoadingState rows={10} />
      ) : !report ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <FileText className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No data</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="border border-border rounded bg-card p-4">
              <p className="text-xs text-muted-foreground">Total Taxable Value</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-foreground">{formatCurrency(report.totals.taxableValue)}</p>
            </div>
            <div className="border border-border rounded bg-card p-4">
              <p className="text-xs text-muted-foreground">Total Tax (CGST+SGST+IGST)</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-purple-700">{formatCurrency(report.totals.totalTax)}</p>
            </div>
            <div className="border border-border rounded bg-card p-4">
              <p className="text-xs text-muted-foreground">Total Invoices</p>
              <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700">{report.totals.invoiceCount}</p>
            </div>
          </div>

          <Tabs defaultValue="intra" className="space-y-4">
            <TabsList className="grid w-full grid-cols-2 bg-muted">
              <TabsTrigger value="intra" className="text-sm">
                Intra-State (CGST + SGST)
              </TabsTrigger>
              <TabsTrigger value="inter" className="text-sm">
                Inter-State (IGST)
              </TabsTrigger>
            </TabsList>

            <TabsContent value="intra" className="border border-border rounded bg-card overflow-hidden">
              <div className="bg-blue-50 border-b border-border px-4 py-2">
                <span className="font-semibold text-blue-800">Intra-State Transactions</span>
              </div>
              {renderTable(
                report.intraState,
                false,
                report.totals.cgst,
                report.totals.sgst,
                0
              )}
            </TabsContent>

            <TabsContent value="inter" className="border border-border rounded bg-card overflow-hidden">
              <div className="bg-purple-50 border-b border-border px-4 py-2">
                <span className="font-semibold text-purple-800">Inter-State Transactions</span>
              </div>
              {renderTable(
                report.interState,
                true,
                0,
                0,
                report.totals.igst
              )}
            </TabsContent>
          </Tabs>

          {/* Grand Totals */}
          <div className="border border-border rounded bg-card overflow-hidden">
            <div className="bg-muted/40 border-b border-border px-4 py-2">
              <span className="font-semibold">Grand Totals</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-muted/40 border-b border-border text-xs uppercase text-muted-foreground">
                    <th className="px-3 py-2 text-left w-48">Description</th>
                    <th className="px-3 py-2 text-right w-28 tabular-nums">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-border/50">
                    <td className="px-3 py-2">Total Taxable Value</td>
                    <td className="px-3 py-2 text-right tabular-nums font-medium">{formatCurrency(report.totals.taxableValue)}</td>
                  </tr>
                  <tr className="border-b border-border/50">
                    <td className="px-3 py-2">Total CGST</td>
                    <td className="px-3 py-2 text-right tabular-nums text-blue-700">{formatCurrency(report.totals.cgst)}</td>
                  </tr>
                  <tr className="border-b border-border/50">
                    <td className="px-3 py-2">Total SGST</td>
                    <td className="px-3 py-2 text-right tabular-nums text-rose-700">{formatCurrency(report.totals.sgst)}</td>
                  </tr>
                  <tr className="border-b border-border/50">
                    <td className="px-3 py-2">Total IGST</td>
                    <td className="px-3 py-2 text-right tabular-nums text-purple-700">{formatCurrency(report.totals.igst)}</td>
                  </tr>
                  <tr className="bg-muted/40 font-semibold border-t-2 border-border">
                    <td className="px-3 py-2">Total Tax (CGST + SGST + IGST)</td>
                    <td className="px-3 py-2 text-right tabular-nums text-purple-700">{formatCurrency(report.totals.totalTax)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}