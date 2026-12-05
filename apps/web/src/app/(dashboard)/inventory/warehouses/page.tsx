"use client";

import React, { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Warehouse as WarehouseIcon, Star } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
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

interface WarehouseRow {
  id: string;
  name: string;
  code: string;
  address: string | null;
  isDefault: boolean;
  branch: { id: string; name: string } | null;
  trackedItemsCount: number;
}

export default function WarehousesPage() {
  const [warehouses, setWarehouses] = useState<WarehouseRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [address, setAddress] = useState("");
  const [isDefault, setIsDefault] = useState(false);

  const loadWarehouses = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/inventory/warehouses", { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message || "Failed to load warehouses.");
      setWarehouses(json.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load warehouses.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWarehouses();
  }, [loadWarehouses]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/inventory/warehouses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          code: code.trim(),
          address: address.trim() || null,
          isDefault,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        toast.error(json?.error?.message || "Failed to create warehouse.");
        return;
      }

      toast.success(`Warehouse "${json.data.name}" created.`);
      setIsDialogOpen(false);
      setName("");
      setCode("");
      setAddress("");
      setIsDefault(false);
      loadWarehouses();
    } catch {
      toast.error("Unable to create warehouse.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Warehouses & Locations"
        description="Manage godowns, market stalls, cold storage, and retail locations."
        actions={
          <Button
            size="sm"
            onClick={() => setIsDialogOpen(true)}
            className="h-9 gap-1.5 text-[13px] rounded"
          >
            <Plus className="size-4" />
            <span>New Warehouse</span>
          </Button>
        }
      />

      {error ? (
        <ErrorState title="Unable to load warehouses" message={error} onRetry={loadWarehouses} />
      ) : isLoading ? (
        <LoadingState rows={4} />
      ) : warehouses.length === 0 ? (
        <div className="border border-border rounded bg-card p-10 text-center space-y-2">
          <WarehouseIcon className="size-8 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium">No warehouses configured</p>
        </div>
      ) : (
        <div className="border border-border rounded bg-card overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="w-32">Code</TableHead>
                <TableHead>Warehouse / Location</TableHead>
                <TableHead>Address</TableHead>
                <TableHead className="text-right w-36">Tracked Items</TableHead>
                <TableHead className="w-28">Default</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {warehouses.map((wh) => (
                <TableRow key={wh.id}>
                  <TableCell className="font-mono text-xs font-medium">{wh.code}</TableCell>
                  <TableCell className="text-[13.5px] font-medium text-foreground">
                    {wh.name}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {wh.address || "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-[13px]">
                    {wh.trackedItemsCount}
                  </TableCell>
                  <TableCell>
                    {wh.isDefault ? (
                      <Badge variant="outline" className="text-[11px] bg-emerald-50 text-emerald-700 border-emerald-200 gap-1">
                        <Star className="size-3" /> Default
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Warehouse / Location</DialogTitle>
            <DialogDescription>
              Add a storage godown, market stall, or branch inventory location.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5 col-span-2">
                <Label htmlFor="wh-name">Name *</Label>
                <Input
                  id="wh-name"
                  placeholder="e.g. APMC Stall #14"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wh-code">Code *</Label>
                <Input
                  id="wh-code"
                  placeholder="APMC14"
                  className="font-mono uppercase"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wh-addr">Address (Optional)</Label>
              <Textarea
                id="wh-addr"
                rows={2}
                placeholder="Market Yard / Godown address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </div>

            <div className="flex items-center gap-2">
              <Checkbox
                id="wh-default"
                checked={isDefault}
                onCheckedChange={(v) => setIsDefault(Boolean(v))}
              />
              <Label htmlFor="wh-default" className="text-xs cursor-pointer">
                Set as default warehouse
              </Label>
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
                Create Warehouse
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
