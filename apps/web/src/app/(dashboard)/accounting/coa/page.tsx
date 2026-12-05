"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, BookOpen, Lock } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { SearchInput } from "@/components/shared/SearchInput";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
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

type AccountType = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";

interface AccountRow {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  subType: string | null;
  parentAccount: { id: string; code: string; name: string } | null;
  isSystem: boolean;
  description: string | null;
  status: string;
  totalDebit: number;
  totalCredit: number;
  balance: number;
}

const ACCOUNT_TYPES: Array<{ value: AccountType; label: string }> = [
  { value: "ASSET", label: "Asset" },
  { value: "LIABILITY", label: "Liability" },
  { value: "EQUITY", label: "Equity" },
  { value: "INCOME", label: "Income" },
  { value: "EXPENSE", label: "Expense" },
];

const TYPE_BADGE_CLASS: Record<AccountType, string> = {
  ASSET: "bg-blue-50 text-blue-700 border-blue-200",
  LIABILITY: "bg-amber-50 text-amber-700 border-amber-200",
  EQUITY: "bg-purple-50 text-purple-700 border-purple-200",
  INCOME: "bg-emerald-50 text-emerald-700 border-emerald-200",
  EXPENSE: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function ChartOfAccountsPage() {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"ALL" | AccountType>("ALL");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("EXPENSE");
  const [subType, setSubType] = useState("");
  const [description, setDescription] = useState("");

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("query", query.trim());
      if (typeFilter !== "ALL") params.set("type", typeFilter);

      const res = await fetch(`/api/accounting/accounts?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(json?.error?.message || "Failed to load Chart of Accounts.");
      }
      setAccounts(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Chart of Accounts.");
    } finally {
      setIsLoading(false);
    }
  }, [query, typeFilter]);

  useEffect(() => {
    loadAccounts();
  }, [loadAccounts]);

  const countsByType = useMemo(() => {
    const counts: Record<AccountType, number> = {
      ASSET: 0,
      LIABILITY: 0,
      EQUITY: 0,
      INCOME: 0,
      EXPENSE: 0,
    };
    for (const acc of accounts) {
      counts[acc.type] = (counts[acc.type] ?? 0) + 1;
    }
    return counts;
  }, [accounts]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      toast.error("Account code and name are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/accounting/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: code.trim(),
          name: name.trim(),
          type,
          subType: subType.trim() || undefined,
          description: description.trim() || undefined,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to create account.");
        return;
      }

      toast.success(`Account "${json.data.code} - ${json.data.name}" created.`);
      setIsDialogOpen(false);
      setCode("");
      setName("");
      setSubType("");
      setDescription("");
      loadAccounts();
    } catch {
      toast.error("Unable to create account right now.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Chart of Accounts"
        description="Unified general ledger accounts shared across all business modules."
        actions={
          <Button
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New Account</span>
          </Button>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-card border border-border rounded p-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder="Search by code or account name..."
            className="w-full sm:w-72"
          />
          <Select
            value={typeFilter}
            onValueChange={(val) => setTypeFilter((val as "ALL" | AccountType) || "ALL")}
          >
            <SelectTrigger className="w-44 h-9 text-[13px] rounded">
              <SelectValue placeholder="Account Type">
                {typeFilter === "ALL"
                  ? "All Account Types"
                  : ACCOUNT_TYPES.find((t) => t.value === typeFilter)?.label}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Account Types</SelectItem>
              {ACCOUNT_TYPES.map((t) => (
                <SelectItem key={t.value} value={t.value}>
                  {t.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
          {ACCOUNT_TYPES.map((t) => (
            <Badge key={t.value} variant="outline" className="font-normal">
              {t.label}: {countsByType[t.value]}
            </Badge>
          ))}
        </div>
      </div>

      {/* Table */}
      {error ? (
        <ErrorState title="Unable to load Chart of Accounts" message={error} onRetry={loadAccounts} />
      ) : isLoading ? (
        <LoadingState rows={8} />
      ) : accounts.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <BookOpen className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">No accounts found</p>
          <p className="text-xs text-muted-foreground">Try clearing your search or type filter.</p>
        </div>
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-28">Code</TableHead>
                <TableHead>Account Name</TableHead>
                <TableHead className="w-32">Type</TableHead>
                <TableHead className="w-32">Origin</TableHead>
                <TableHead className="text-right w-36">Debits</TableHead>
                <TableHead className="text-right w-36">Credits</TableHead>
                <TableHead className="text-right w-40">Net Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((acc) => (
                <TableRow key={acc.id}>
                  <TableCell className="font-mono text-[12px] font-medium text-foreground">
                    {acc.code}
                  </TableCell>
                  <TableCell>
                    <div className={acc.parentAccount ? "pl-4 border-l-2 border-border" : ""}>
                      <div className="text-[13.5px] font-medium text-foreground">{acc.name}</div>
                      {acc.description && (
                        <div className="text-[11.5px] text-muted-foreground truncate max-w-md">
                          {acc.description}
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`text-[11px] ${TYPE_BADGE_CLASS[acc.type]}`}>
                      {acc.type}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {acc.isSystem ? (
                      <span className="inline-flex items-center gap-1 text-[11.5px] text-muted-foreground">
                        <Lock className="size-3" /> System
                      </span>
                    ) : (
                      <span className="text-[11.5px] text-primary font-medium">Custom</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] text-muted-foreground">
                    {formatCurrency(acc.totalDebit)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] text-muted-foreground">
                    {formatCurrency(acc.totalCredit)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px] font-medium text-foreground">
                    {formatCurrency(acc.balance)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Custom Account Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Ledger Account</DialogTitle>
            <DialogDescription>
              Add a custom account to your organization&apos;s Chart of Accounts.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateAccount} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="acc-code">Account Code *</Label>
                <Input
                  id="acc-code"
                  placeholder="e.g. 5210"
                  className="font-mono uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="acc-type">Account Type *</Label>
                <Select value={type} onValueChange={(v) => setType((v as AccountType) || "EXPENSE")}>
                  <SelectTrigger id="acc-type" className="h-9">
                    <SelectValue>
                      {ACCOUNT_TYPES.find((t) => t.value === type)?.label}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNT_TYPES.map((t) => (
                      <SelectItem key={t.value} value={t.value}>
                        {t.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="acc-name">Account Name *</Label>
              <Input
                id="acc-name"
                placeholder="e.g. Cold Storage Charges"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="acc-subType">Sub-Type (Optional)</Label>
              <Input
                id="acc-subType"
                placeholder="e.g. OPERATING_EXPENSE"
                value={subType}
                onChange={(e) => setSubType(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="acc-desc">Description (Optional)</Label>
              <Input
                id="acc-desc"
                placeholder="Usage notes for accountants"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsDialogOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Create Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
